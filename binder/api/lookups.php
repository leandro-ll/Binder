<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

require_method('GET');
$type = (string) ($_GET['type'] ?? '');

try {
    $pdo = db();
    switch ($type) {
        case 'campuses':
            $rows = $pdo->query('select campus_id, name from public.campuses order by name asc')->fetchAll();
            json_ok($rows);

        case 'majors':
            $rows = $pdo->query('select major_id, name from public.majors order by name asc')->fetchAll();
            json_ok($rows);

        case 'skills':
            $rows = $pdo->query('select skill_id, name, category from public.skills order by name asc')->fetchAll();
            json_ok($rows);

        case 'competitions':
            $order = ($_GET['order'] ?? '') === 'name' ? 'name asc' : 'registration_deadline asc, name asc';
            $rows = $pdo->query(
                "select competition_id, name, organizer, category, description,
                        registration_deadline, event_date, max_team_size, link
                 from public.competitions
                 order by {$order}"
            )->fetchAll();
            json_ok($rows);

        case 'my_competitions':
            $uid = require_auth();
            $stmt = $pdo->prepare('select competition_id from public.user_competitions where user_id = :uid');
            $stmt->execute([':uid' => $uid]);
            json_ok($stmt->fetchAll());

        default:
            json_error('Invalid lookup type', 400, 'INVALID_TYPE');
    }
} catch (PDOException $e) {
    handle_pdo_error($e, 'Could not load lookup data');
}
