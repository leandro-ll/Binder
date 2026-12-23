<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

$method = require_method('GET', 'POST');
$me = require_auth();
$pdo = db();

function assert_match_member(PDO $pdo, int $matchId, string $me): array {
    $stmt = $pdo->prepare(
        'select match_id, user1_id, user2_id
         from public.matches
         where match_id = :id and (:me1 = user1_id or :me2 = user2_id)
         limit 1'
    );
    $stmt->execute([':id' => $matchId, ':me1' => $me, ':me2' => $me]);
    $match = $stmt->fetch();
    if (!$match) {
        json_error('Conversation not found', 404, 'NOT_FOUND');
    }
    return $match;
}

if ($method === 'GET') {
    $matchId = filter_var($_GET['match_id'] ?? null, FILTER_VALIDATE_INT);
    if ($matchId === false || $matchId <= 0) {
        json_error('Invalid match id', 400, 'INVALID_MATCH');
    }
    $afterId = isset($_GET['after_id']) && $_GET['after_id'] !== ''
        ? filter_var($_GET['after_id'], FILTER_VALIDATE_INT)
        : null;
    $limit = min(max((int) ($_GET['limit'] ?? 500), 1), 500);

    try {
        $match = assert_match_member($pdo, $matchId, $me);
        $otherId = $match['user1_id'] === $me ? $match['user2_id'] : $match['user1_id'];

        if ($afterId !== null && $afterId !== false && $afterId > 0) {
            $stmt = $pdo->prepare(
                'select message_id, match_id, sender_id, body, sent_at
                 from public.messages
                 where match_id = :mid and message_id > :after_id
                 order by sent_at asc, message_id asc
                 limit :lim'
            );
            $stmt->bindValue(':mid', $matchId, PDO::PARAM_INT);
            $stmt->bindValue(':after_id', $afterId, PDO::PARAM_INT);
            $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
            $stmt->execute();
            $rows = $stmt->fetchAll();
        } else {
            $stmt = $pdo->prepare(
                'select message_id, match_id, sender_id, body, sent_at
                 from public.messages
                 where match_id = :mid
                 order by sent_at desc, message_id desc
                 limit :lim'
            );
            $stmt->bindValue(':mid', $matchId, PDO::PARAM_INT);
            $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
            $stmt->execute();
            $rows = array_reverse($stmt->fetchAll());
        }

        $readStmt = $pdo->prepare(
            'select last_read_message_id
             from public.match_reads
             where match_id = :mid and user_id = :other
             limit 1'
        );
        $readStmt->execute([':mid' => $matchId, ':other' => $otherId]);
        $otherRead = $readStmt->fetchColumn();

        json_ok([
            'messages' => $rows,
            'other_read_id' => $otherRead !== false && $otherRead !== null ? (int) $otherRead : null,
        ]);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not load messages');
    }
}

$action = (string) ($_GET['action'] ?? '');
$body = read_json_body();
$matchId = filter_var($body['match_id'] ?? null, FILTER_VALIDATE_INT);
if ($matchId === false || $matchId <= 0) {
    json_error('Invalid match id', 400, 'INVALID_MATCH');
}

if ($action === 'send') {
    $text = trim((string) ($body['body'] ?? ''));
    if ($text === '' || mb_strlen($text) > 1000) {
        json_error('Message must be 1 to 1000 characters', 400, 'INVALID_MESSAGE');
    }
    try {
        assert_match_member($pdo, $matchId, $me);
        $stmt = $pdo->prepare(
            'insert into public.messages (match_id, sender_id, body)
             values (:mid, :me, :body)
             returning message_id, match_id, sender_id, body, sent_at'
        );
        $stmt->execute([':mid' => $matchId, ':me' => $me, ':body' => $text]);
        json_ok($stmt->fetch(), 201);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not send your message');
    }
}

if ($action === 'mark-read') {
    try {
        $stmt = $pdo->prepare('select public.mark_read(:me, :mid)');
        $stmt->bindValue(':me', $me);
        $stmt->bindValue(':mid', $matchId, PDO::PARAM_INT);
        $stmt->execute();
        $marker = $stmt->fetchColumn();
        json_ok($marker !== false && $marker !== null ? (int) $marker : null);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not update read status');
    }
}

json_error('Unknown chat action', 400, 'UNKNOWN_ACTION');
