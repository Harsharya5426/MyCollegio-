<?php
declare(strict_types=1);

/**
 * Secondary PHP 8.2 Endpoints:
 * Senior Videos, Document Vault (outside web root), Choice-Filling,
 * Seniors, Notifications, Global Search, and Admin CRUD/Moderation.
 */
final class SecondaryController
{
    public static function listVideos(array $query): mixed
    {
        $category = trim((string)($query['category'] ?? ''));
        $search = trim((string)($query['search'] ?? $query['q'] ?? ''));
        $where = ["(status = 'approved' OR status IS NULL)"];
        $params = [];
        if ($category !== '' && strtoupper($category) !== 'ALL') {
            $where[] = 'category = ?';
            $params[] = $category;
        }
        if ($search !== '') {
            $where[] = '(title LIKE ? OR college_name LIKE ? OR senior_name LIKE ?)';
            $params[] = "%{$search}%";
            $params[] = "%{$search}%";
            $params[] = "%{$search}%";
        }
        $rows = Database::all('SELECT * FROM senior_experience_videos WHERE ' . implode(' AND ', $where) . ' ORDER BY id DESC LIMIT 60', $params);
        return Response::json(['success' => true, 'videos' => $rows]);
    }

    public static function uploadVideo(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireRole($authContext['user'], ['senior', 'admin', 'super_admin']);
        if (($user['role'] ?? '') === 'senior' && ($user['approval_status'] ?? 'approved') !== 'approved') {
            return Response::error('Mentor profile is pending admin approval.', 403, ['code' => 'MENTOR_PENDING_APPROVAL']);
        }
        $title = Security::sanitizeText($body['title'] ?? '', 200);
        $college = Security::sanitizeText($body['college_name'] ?? '', 200);
        $category = Security::sanitizeText($body['category'] ?? 'Campus Tour', 80);
        $desc = Security::sanitizeText($body['description'] ?? '', 1500);
        $url = trim((string)($body['video_url'] ?? ''));
        if ($title === '' || $college === '') {
            return Response::error('title and college_name are required.', 400);
        }
        $res = Database::run(
            'INSERT INTO senior_experience_videos (senior_id, senior_name, senior_email, title, college_name, category, description, video_url, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$user['id'], $user['name'] ?? 'Senior', $user['email'], $title, $college, $category, $desc, $url, 'pending']
        );
        $video = Database::get('SELECT * FROM senior_experience_videos WHERE id = ?', [$res['lastID']]);
        return Response::json(['success' => true, 'video' => $video], 201);
    }

    public static function myVideos(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $rows = Database::all('SELECT * FROM senior_experience_videos WHERE senior_email = ? ORDER BY id DESC', [$user['email']]);
        return Response::json(['success' => true, 'count' => count($rows), 'videos' => $rows]);
    }

    public static function videoCategories(): mixed
    {
        $rows = Database::all("SELECT category, COUNT(*) AS count FROM senior_experience_videos WHERE (status = 'approved' OR status IS NULL) GROUP BY category ORDER BY count DESC");
        return Response::json(['success' => true, 'categories' => $rows]);
    }

    public static function videoColleges(): mixed
    {
        $rows = Database::all("SELECT college_name, COUNT(*) AS count FROM senior_experience_videos WHERE (status = 'approved' OR status IS NULL) GROUP BY college_name ORDER BY count DESC");
        return Response::json(['success' => true, 'colleges' => $rows]);
    }

    public static function videoSuggestions(array $query): mixed
    {
        $q = trim((string)($query['q'] ?? ''));
        if (strlen($q) < 2) {
            return Response::json(['success' => true, 'suggestions' => []]);
        }
        $term = "%{$q}%";
        $rows = Database::all("SELECT id, title, college_name, senior_name FROM senior_experience_videos WHERE (status = 'approved' OR status IS NULL) AND (title LIKE ? OR college_name LIKE ? OR senior_name LIKE ?) LIMIT 8", [$term, $term, $term]);
        return Response::json(['success' => true, 'suggestions' => $rows]);
    }

    public static function videoDetail(int $id): mixed
    {
        $video = Database::get('SELECT * FROM senior_experience_videos WHERE id = ?', [$id]);
        if (!$video) {
            return Response::error('Video not found.', 404);
        }
        Database::run('UPDATE senior_experience_videos SET views_count = COALESCE(views_count, 0) + 1 WHERE id = ?', [$id]);
        return Response::json(['success' => true, 'video' => $video]);
    }

    public static function updateVideo(array $authContext, int $id, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $video = Database::get('SELECT * FROM senior_experience_videos WHERE id = ?', [$id]);
        if (!$video) {
            return Response::error('Video not found.', 404);
        }
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin', 'mentorship_admin'], true);
        if (!$isAdmin && $video['senior_email'] !== $user['email']) {
            return Response::error('Forbidden.', 403);
        }
        Database::run(
            'UPDATE senior_experience_videos SET title = COALESCE(?, title), college_name = COALESCE(?, college_name), category = COALESCE(?, category), description = COALESCE(?, description) WHERE id = ?',
            [$body['title'] ?? null, $body['college_name'] ?? null, $body['category'] ?? null, $body['description'] ?? null, $id]
        );
        return Response::json(['success' => true]);
    }

    public static function deleteVideo(array $authContext, int $id): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $video = Database::get('SELECT * FROM senior_experience_videos WHERE id = ?', [$id]);
        if (!$video) {
            return Response::error('Video not found.', 404);
        }
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin', 'mentorship_admin'], true);
        if (!$isAdmin && $video['senior_email'] !== $user['email']) {
            return Response::error('Forbidden.', 403);
        }
        Database::run('DELETE FROM senior_experience_videos WHERE id = ?', [$id]);
        return Response::json(['success' => true]);
    }

    public static function updateVideoStatus(array $authContext, int $id, array $body): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'mentorship_admin']);
        $status = Security::sanitizeText($body['status'] ?? 'approved', 30);
        Database::run('UPDATE senior_experience_videos SET status = ? WHERE id = ?', [$status, $id]);
        return Response::json(['success' => true, 'status' => $status]);
    }

    public static function streamVideoMedia(string $subdir, string $filename): mixed
    {
        $safe = basename($filename);
        if ($safe === '' || $safe !== $filename || str_contains($safe, '..')) {
            return Response::error('Invalid filename.', 400);
        }
        $baseDir = realpath(dirname(__DIR__) . '/storage/' . $subdir);
        $target = $baseDir ? realpath($baseDir . '/' . $safe) : false;
        if (!$baseDir || !$target || !str_starts_with($target, $baseDir) || !is_file($target)) {
            return Response::error('Media file not found.', 404);
        }
        if (Response::$testMode) {
            return Response::json(['success' => true, 'file' => $safe, 'size' => filesize($target)]);
        }
        header('X-Content-Type-Options: nosniff');
        header('Content-Type: ' . ($subdir === 'thumbnails' ? 'image/jpeg' : 'video/mp4'));
        header('Accept-Ranges: bytes');
        header('Content-Length: ' . filesize($target));
        readfile($target);
        exit;
    }

    public static function downloadDocument(array $authContext, int $id): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $doc = Database::get('SELECT * FROM documents WHERE id = ?', [$id]);
        if (!$doc) {
            return Response::error('Document not found.', 404);
        }
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin', 'counselling_admin'], true);
        if (!$isAdmin && $doc['student_email'] !== $user['email']) {
            return Response::error('Forbidden: cannot download another user document.', 403);
        }
        $baseDir = realpath(dirname(__DIR__) . '/storage/documents');
        $safe = basename((string)$doc['stored_filename']);
        $path = $baseDir ? realpath($baseDir . '/' . $safe) : false;
        if (!$baseDir || !$path || !str_starts_with($path, $baseDir) || !is_file($path)) {
            return Response::error('Stored document file not found.', 404);
        }
        if (Response::$testMode) {
            return Response::json([
                'success' => true,
                'original_name' => $doc['original_name'],
                'mime_type' => $doc['mime_type'],
                'size_bytes' => (int)$doc['size_bytes'],
            ]);
        }
        header('X-Content-Type-Options: nosniff');
        header('Content-Type: ' . ($doc['mime_type'] ?: 'application/octet-stream'));
        header('Content-Disposition: attachment; filename="' . str_replace('"', '', basename((string)$doc['original_name'])) . '"');
        header('Content-Length: ' . filesize($path));
        readfile($path);
        exit;
    }

    public static function listDocuments(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $rows = Database::all('SELECT id, doc_type, original_name, mime_type, size_bytes, created_at FROM documents WHERE student_email = ? ORDER BY id DESC', [$user['email']]);
        return Response::json(['success' => true, 'documents' => $rows]);
    }

    public static function uploadDocument(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $docType = Security::sanitizeText($body['docType'] ?? 'general', 60);
        $origName = basename((string)($body['originalName'] ?? 'document.pdf'));
        $mime = strtolower(Security::sanitizeText($body['mimeType'] ?? 'application/pdf', 80));
        $allowedMimes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain'];
        $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        $allowedExts = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'txt'];
        if (!in_array($mime, $allowedMimes, true) || ($ext !== '' && !in_array($ext, $allowedExts, true))) {
            return Response::error('Unsupported document type or extension.', 400);
        }
        $b64 = (string)($body['base64Data'] ?? '');
        if ($b64 === '') {
            return Response::error('Document data is required.', 400);
        }
        $raw = str_contains($b64, ',') ? explode(',', $b64, 2)[1] : $b64;
        $bin = base64_decode($raw, true);
        if ($bin === false || strlen($bin) > 10 * 1024 * 1024) {
            return Response::error('Invalid or oversized document (max 10 MB).', 400);
        }
        $storageDir = dirname(__DIR__) . '/storage/documents';
        if (!is_dir($storageDir)) {
            @mkdir($storageDir, 0750, true);
        }
        $safeFile = bin2hex(random_bytes(12)) . '_' . preg_replace('/[^a-zA-Z0-9._-]/', '_', $origName);
        file_put_contents($storageDir . '/' . $safeFile, $bin);

        $res = Database::run(
            'INSERT INTO documents (student_email, doc_type, original_name, stored_filename, mime_type, size_bytes) VALUES (?, ?, ?, ?, ?, ?)',
            [$user['email'], $docType, $origName, $safeFile, $mime, strlen($bin)]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function deleteDocument(array $authContext, int $id): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $doc = Database::get('SELECT * FROM documents WHERE id = ?', [$id]);
        if (!$doc) {
            return Response::error('Document not found.', 404);
        }
        if ($doc['student_email'] !== $user['email']) {
            return Response::error('Forbidden: cannot delete another user document.', 403);
        }
        $path = dirname(__DIR__) . '/storage/documents/' . basename((string)$doc['stored_filename']);
        if (is_file($path)) {
            @unlink($path);
        }
        Database::run('DELETE FROM documents WHERE id = ?', [$id]);
        return Response::json(['success' => true]);
    }

    public static function listSeniors(): mixed
    {
        $rows = Database::all("SELECT * FROM seniors WHERE is_verified = 1 OR status = 'approved' ORDER BY id DESC LIMIT 60");
        return Response::json(['success' => true, 'seniors' => $rows]);
    }

    public static function notifications(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $rows = Database::all('SELECT * FROM notifications WHERE user_email = ? ORDER BY id DESC LIMIT 30', [$user['email']]);
        return Response::json(['success' => true, 'notifications' => $rows]);
    }

    public static function search(array $query): mixed
    {
        $q = trim((string)($query['q'] ?? ''));
        if ($q === '') {
            return Response::json(['success' => true, 'results' => ['colleges' => [], 'opportunities' => []]]);
        }
        $colleges = Database::all('SELECT id, name, state FROM colleges WHERE name LIKE ? OR state LIKE ? LIMIT 15', ["%{$q}%", "%{$q}%"]);
        $opps = Database::all('SELECT id, title, organizer, opportunity_type FROM opportunities WHERE title LIKE ? LIMIT 15', ["%{$q}%"]);
        return Response::json(['success' => true, 'results' => ['colleges' => $colleges, 'opportunities' => $opps]]);
    }

    public static function approveMentor(array $authContext, int $userId): mixed
    {
        $admin = AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'mentorship_admin']);
        $user = Database::get('SELECT * FROM users WHERE id = ?', [$userId]);
        if (!$user) {
            return Response::error('Mentor account not found.', 404);
        }
        Database::run("UPDATE users SET approval_status = 'approved', status = 'active' WHERE id = ?", [$userId]);
        Database::run("UPDATE mentor_profiles SET approval_status = 'approved' WHERE user_id = ?", [$userId]);
        Database::run("UPDATE seniors SET is_verified = 1, status = 'approved' WHERE user_id = ? OR email = ?", [$userId, $user['email'] ?? '']);
        Logger::log('info', 'Admin approved mentor', ['adminId' => $admin['id'], 'mentorUserId' => $userId]);
        Logger::audit((int)$admin['id'], (string)$admin['email'], (string)$admin['role'], 'mentor.approved', 'user', (string)$userId, 'success', ['mentorEmail' => $user['email'] ?? '']);
        return Response::json(['success' => true, 'message' => 'Mentor account approved successfully.']);
    }

    public static function listChoiceFilling(array $authContext): mixed
    {
        return CounsellingController::listChoiceFillingRequests($authContext);
    }
}
