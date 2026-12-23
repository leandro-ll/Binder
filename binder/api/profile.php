<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

$method = require_method('GET', 'POST', 'PATCH', 'DELETE');
$me = require_auth();
$pdo = db();
$action = (string) ($_GET['action'] ?? '');

if ($method === 'GET') {
    $mode = (string) ($_GET['mode'] ?? 'page');
    if ($mode === 'me') {
        try {
            $stmt = $pdo->prepare(
                'select p.user_id, p.full_name, p.photo_path,
                        jsonb_build_object(\'name\', c.name) as campus,
                        jsonb_build_object(\'name\', m.name) as major
                 from public.profiles p
                 join public.campuses c using (campus_id)
                 join public.majors m using (major_id)
                 where p.user_id = :me'
            );
            $stmt->execute([':me' => $me]);
            $row = $stmt->fetch();
            if (!$row) {
                json_error('Profile not found', 404, 'NOT_FOUND');
            }
            $row['campus'] = json_decode((string) $row['campus'], true);
            $row['major'] = json_decode((string) $row['major'], true);
            json_ok($row);
        } catch (PDOException $e) {
            handle_pdo_error($e, 'Could not load your profile');
        }
    }

    $target = isset($_GET['user_id']) && $_GET['user_id'] !== '' ? (string) $_GET['user_id'] : $me;
    if (!is_valid_uuid($target)) {
        json_ok(null);
    }

    $fn = $mode === 'card' ? 'public.get_profile' : 'public.get_profile_page';
    try {
        $stmt = $pdo->prepare("select {$fn}(:me, :target)");
        $stmt->execute([':me' => $me, ':target' => $target]);
        $raw = $stmt->fetchColumn();
        json_ok($raw !== false && $raw !== null ? json_decode((string) $raw, true) : null);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not load profile');
    }
}

$body = read_json_body();

if ($action === 'update' && ($method === 'PATCH' || $method === 'POST')) {
    $allowed = ['bio', 'campus_id', 'major_id', 'batch_year', 'availability', 'commitment', 'photo_path'];
    $sets = [];
    $params = [':me' => $me];

    foreach ($allowed as $col) {
        if (!array_key_exists($col, $body)) {
            continue;
        }
        $sets[] = "{$col} = :{$col}";
        $params[":{$col}"] = $body[$col];
    }

    if ($sets === []) {
        json_error('No fields to update', 400, 'EMPTY_UPDATE');
    }

    try {
        $sql = 'update public.profiles set ' . implode(', ', $sets) . ' where user_id = :me returning user_id';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $updated = $stmt->fetch();
        if (!$updated) {
            json_error('Profile not found', 404, 'NOT_FOUND');
        }
        json_ok($updated);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not save your profile');
    }
}

if ($action === 'skills' && $method === 'POST') {
    $toAdd = is_array($body['add'] ?? null) ? array_map('intval', $body['add']) : [];
    $toRemove = is_array($body['remove'] ?? null) ? array_map('intval', $body['remove']) : [];

    try {
        $pdo->beginTransaction();
        if ($toAdd !== []) {
            $ins = $pdo->prepare(
                'insert into public.user_skills (user_id, skill_id) values (:me, :sid) on conflict do nothing'
            );
            foreach ($toAdd as $sid) {
                $ins->execute([':me' => $me, ':sid' => $sid]);
            }
        }
        if ($toRemove !== []) {
            $del = $pdo->prepare(
                'delete from public.user_skills where user_id = :me and skill_id = :sid'
            );
            foreach ($toRemove as $sid) {
                $del->execute([':me' => $me, ':sid' => $sid]);
            }
        }
        $pdo->commit();
        json_ok(['updated' => true]);
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        handle_pdo_error($e, 'Could not update skills');
    }
}

if ($action === 'achievement-add' && $method === 'POST') {
    $title = trim((string) ($body['title'] ?? ''));
    $year = (int) ($body['year'] ?? 0);
    $result = isset($body['result']) && trim((string) $body['result']) !== '' ? trim((string) $body['result']) : null;

    try {
        $stmt = $pdo->prepare(
            'insert into public.achievements (user_id, title, year, result)
             values (:me, :title, :year, :result)
             returning achievement_id, user_id, title, year, result, to_jsonb(photo_paths) as photo_paths'
        );
        $stmt->execute([':me' => $me, ':title' => $title, ':year' => $year, ':result' => $result]);
        $row = $stmt->fetch();
        $row['photo_paths'] = json_decode((string) $row['photo_paths'], true) ?? [];
        json_ok($row, 201);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not add achievement');
    }
}

if ($action === 'achievement-photos' && ($method === 'PATCH' || $method === 'POST')) {
    $achId = (int) ($body['achievement_id'] ?? 0);
    $paths = is_array($body['photo_paths'] ?? null) ? array_values(array_map('strval', $body['photo_paths'])) : [];
    if ($achId <= 0) {
        json_error('Invalid achievement id', 400, 'INVALID_ID');
    }

    try {
        $stmt = $pdo->prepare(
            'update public.achievements
             set photo_paths = :paths::text[]
             where achievement_id = :id and user_id = :me
             returning achievement_id'
        );
        $stmt->execute([
            ':paths' => pg_text_array($paths),
            ':id' => $achId,
            ':me' => $me,
        ]);
        if (!$stmt->fetch()) {
            json_error('Achievement not found', 404, 'NOT_FOUND');
        }
        json_ok(['achievement_id' => $achId, 'photo_paths' => $paths]);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not update achievement photos');
    }
}

if ($action === 'achievement-delete' && $method === 'DELETE') {
    $achId = (int) ($_GET['achievement_id'] ?? ($body['achievement_id'] ?? 0));
    if ($achId <= 0) {
        json_error('Invalid achievement id', 400, 'INVALID_ID');
    }
    try {
        $stmt = $pdo->prepare('delete from public.achievements where achievement_id = :id and user_id = :me');
        $stmt->execute([':id' => $achId, ':me' => $me]);
        json_ok(['deleted' => true]);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not remove achievement');
    }
}

if ($action === 'competition' && ($method === 'POST' || $method === 'DELETE')) {
    $compId = (int) ($_GET['competition_id'] ?? ($body['competition_id'] ?? 0));
    if ($compId <= 0) {
        json_error('Invalid competition id', 400, 'INVALID_ID');
    }
    try {
        if ($method === 'POST') {
            $stmt = $pdo->prepare(
                'insert into public.user_competitions (user_id, competition_id)
                 values (:me, :cid) on conflict do nothing'
            );
            $stmt->execute([':me' => $me, ':cid' => $compId]);
            json_ok(['aimed' => true]);
        }
        $stmt = $pdo->prepare(
            'delete from public.user_competitions where user_id = :me and competition_id = :cid'
        );
        $stmt->execute([':me' => $me, ':cid' => $compId]);
        json_ok(['aimed' => false]);
    } catch (PDOException $e) {
        handle_pdo_error($e, 'Could not update competition');
    }
}

json_error('Unknown profile action', 400, 'UNKNOWN_ACTION');
