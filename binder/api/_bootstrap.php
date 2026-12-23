<?php
declare(strict_types=1);

/**
 * Shared bootstrap for Binder PHP JSON API endpoints.
 * Loads .env, initializes PDO (pgsql) and PHP sessions, and provides JSON/auth helpers.
 */

function load_env_file(string $path): void {
    if (!is_file($path) || !is_readable($path)) {
        return;
    }
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        return;
    }
    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#')) {
            continue;
        }
        $pos = strpos($trimmed, '=');
        if ($pos === false) {
            continue;
        }
        $key = trim(substr($trimmed, 0, $pos));
        $val = trim(substr($trimmed, $pos + 1));
        if ($val !== '' && (($val[0] === '"' && str_ends_with($val, '"')) || ($val[0] === "'" && str_ends_with($val, "'")))) {
            $val = substr($val, 1, -1);
        }
        if ($key !== '' && getenv($key) === false) {
            putenv("$key=$val");
            $_ENV[$key] = $val;
        }
    }
}

load_env_file(dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . '.env');

if (session_status() === PHP_SESSION_NONE) {
    $isHttps = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    session_set_cookie_params([
        'lifetime' => 60 * 60 * 24 * 7,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure' => $isHttps,
    ]);
    session_start();
}

function json_ok(mixed $data = null, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['data' => $data, 'error' => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_error(string $message, int $status = 400, ?string $code = null): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode([
        'data' => null,
        'error' => [
            'message' => $message,
            'code' => $code,
            'status' => $status,
        ],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function require_method(string ...$methods): string {
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if (!in_array($method, $methods, true)) {
        json_error('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
    }
    return $method;
}

function read_json_body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        json_error('Invalid JSON request body', 400, 'INVALID_JSON');
    }
    return $decoded;
}

function db(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $databaseUrl = getenv('DATABASE_URL') ?: '';
    if ($databaseUrl !== '') {
        $parts = parse_url($databaseUrl);
        if ($parts === false || empty($parts['host']) || empty($parts['path'])) {
            json_error('Invalid DATABASE_URL configuration', 500, 'CONFIG_ERROR');
        }
        $host = $parts['host'];
        $port = $parts['port'] ?? 5432;
        $dbname = ltrim($parts['path'], '/');
        $user = isset($parts['user']) ? rawurldecode($parts['user']) : '';
        $pass = isset($parts['pass']) ? rawurldecode($parts['pass']) : '';
        $dsn = "pgsql:host={$host};port={$port};dbname={$dbname}";
        if (!empty($parts['query'])) {
            parse_str($parts['query'], $q);
            if (!empty($q['sslmode'])) {
                $dsn .= ';sslmode=' . $q['sslmode'];
            }
        }
    } else {
        $host = getenv('PGHOST') ?: '127.0.0.1';
        $port = getenv('PGPORT') ?: '5432';
        $dbname = getenv('PGDATABASE') ?: 'binder';
        $user = getenv('PGUSER') ?: 'postgres';
        $pass = getenv('PGPASSWORD') ?: '';
        $dsn = "pgsql:host={$host};port={$port};dbname={$dbname}";
    }

    try {
        $pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (PDOException $e) {
        error_log('Binder DB connection failed: ' . $e->getMessage());
        json_error('Database connection unavailable', 500, 'DB_CONNECTION_ERROR');
    }

    return $pdo;
}

function current_user_id(): ?string {
    $id = $_SESSION['user_id'] ?? null;
    return is_string($id) && is_valid_uuid($id) ? $id : null;
}

function require_auth(): string {
    $uid = current_user_id();
    if ($uid === null) {
        json_error('Not authenticated', 401, 'UNAUTHORIZED');
    }
    return $uid;
}

function is_valid_uuid(?string $value): bool {
    if ($value === null) {
        return false;
    }
    return (bool) preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $value);
}

function pg_text_array(array $items): string {
    $escaped = array_map(static function (mixed $item): string {
        $s = str_replace(['\\', '"'], ['\\\\', '\\"'], (string) $item);
        return '"' . $s . '"';
    }, $items);
    return '{' . implode(',', $escaped) . '}';
}

function handle_pdo_error(PDOException $e, string $fallback = 'Database operation failed'): never {
    $sqlState = (string) ($e->errorInfo[0] ?? $e->getCode() ?? '');
    error_log("Binder PDO error [{$sqlState}]: " . $e->getMessage());

    if ($sqlState === '23505') {
        json_error('Already exists', 409, '23505');
    }
    if ($sqlState === '42501') {
        json_error('Forbidden', 403, '42501');
    }
    if ($sqlState === '23514' || $sqlState === '22P02' || $sqlState === '23503') {
        json_error($fallback, 400, $sqlState);
    }
    json_error($fallback, 500, $sqlState !== '' ? $sqlState : 'DB_ERROR');
}
