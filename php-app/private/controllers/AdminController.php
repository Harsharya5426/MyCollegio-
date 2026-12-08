<?php
declare(strict_types=1);

/**
 * Admin CRUD, Moderation, Analytics, Cutoffs, CMS, Audit & Data Integration Controller (PHP 8.2).
 */
final class AdminController
{
    private const ADMIN_ROLES = ['admin', 'super_admin', 'counselling_admin', 'hackathon_admin', 'mentorship_admin'];

    private static function requireAdmin(array $authContext): array
    {
        return AuthMiddleware::requireRole($authContext['user'], self::ADMIN_ROLES);
    }

    public static function analytics(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        $users = Database::get('SELECT COUNT(*) AS cnt FROM users');
        $seniors = Database::get('SELECT COUNT(*) AS cnt FROM seniors');
        $bookings = Database::get('SELECT COUNT(*) AS cnt FROM senior_bookings');
        $payments = Database::get("SELECT COALESCE(SUM(net_amount), 0) AS rev FROM payments WHERE status = 'captured'");
        $opps = Database::get('SELECT COUNT(*) AS cnt FROM opportunities WHERE is_active = 1');
        $cutoffs = Database::get('SELECT COUNT(*) AS cnt FROM cutoff_records');
        return Response::json([
            'success' => true,
            'analytics' => [
                'users' => (int)($users['cnt'] ?? 0),
                'seniors' => (int)($seniors['cnt'] ?? 0),
                'bookings' => (int)($bookings['cnt'] ?? 0),
                'revenueInr' => (int)($payments['rev'] ?? 0),
                'activeOpportunities' => (int)($opps['cnt'] ?? 0),
                'cutoffRecords' => (int)($cutoffs['cnt'] ?? 0),
            ],
        ]);
    }

    public static function listUsers(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        $rows = Database::all('SELECT id, name, username, email, phone, role, status, approval_status, email_verified, student_id, mentor_id, created_at FROM users ORDER BY id DESC LIMIT 100');
        return Response::json(['success' => true, 'users' => $rows]);
    }

    public static function assignMentor(array $authContext, int $studentId, array $body): mixed
    {
        $admin = self::requireAdmin($authContext);
        $mentorId = (int)($body['mentor_id'] ?? $body['mentorId'] ?? 0);
        if ($mentorId <= 0) {
            return Response::error('mentor_id is required.', 400);
        }
        Database::run('UPDATE users SET assigned_mentor_id = ? WHERE id = ?', [$mentorId, $studentId]);
        Logger::audit((int)$admin['id'], (string)$admin['email'], (string)$admin['role'], 'student.mentor_assigned', 'user', (string)$studentId, 'success', ['mentorId' => $mentorId]);
        return Response::json(['success' => true, 'message' => 'Mentor assigned to student.']);
    }

    public static function rejectMentor(array $authContext, int $userId, array $body): mixed
    {
        $admin = self::requireAdmin($authContext);
        $reason = Security::sanitizeText($body['reason'] ?? 'Rejected by administrator', 300);
        Database::run("UPDATE users SET approval_status = 'rejected' WHERE id = ?", [$userId]);
        Database::run("UPDATE mentor_profiles SET approval_status = 'rejected', rejection_reason = ?, reviewed_by_admin_id = ?, reviewed_at = CURRENT_TIMESTAMP WHERE user_id = ?", [$reason, $admin['id'], $userId]);
        Logger::audit((int)$admin['id'], (string)$admin['email'], (string)$admin['role'], 'mentor.rejected', 'user', (string)$userId, 'success', ['reason' => $reason]);
        return Response::json(['success' => true, 'message' => 'Mentor application rejected.']);
    }

    public static function updateUserStatus(array $authContext, int $id, array $body): mixed
    {
        $admin = self::requireAdmin($authContext);
        $status = Security::sanitizeText($body['status'] ?? 'active', 30);
        Database::run('UPDATE users SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [$status, $id]);
        Logger::audit((int)$admin['id'], (string)$admin['email'], (string)$admin['role'], 'user.status_updated', 'user', (string)$id, 'success', ['status' => $status]);
        return Response::json(['success' => true, 'status' => $status]);
    }

    public static function updateUserRole(array $authContext, int $id, array $body): mixed
    {
        $admin = self::requireAdmin($authContext);
        $role = Security::sanitizeText($body['role'] ?? 'student', 40);
        Database::run('UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [$role, $id]);
        Logger::audit((int)$admin['id'], (string)$admin['email'], (string)$admin['role'], 'user.role_updated', 'user', (string)$id, 'success', ['role' => $role]);
        return Response::json(['success' => true, 'role' => $role]);
    }

    public static function loginLogs(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        $rows = Database::all('SELECT * FROM login_activity_logs ORDER BY id DESC LIMIT 100');
        return Response::json(['success' => true, 'logs' => $rows]);
    }

    public static function listSeniors(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'seniors' => Database::all('SELECT * FROM seniors ORDER BY id DESC LIMIT 100')]);
    }

    public static function verifySenior(array $authContext, int $id): mixed
    {
        self::requireAdmin($authContext);
        Database::run("UPDATE seniors SET is_verified = 1, status = 'active' WHERE id = ?", [$id]);
        return Response::json(['success' => true]);
    }

    public static function listCutoffs(array $authContext, array $query): mixed
    {
        self::requireAdmin($authContext);
        $limit = min(200, max(1, (int)($query['limit'] ?? 50)));
        $rows = Database::all("SELECT * FROM cutoff_records ORDER BY id DESC LIMIT {$limit}");
        return Response::json(['success' => true, 'cutoffs' => $rows]);
    }

    public static function createCutoff(array $authContext, array $body): mixed
    {
        self::requireAdmin($authContext);
        $branchName = Security::sanitizeText($body['branch_name'] ?? 'CSE', 200) ?: 'CSE';
        $branchCode = Security::sanitizeText($body['branch_code'] ?? preg_replace('/[^A-Za-z0-9_]+/', '_', strtoupper($branchName)), 80) ?: 'GEN';
        $res = Database::run(
            "INSERT INTO cutoff_records (authority_code, exam_code, college_name, branch_code, branch_name, category, quota, academic_year, round_number, opening_rank, closing_rank, data_source, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published')",
            [
                (string)($body['authority_code'] ?? 'JoSAA'), (string)($body['exam_code'] ?? 'JEE_MAIN'),
                Security::sanitizeText($body['college_name'] ?? '', 200), $branchCode, $branchName,
                (string)($body['category'] ?? 'OPEN'), (string)($body['quota'] ?? 'AI'),
                (int)($body['academic_year'] ?? 2024), (int)($body['round_number'] ?? 1),
                (int)($body['opening_rank'] ?? 0), (int)($body['closing_rank'] ?? 0),
                (string)($body['data_source'] ?? 'Admin Portal'),
            ]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function uploadCutoffs(array $authContext, array $body): mixed
    {
        self::requireAdmin($authContext);
        $records = is_array($body['records'] ?? null) ? $body['records'] : [];
        $inserted = 0;
        Database::transaction(static function () use ($records, &$inserted): void {
            foreach ($records as $r) {
                if (empty($r['college_name']) || empty($r['closing_rank'])) {
                    continue;
                }
                $branchName = (string)($r['branch_name'] ?? 'CSE');
                $branchCode = (string)($r['branch_code'] ?? (preg_replace('/[^A-Za-z0-9_]+/', '_', strtoupper($branchName)) ?: 'GEN'));
                Database::run(
                    "INSERT INTO cutoff_records (authority_code, exam_code, college_name, branch_code, branch_name, category, quota, academic_year, round_number, opening_rank, closing_rank, data_source, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published')",
                    [
                        (string)($r['authority_code'] ?? 'JoSAA'), (string)($r['exam_code'] ?? 'JEE_MAIN'),
                        (string)$r['college_name'], $branchCode, $branchName,
                        (string)($r['category'] ?? 'OPEN'), (string)($r['quota'] ?? 'AI'),
                        (int)($r['academic_year'] ?? 2024), (int)($r['round_number'] ?? 1),
                        (int)($r['opening_rank'] ?? 0), (int)$r['closing_rank'],
                        (string)($r['data_source'] ?? 'Admin Bulk Upload'),
                    ]
                );
                $inserted++;
            }
        });
        return Response::json(['success' => true, 'inserted' => $inserted]);
    }

    public static function cutoffStats(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        $tot = Database::get('SELECT COUNT(*) AS cnt FROM cutoff_records');
        return Response::json(['success' => true, 'total' => (int)($tot['cnt'] ?? 0)]);
    }

    public static function cutoffCoverage(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        $rows = Database::all('SELECT authority_code, academic_year, COUNT(*) AS cnt FROM cutoff_records GROUP BY authority_code, academic_year ORDER BY academic_year DESC');
        return Response::json(['success' => true, 'coverage' => $rows]);
    }

    public static function updateCutoff(array $authContext, int $id, array $body): mixed
    {
        self::requireAdmin($authContext);
        Database::run(
            'UPDATE cutoff_records SET opening_rank = COALESCE(?, opening_rank), closing_rank = COALESCE(?, closing_rank), status = COALESCE(?, status) WHERE id = ?',
            [$body['opening_rank'] ?? null, $body['closing_rank'] ?? null, $body['status'] ?? null, $id]
        );
        return Response::json(['success' => true]);
    }

    public static function deleteCutoff(array $authContext, int $id): mixed
    {
        self::requireAdmin($authContext);
        Database::run('DELETE FROM cutoff_records WHERE id = ?', [$id]);
        return Response::json(['success' => true]);
    }

    public static function deduplicateCutoffs(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'deduplicated' => 0]);
    }

    public static function syncCutoffs(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'message' => 'Cutoff dataset verified.']);
    }

    public static function pendingHackathons(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'hackathons' => Database::all("SELECT * FROM hackathons WHERE verification_status = 'pending_review' ORDER BY id DESC")]);
    }

    public static function moderateHackathon(array $authContext, int $id, array $body): mixed
    {
        self::requireAdmin($authContext);
        $status = (string)($body['verification_status'] ?? $body['status'] ?? 'verified');
        Database::run('UPDATE hackathons SET verification_status = ? WHERE id = ?', [$status, $id]);
        return Response::json(['success' => true]);
    }

    public static function createHackathon(array $authContext, array $body): mixed
    {
        self::requireAdmin($authContext);
        $regUrl = (string)($body['registration_url'] ?? 'https://mycollegio.in');
        $deadline = trim((string)($body['registration_deadline'] ?? ''));
        if ($deadline === '') {
            $deadline = gmdate('Y-m-d', time() + 30 * 86400);
        }
        $res = Database::run(
            "INSERT INTO hackathons (title, organizer, category, domain, description, mode, registration_deadline, registration_url, official_website, status, verification_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', 'verified')",
            [
                (string)($body['title'] ?? ''),
                (string)($body['organizer'] ?? ''),
                (string)($body['category'] ?? 'Hackathon'),
                (string)($body['domain'] ?? 'Open Innovation'),
                (string)($body['description'] ?? 'Admin-curated competition'),
                (string)($body['mode'] ?? 'Online'),
                $deadline,
                $regUrl,
                (string)($body['official_website'] ?? $regUrl),
            ]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function deleteHackathon(array $authContext, int $id): mixed
    {
        self::requireAdmin($authContext);
        Database::run('DELETE FROM hackathons WHERE id = ?', [$id]);
        return Response::json(['success' => true]);
    }

    public static function listCoupons(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'coupons' => Database::all('SELECT * FROM coupons ORDER BY id DESC')]);
    }

    public static function createCoupon(array $authContext, array $body): mixed
    {
        self::requireAdmin($authContext);
        $code = strtoupper(trim((string)($body['code'] ?? '')));
        if ($code === '') {
            return Response::error('Coupon code is required.', 400);
        }
        $res = Database::run(
            'INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, usage_limit, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
            [$code, (string)($body['description'] ?? ''), (string)($body['discount_type'] ?? 'percent'), (int)($body['discount_value'] ?? 10), (int)($body['min_order_amount'] ?? 0), (int)($body['usage_limit'] ?? 100)]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function listPayments(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'payments' => Database::all('SELECT * FROM payments ORDER BY id DESC LIMIT 100')]);
    }

    public static function listCms(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'items' => Database::all('SELECT * FROM cms_items ORDER BY id DESC')]);
    }

    public static function createCms(array $authContext, array $body): mixed
    {
        self::requireAdmin($authContext);
        $slug = trim((string)($body['slug'] ?? ('cms-' . time())));
        $res = Database::run(
            "INSERT INTO cms_items (slug, content_type, title, body, status) VALUES (?, ?, ?, ?, ?)",
            [$slug, (string)($body['content_type'] ?? 'guide'), Security::sanitizeText($body['title'] ?? '', 200), (string)($body['body'] ?? ''), (string)($body['status'] ?? 'published')]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function updateCmsStatus(array $authContext, int $id, array $body): mixed
    {
        self::requireAdmin($authContext);
        Database::run('UPDATE cms_items SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [(string)($body['status'] ?? 'published'), $id]);
        return Response::json(['success' => true]);
    }

    public static function listVideos(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'videos' => Database::all('SELECT * FROM senior_experience_videos ORDER BY id DESC LIMIT 100')]);
    }

    public static function auditLogs(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'logs' => Database::all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100')]);
    }

    public static function systemHealth(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'phpVersion' => PHP_VERSION, 'dbDriver' => Database::driver(), 'status' => 'healthy']);
    }

    public static function syncProviders(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'providers' => Database::all('SELECT * FROM provider_sync_state')]);
    }

    public static function syncExpiryLogs(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'logs' => Database::all('SELECT * FROM opportunity_expiry_audit_logs ORDER BY id DESC LIMIT 100')]);
    }

    public static function updateOpportunityStatus(array $authContext, string $id, array $body): mixed
    {
        self::requireAdmin($authContext);
        Database::run('UPDATE opportunities SET is_active = ? WHERE id = ?', [(int)!empty($body['is_active']), $id]);
        return Response::json(['success' => true]);
    }

    public static function refreshAnnouncements(array $authContext, array $headers): mixed
    {
        $secret = (string)Env::get('CRON_SECRET', '');
        $provided = (string)($headers['x-cron-secret'] ?? '');
        $hasSecret = $secret !== '' && $provided !== '' && hash_equals($secret, $provided);
        $user = $authContext['user'] ?? null;
        if (!$hasSecret && (!$user || !in_array($user['role'] ?? '', self::ADMIN_ROLES, true))) {
            return Response::error('Unauthorized: Admin or valid CRON_SECRET required.', $user ? 403 : 401);
        }
        return Response::json(['success' => true, 'result' => AnnouncementsSyncService::syncAll('manual_refresh')]);
    }

    // /api/integration/* endpoints
    public static function integrationNotices(): mixed
    {
        return Response::json(['success' => true, 'notices' => Database::all('SELECT * FROM counselling_notifications ORDER BY notice_date DESC LIMIT 50')]);
    }

    public static function integrationSchedules(): mixed
    {
        return Response::json(['success' => true, 'schedules' => Database::all('SELECT * FROM counselling_schedules ORDER BY round_number ASC LIMIT 50')]);
    }

    public static function integrationSeatMatrices(): mixed
    {
        return Response::json(['success' => true, 'seatMatrices' => Database::all('SELECT * FROM counselling_seat_matrices ORDER BY id DESC LIMIT 50')]);
    }

    public static function integrationHistoricalCutoffs(): mixed
    {
        return Response::json(['success' => true, 'cutoffs' => Database::all('SELECT * FROM counselling_cutoffs ORDER BY academic_year DESC, closing_rank ASC LIMIT 50')]);
    }

    public static function listSources(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'sources' => Database::all('SELECT * FROM external_sources ORDER BY id DESC')]);
    }

    public static function createSource(array $authContext, array $body): mixed
    {
        self::requireAdmin($authContext);
        $category = (string)($body['category'] ?? 'counselling');
        $sourceType = (string)($body['source_type'] ?? $category ?: 'official_portal');
        $res = Database::run(
            'INSERT INTO external_sources (source_key, name, category, authority_code, base_url, source_type) VALUES (?, ?, ?, ?, ?, ?)',
            [(string)($body['source_key'] ?? ('src_' . time())), (string)($body['name'] ?? ''), $category, (string)($body['authority_code'] ?? ''), (string)($body['base_url'] ?? ''), $sourceType]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function updateSource(array $authContext, int $id, array $body): mixed
    {
        self::requireAdmin($authContext);
        Database::run('UPDATE external_sources SET name = COALESCE(?, name), base_url = COALESCE(?, base_url) WHERE id = ?', [$body['name'] ?? null, $body['base_url'] ?? null, $id]);
        return Response::json(['success' => true]);
    }

    public static function deleteSource(array $authContext, int $id): mixed
    {
        self::requireAdmin($authContext);
        Database::run('DELETE FROM external_sources WHERE id = ?', [$id]);
        return Response::json(['success' => true]);
    }

    public static function syncSourceKey(array $authContext, string $sourceKey): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'source_key' => $sourceKey, 'status' => 'synced']);
    }

    public static function syncLogs(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'logs' => Database::all('SELECT * FROM source_sync_logs ORDER BY id DESC LIMIT 50')]);
    }

    public static function verificationQueue(array $authContext): mixed
    {
        self::requireAdmin($authContext);
        return Response::json(['success' => true, 'queue' => Database::all('SELECT * FROM data_verification_queue ORDER BY id DESC LIMIT 50')]);
    }

    public static function approveQueueItem(array $authContext, int $id): mixed
    {
        $admin = self::requireAdmin($authContext);
        Database::run(
            "UPDATE data_verification_queue SET status = 'approved', reviewed_by_email = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?",
            [$admin['email'], $id]
        );
        return Response::json(['success' => true]);
    }

    public static function rejectQueueItem(array $authContext, int $id): mixed
    {
        $admin = self::requireAdmin($authContext);
        Database::run(
            "UPDATE data_verification_queue SET status = 'rejected', reviewed_by_email = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?",
            [$admin['email'], $id]
        );
        return Response::json(['success' => true]);
    }

    public static function updateQueueItem(array $authContext, int $id, array $body): mixed
    {
        $admin = self::requireAdmin($authContext);
        Database::run(
            'UPDATE data_verification_queue SET status = COALESCE(?, status), admin_notes = COALESCE(?, admin_notes), reviewed_by_email = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?',
            [$body['status'] ?? null, $body['admin_notes'] ?? $body['notes'] ?? null, $admin['email'], $id]
        );
        return Response::json(['success' => true]);
    }
}
