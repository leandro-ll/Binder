<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

$method = require_method('GET', 'POST', 'PATCH', 'DELETE');
$me = require_auth();
$pdo = db();
$action = (string) ($_GET['action'] ?? '');

if ($method === 'GET') {
    $target = isset($_GET['user_id']) && $_GET['user_id'] !== '' ? (string) $_GET['user_id'] : $me;
    if (!is_valid_uuid($target)) {
        json_ok([]);
    }
    $beforeId = isset($_GET['before_id']) && $_GET['before_id'] !== ''
        ? filter_var($_GET['before_id'], FILTER_VALIDATE_INT)
        : null;
    $limit = min(max((int) ($_GET['limit'] ?? 20), 1), 50);

    try {
        $stmt = $pdo->prepare('select public.get_posts(:me, :user, :before_id, :limit)');
        $stmt->bindValue(':me', $me);
        $stmt->bindValue(':user', $target);
        $stmt->bindValue(
            ':before_id',
            ($beforeId !== null && $beforeId !== false) ? $beforeId : null,
            ($beforeId !== null && $beforeId !== false) ? PDO::PARAM_INT : PDO::PARAM_NULL
        );
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->execute();

        $posts = [];
        foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $raw) {
            $decoded = json_decode((string) $raw, true);
            if (is_array($decoded)) {
                $posts[] = $decoded;
            }
        }
        json_ok($posts);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not load posts');
    }
}

$body = read_json_body();

if ($action === 'like' && ($method === 'POST' || $method === 'DELETE')) {
    $postId = filter_var($_GET['post_id'] ?? ($body['post_id'] ?? null), FILTER_VALIDATE_INT);
    if ($postId === false || $postId <= 0) {
        json_error('Invalid post id', 400, 'INVALID_POST');
    }
    try {
        if ($method === 'POST') {
            $stmt = $pdo->prepare(
                'insert into public.post_likes (post_id, user_id) values (:pid, :me) on conflict do nothing'
            );
            $stmt->execute([':pid' => $postId, ':me' => $me]);
            json_ok(['liked' => true]);
        }
        $stmt = $pdo->prepare('delete from public.post_likes where post_id = :pid and user_id = :me');
        $stmt->execute([':pid' => $postId, ':me' => $me]);
        json_ok(['liked' => false]);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not update your like');
    }
}

if ($method === 'POST') {
    $text = trim((string) ($body['body'] ?? ''));
    $photoPath = isset($body['photo_path']) && $body['photo_path'] !== '' ? (string) $body['photo_path'] : null;

    try {
        $stmt = $pdo->prepare(
            'insert into public.posts (user_id, body, photo_path)
             values (:me, :body, :photo)
             returning post_id, user_id, body, photo_path, created_at, edited_at'
        );
        $stmt->execute([':me' => $me, ':body' => $text, ':photo' => $photoPath]);
        json_ok($stmt->fetch(), 201);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not publish your post');
    }
}

if ($method === 'PATCH') {
    $postId = filter_var($body['post_id'] ?? null, FILTER_VALIDATE_INT);
    if ($postId === false || $postId <= 0) {
        json_error('Invalid post id', 400, 'INVALID_POST');
    }
    $text = trim((string) ($body['body'] ?? ''));
    $photoPath = isset($body['photo_path']) && $body['photo_path'] !== '' ? (string) $body['photo_path'] : null;

    try {
        $stmt = $pdo->prepare(
            'update public.posts
             set body = :body, photo_path = :photo
             where post_id = :pid and user_id = :me
             returning post_id, user_id, body, photo_path, created_at, edited_at'
        );
        $stmt->execute([':body' => $text, ':photo' => $photoPath, ':pid' => $postId, ':me' => $me]);
        $row = $stmt->fetch();
        if (!$row) {
            json_error('Post not found', 404, 'NOT_FOUND');
        }
        json_ok($row);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not save your changes');
    }
}

if ($method === 'DELETE') {
    $postId = filter_var($_GET['post_id'] ?? ($body['post_id'] ?? null), FILTER_VALIDATE_INT);
    if ($postId === false || $postId <= 0) {
        json_error('Invalid post id', 400, 'INVALID_POST');
    }
    try {
        $stmt = $pdo->prepare('delete from public.posts where post_id = :pid and user_id = :me');
        $stmt->execute([':pid' => $postId, ':me' => $me]);
        json_ok(['deleted' => true]);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not delete your post');
    }
}

json_error('Unknown post action', 400, 'UNKNOWN_ACTION');
