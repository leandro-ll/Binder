<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

$method = require_method('GET', 'POST');
$me = require_auth();
$pdo = db();

if ($method === 'GET') {
    $optInt = static function (string $key): ?int {
        if (!isset($_GET[$key]) || $_GET[$key] === '') {
            return null;
        }
        return filter_var($_GET[$key], FILTER_VALIDATE_INT) !== false ? (int) $_GET[$key] : null;
    };

    try {
        $stmt = $pdo->prepare(
            'select public.get_deck(:me, :campus, :major, :skill, :competition, :limit) as candidate'
        );
        $stmt->bindValue(':me', $me);
        $stmt->bindValue(':campus', $optInt('campus'), $optInt('campus') === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
        $stmt->bindValue(':major', $optInt('major'), $optInt('major') === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
        $stmt->bindValue(':skill', $optInt('skill'), $optInt('skill') === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
        $stmt->bindValue(':competition', $optInt('competition'), $optInt('competition') === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
        $limit = $optInt('limit') ?? 20;
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->execute();

        $candidates = [];
        foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $raw) {
            $decoded = json_decode((string) $raw, true);
            if (is_array($decoded)) {
                $candidates[] = $decoded;
            }
        }
        json_ok($candidates);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not load profiles');
    }
}

$action = (string) ($_GET['action'] ?? '');
$body = read_json_body();

if ($action === 'swipe') {
    $target = isset($body['target']) ? (string) $body['target'] : '';
    if (!is_valid_uuid($target)) {
        json_error('Invalid target user', 400, 'INVALID_TARGET');
    }
    $isLike = (bool) ($body['is_like'] ?? false);

    try {
        $stmt = $pdo->prepare('select public.swipe(:me, :target, :is_like) as result');
        $stmt->bindValue(':me', $me);
        $stmt->bindValue(':target', $target);
        $stmt->bindValue(':is_like', $isLike, PDO::PARAM_BOOL);
        $stmt->execute();
        $result = json_decode((string) $stmt->fetchColumn(), true);
        json_ok($result);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not save swipe');
    }
}

if ($action === 'reset-passes') {
    try {
        $stmt = $pdo->prepare('select public.reset_passes(:me)');
        $stmt->execute([':me' => $me]);
        json_ok((int) $stmt->fetchColumn());
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not reset passes');
    }
}

json_error('Unknown deck action', 400, 'UNKNOWN_ACTION');
