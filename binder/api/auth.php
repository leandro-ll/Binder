<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

$method = require_method('GET', 'POST');
$action = $_GET['action'] ?? '';

if ($method === 'GET') {
    $uid = current_user_id();
    if ($uid === null) {
        json_ok(['session' => null]);
    }
    json_ok([
        'session' => [
            'user' => [
                'id' => $uid,
                'email' => $_SESSION['email'] ?? null,
            ],
        ],
    ]);
}

$body = read_json_body();

if ($action === 'login') {
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');
    if ($email === '' || $password === '') {
        json_error('Invalid login credentials', 401, 'INVALID_CREDENTIALS');
    }

    try {
        $stmt = db()->prepare('select user_id, email, password_hash from public.users where lower(email) = :email limit 1');
        $stmt->execute([':email' => $email]);
        $user = $stmt->fetch();
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not log in');
    }

    if (!$user || !password_verify($password, (string) $user['password_hash'])) {
        json_error('Invalid login credentials', 401, 'INVALID_CREDENTIALS');
    }

    session_regenerate_id(true);
    $_SESSION['user_id'] = (string) $user['user_id'];
    $_SESSION['email'] = (string) $user['email'];

    json_ok([
        'session' => [
            'user' => [
                'id' => $_SESSION['user_id'],
                'email' => $_SESSION['email'],
            ],
        ],
    ]);
}

if ($action === 'register') {
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');
    $fullName = trim((string) ($body['full_name'] ?? ''));
    $campusId = isset($body['campus_id']) ? (int) $body['campus_id'] : 0;
    $majorId = isset($body['major_id']) ? (int) $body['major_id'] : 0;
    $batchYear = isset($body['batch_year']) ? (int) $body['batch_year'] : 0;
    $availability = (string) ($body['availability'] ?? '');
    $commitment = (string) ($body['commitment'] ?? '');

    if (!preg_match('/^[^@\s]+@binus\.ac\.id$/i', $email)) {
        json_error('Only @binus.ac.id emails are allowed', 400, 'INVALID_EMAIL');
    }
    if (strlen($password) < 8) {
        json_error('Password must be at least 8 characters', 400, 'WEAK_PASSWORD');
    }
    if ($fullName === '' || mb_strlen($fullName) > 100) {
        json_error('Enter a valid full name', 400, 'INVALID_NAME');
    }
    if ($campusId <= 0 || $majorId <= 0 || $batchYear < 2015 || $batchYear > 2035) {
        json_error('Choose a valid campus, major, and batch year', 400, 'INVALID_PROFILE');
    }
    if (!in_array($availability, ['low', 'medium', 'high'], true)) {
        json_error('Choose a valid availability level', 400, 'INVALID_AVAILABILITY');
    }
    if (!in_array($commitment, ['for_experience', 'to_win'], true)) {
        json_error('Choose a valid commitment level', 400, 'INVALID_COMMITMENT');
    }

    $hash = password_hash($password, PASSWORD_BCRYPT);
    $pdo = db();

    try {
        $pdo->beginTransaction();

        $userStmt = $pdo->prepare(
            'insert into public.users (email, password_hash) values (:email, :hash) returning user_id, email'
        );
        $userStmt->execute([':email' => $email, ':hash' => $hash]);
        $created = $userStmt->fetch();

        $profileStmt = $pdo->prepare(
            'insert into public.profiles
              (user_id, email, full_name, campus_id, major_id, batch_year, availability, commitment)
             values (:user_id, :email, :full_name, :campus_id, :major_id, :batch_year, :availability, :commitment)'
        );
        $profileStmt->execute([
            ':user_id' => $created['user_id'],
            ':email' => $created['email'],
            ':full_name' => $fullName,
            ':campus_id' => $campusId,
            ':major_id' => $majorId,
            ':batch_year' => $batchYear,
            ':availability' => $availability,
            ':commitment' => $commitment,
        ]);

        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if (($e->errorInfo[0] ?? '') === '23505') {
            json_error('User already registered', 409, '23505');
        }
        handle_pdo_error($e, 'Could not create your account');
    }

    session_regenerate_id(true);
    $_SESSION['user_id'] = (string) $created['user_id'];
    $_SESSION['email'] = (string) $created['email'];

    json_ok([
        'session' => [
            'user' => [
                'id' => $_SESSION['user_id'],
                'email' => $_SESSION['email'],
            ],
        ],
    ], 201);
}

if ($action === 'logout') {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], (bool) $params['secure'], (bool) $params['httponly']);
    }
    session_destroy();
    json_ok(['logged_out' => true]);
}

json_error('Unknown auth action', 400, 'UNKNOWN_ACTION');
