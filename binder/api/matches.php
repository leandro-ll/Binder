<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

require_method('GET');
$me = require_auth();
$pdo = db();
$action = (string) ($_GET['action'] ?? '');

if ($action === 'has-unread') {
    try {
        $stmt = $pdo->prepare('select public.has_unread(:me)');
        $stmt->execute([':me' => $me]);
        json_ok((bool) $stmt->fetchColumn());
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not check unread messages');
    }
}

if (isset($_GET['match_id']) && $_GET['match_id'] !== '') {
    $matchId = filter_var($_GET['match_id'], FILTER_VALIDATE_INT);
    if ($matchId === false || $matchId <= 0) {
        json_ok(null);
    }
    try {
        $stmt = $pdo->prepare(
            'select match_id, user1_id, user2_id, created_at
             from public.matches
             where match_id = :id and (:me1 = user1_id or :me2 = user2_id)
             limit 1'
        );
        $stmt->execute([':id' => $matchId, ':me1' => $me, ':me2' => $me]);
        $row = $stmt->fetch();
        json_ok($row ?: null);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not load conversation');
    }
}

try {
    $stmt = $pdo->prepare('select public.get_my_matches(:me)');
    $stmt->execute([':me' => $me]);
    $matches = [];
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $raw) {
        $decoded = json_decode((string) $raw, true);
        if (is_array($decoded)) {
            $matches[] = $decoded;
        }
    }
    json_ok($matches);
} catch (PDOException $e) {
    handle_pdo_error($e, 'Could not load matches');
}
