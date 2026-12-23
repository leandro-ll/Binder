<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

$method = require_method('POST', 'DELETE');
$me = require_auth();

const ALLOWED_BUCKETS = ['avatars', 'media'];
const ALLOWED_MIME_EXT = [
    'image/jpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
];
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

$uploadsRoot = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'uploads';

function safe_user_path(string $bucket, string $relPath, string $me, string $uploadsRoot): string {
    if (!in_array($bucket, ALLOWED_BUCKETS, true)) {
        json_error('Invalid upload bucket', 400, 'INVALID_BUCKET');
    }
    $clean = ltrim(str_replace('\\', '/', $relPath), '/');
    if (
        $clean === ''
        || str_contains($clean, '..')
        || str_contains($clean, "\0")
        || !str_starts_with($clean, $me . '/')
        || !preg_match('/^[0-9a-f-]+\/[a-zA-Z0-9._\/-]+$/i', $clean)
    ) {
        json_error('Invalid file path', 400, 'INVALID_PATH');
    }
    return $uploadsRoot . DIRECTORY_SEPARATOR . $bucket . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $clean);
}

if ($method === 'DELETE') {
    $body = read_json_body();
    $bucket = (string) ($body['bucket'] ?? '');
    $paths = is_array($body['paths'] ?? null) ? $body['paths'] : [];
    $removed = 0;
    foreach ($paths as $relPath) {
        $fullPath = safe_user_path($bucket, (string) $relPath, $me, $uploadsRoot);
        if (is_file($fullPath) && @unlink($fullPath)) {
            $removed++;
        }
    }
    json_ok(['removed' => $removed]);
}

// POST: multipart file upload
$bucket = (string) ($_POST['bucket'] ?? '');
$relPath = (string) ($_POST['path'] ?? '');
$file = $_FILES['file'] ?? null;

if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
    json_error('No valid image uploaded', 400, 'UPLOAD_FAILED');
}
if (($file['size'] ?? 0) <= 0 || $file['size'] > MAX_BYTES) {
    json_error('Image must be 2 MB or smaller', 400, 'FILE_TOO_LARGE');
}

$finfo = new finfo(FILEINFO_MIME_TYPE);
$mime = (string) $finfo->file((string) $file['tmp_name']);
if (!isset(ALLOWED_MIME_EXT[$mime])) {
    json_error('Only JPG, PNG, and WebP images are allowed', 400, 'INVALID_MIME');
}

$destPath = safe_user_path($bucket, $relPath, $me, $uploadsRoot);
$destDir = dirname($destPath);
if (!is_dir($destDir) && !mkdir($destDir, 0755, true) && !is_dir($destDir)) {
    json_error('Could not prepare upload directory', 500, 'UPLOAD_DIR_ERROR');
}

if (!move_uploaded_file((string) $file['tmp_name'], $destPath)) {
    json_error('Could not save uploaded image', 500, 'UPLOAD_SAVE_ERROR');
}

json_ok(['path' => ltrim(str_replace('\\', '/', $relPath), '/')], 201);
