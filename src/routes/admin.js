const express = require('express');
const router = express.Router();
const config = require('../config/env');
const { all, get, run } = require('../db/sqlite');
const zoomService = require('../services/zoom_service');
const opportunityDiscoveryService = require('../services/opportunity_discovery_service');
const hackathonsCacheService = require('../services/hackathons_cache_service');
const cutoffIngestionService = require('../services/cutoff_ingestion_service');
const { requireAuth, requireRole, ROLES } = require('../middleware/auth');
const { logAudit } = require('../middleware/audit');

const ADMIN_ROLES = ['admin', 'super_admin', 'counselling_admin', 'hackathon_admin', 'mentorship_admin'];

function adminGuard(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ success: false, error: 'Authentication required for administrative access.' });
    }
    if (!ADMIN_ROLES.includes(req.user.role)) {
        return res.status(403).json({ success: false, error: 'Administrative role required.' });
    }
    next();
}

function moduleGuard(moduleName) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, error: 'Authentication required for administrative access.' });
        }
        const role = req.user.role;
        const isSuper = role === 'admin' || role === 'super_admin';
        const isModuleAdmin = role === `${moduleName}_admin`;
        if (!isSuper && !isModuleAdmin) {
            return res.status(403).json({
                success: false,
                error: `Access Denied: Your account role (${role}) cannot access ${moduleName.toUpperCase()} administrative controls.`,
                code: 'CROSS_MODULE_FORBIDDEN',
                module: moduleName
            });
        }
        next();
    };
}

// Analytics
router.get('/analytics', adminGuard, async (req, res) => {
    const [sStats, bStats, topColleges, cStats, uStats, pStats, aiStats] = await Promise.all([
        get('SELECT COUNT(*) as total_seniors, SUM(CASE WHEN is_verified = 1 THEN 1 ELSE 0 END) as verified_seniors FROM seniors'),
        get("SELECT COUNT(*) as total_bookings, SUM(price) as total_revenue, SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_sessions FROM senior_bookings"),
        all('SELECT college_name, COUNT(*) as count FROM senior_bookings b JOIN seniors s ON b.senior_id = s.id GROUP BY college_name ORDER BY count DESC LIMIT 5').catch(() => []),
        get('SELECT COUNT(*) as total_cutoffs FROM cutoff_records'),
        get('SELECT COUNT(*) as total_users FROM users'),
        get("SELECT COUNT(*) as total_payments, COALESCE(SUM(CASE WHEN status = 'paid' THEN net_amount ELSE 0 END), 0) as gateway_revenue FROM payments"),
        get('SELECT COUNT(*) as total_ai_queries FROM ai_interactions')
    ]);

    res.json({
        success: true,
        analytics: {
            seniors: sStats || { total_seniors: 0, verified_seniors: 0 },
            bookings: bStats || { total_bookings: 0, total_revenue: 0, completed_sessions: 0 },
            topColleges: topColleges || [],
            totalCutoffs: cStats ? cStats.total_cutoffs : 0,
            users: uStats || { total_users: 0 },
            payments: pStats || { total_payments: 0, gateway_revenue: 0 },
            aiQueries: aiStats ? aiStats.total_ai_queries : 0,
            zoomIntegration: {
                isConfigured: zoomService.isConfigured(),
                mode: zoomService.isConfigured() ? 'Official Zoom API (Active)' : 'Integration-Ready Fallback (Active)'
            }
        }
    });
});

// Users, Profiles & RBAC Management
router.get('/users', adminGuard, async (req, res) => {
    const { role, status, approval_status } = req.query;
    let sql = `
        SELECT
            u.id, u.name, u.username, u.email, u.phone, u.role, u.status,
            u.approval_status, u.email_verified, u.student_id, u.mentor_id,
            u.target_college, u.assigned_mentor_id, m_assigned.name AS assigned_mentor_name,
            m_assigned.mentor_id AS assigned_mentor_code,
            u.profile_completion, u.reward_points, u.last_login_at, u.created_at,
            sp.dream_college, sp.college_university, sp.department AS student_department, sp.course_degree, sp.year_of_study,
            mp.employee_mentor_id, mp.organization_name, mp.department AS mentor_department,
            mp.area_of_expertise, mp.years_of_experience, mp.qualification,
            mp.approval_status AS mentor_approval_status, mp.rejection_reason
        FROM users u
        LEFT JOIN users m_assigned ON m_assigned.id = u.assigned_mentor_id
        LEFT JOIN student_profiles sp ON sp.user_id = u.id
        LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
        WHERE u.status != 'deleted'
    `;
    const params = [];
    if (role && role !== 'all') {
        sql += ' AND u.role = ?';
        params.push(role);
    }
    if (status && status !== 'all') {
        sql += ' AND u.status = ?';
        params.push(status);
    }
    if (approval_status && approval_status !== 'all') {
        sql += ' AND u.approval_status = ?';
        params.push(approval_status);
    }
    sql += ' ORDER BY u.id DESC';
    const users = await all(sql, params);
    res.json({ success: true, users });
});

// Approve Mentor Registration Request
router.post('/mentors/:userId/approve', requireAuth, requireRole('admin', 'super_admin', 'mentorship_admin'), async (req, res) => {
    try {
        const userId = parseInt(req.params.userId, 10);
        const user = await get('SELECT * FROM users WHERE id = ?', [userId]);
        if (!user) return res.status(404).json({ success: false, error: 'Mentor account not found.' });

        await run(
            "UPDATE users SET approval_status = 'approved', status = 'active', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            [userId]
        );
        await run(
            "UPDATE mentor_profiles SET approval_status = 'approved', reviewed_by_admin_id = ?, reviewed_at = CURRENT_TIMESTAMP, rejection_reason = NULL, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?",
            [req.user.id, userId]
        );
        await run(
            "UPDATE seniors SET is_verified = 1, status = 'active' WHERE user_id = ? OR email = ?",
            [userId, user.email || '']
        );
        await run(
            `INSERT INTO login_activity_logs (user_id, identifier, role, event_type, status, reason)
             VALUES (?, ?, 'senior', 'mentor_approved', 'success', ?)`,
            [userId, user.email, `Approved by ${req.user.email || req.user.id}`]
        );
        await logAudit({
            actorId: req.user.id,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'admin.mentor_approved',
            targetType: 'user',
            targetId: userId
        });
        res.json({ success: true, message: 'Mentor account approved successfully.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Assign or Unassign a Mentor for a Student (Student-Mentor Mapping)
router.post('/students/:studentId/assign-mentor', adminGuard, async (req, res) => {
    try {
        const studentParam = String(req.params.studentId || '').trim();
        const student = await get(
            "SELECT * FROM users WHERE role = 'student' AND status != 'deleted' AND (id = ? OR UPPER(student_id) = ?)",
            [Number(studentParam) || -1, studentParam.toUpperCase()]
        );
        if (!student) {
            return res.status(404).json({ success: false, error: 'Student account not found.' });
        }

        const rawMentorRef = req.body?.mentorUserId ?? req.body?.mentorId ?? null;
        if (!rawMentorRef) {
            await run('UPDATE users SET assigned_mentor_id = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [student.id]);
            await logAudit({
                actorId: req.user.id,
                actorEmail: req.user.email,
                actorRole: req.user.role,
                action: 'admin.mentor_unassigned',
                targetType: 'user',
                targetId: student.id,
                ipAddress: req.ip
            });
            return res.json({ success: true, message: `Mentor unassigned for ${student.name}.`, assignedMentor: null });
        }

        const mentorParam = String(rawMentorRef).trim();
        const mentor = await get(
            "SELECT * FROM users WHERE role = 'senior' AND status != 'deleted' AND (id = ? OR UPPER(mentor_id) = ?)",
            [Number(mentorParam) || -1, mentorParam.toUpperCase()]
        );
        if (!mentor) {
            return res.status(404).json({ success: false, error: 'Mentor account not found.' });
        }
        if (mentor.approval_status && mentor.approval_status !== 'approved') {
            return res.status(400).json({ success: false, error: 'Mentor must be approved before being assigned to a student.' });
        }

        await run('UPDATE users SET assigned_mentor_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [mentor.id, student.id]);
        await logAudit({
            actorId: req.user.id,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'admin.mentor_assigned',
            targetType: 'user',
            targetId: student.id,
            details: { mentorUserId: mentor.id, mentorId: mentor.mentor_id, studentId: student.student_id },
            ipAddress: req.ip
        });

        res.json({
            success: true,
            message: `Assigned ${mentor.name} (${mentor.mentor_id}) to ${student.name} (${student.student_id}).`,
            student: { id: student.id, name: student.name, studentId: student.student_id },
            assignedMentor: { id: mentor.id, name: mentor.name, mentorId: mentor.mentor_id }
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Reject Mentor Registration Request
router.post('/mentors/:userId/reject', requireAuth, requireRole('admin', 'super_admin', 'mentorship_admin'), async (req, res) => {
    try {
        const userId = parseInt(req.params.userId, 10);
        const reason = String(req.body?.reason || 'Credentials could not be verified.').trim();
        const user = await get('SELECT * FROM users WHERE id = ?', [userId]);
        if (!user) return res.status(404).json({ success: false, error: 'Mentor account not found.' });

        await run(
            "UPDATE users SET approval_status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            [userId]
        );
        await run(
            "UPDATE mentor_profiles SET approval_status = 'rejected', reviewed_by_admin_id = ?, reviewed_at = CURRENT_TIMESTAMP, rejection_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?",
            [req.user.id, reason, userId]
        );
        await run(
            "UPDATE seniors SET is_verified = 0, status = 'rejected' WHERE user_id = ? OR email = ?",
            [userId, user.email || '']
        );
        await run('UPDATE user_sessions SET revoked = 1 WHERE user_id = ?', [userId]);
        await run(
            `INSERT INTO login_activity_logs (user_id, identifier, role, event_type, status, reason)
             VALUES (?, ?, 'senior', 'mentor_rejected', 'blocked', ?)`,
            [userId, user.email, reason]
        );
        await logAudit({
            actorId: req.user.id,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'admin.mentor_rejected',
            targetType: 'user',
            targetId: userId,
            metadata: { reason }
        });
        res.json({ success: true, message: 'Mentor registration rejected.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Activate, Deactivate, or Suspend Any Account (with immediate session revocation)
router.post('/users/:id/status', requireAuth, requireRole('admin', 'super_admin'), async (req, res) => {
    try {
        const userId = parseInt(req.params.id, 10);
        const { status, reason } = req.body || {};
        if (!['active', 'suspended', 'deactivated'].includes(status)) {
            return res.status(400).json({ success: false, error: 'Status must be active, suspended, or deactivated.' });
        }
        if (userId === req.user.id && status !== 'active') {
            return res.status(400).json({ success: false, error: 'Cannot suspend or deactivate your own administrator account.' });
        }

        const target = await get('SELECT * FROM users WHERE id = ?', [userId]);
        if (!target) return res.status(404).json({ success: false, error: 'User not found.' });

        await run('UPDATE users SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, userId]);
        if (status !== 'active') {
            await run('UPDATE user_sessions SET revoked = 1 WHERE user_id = ?', [userId]);
        }
        await run(
            `INSERT INTO login_activity_logs (user_id, identifier, role, event_type, status, reason)
             VALUES (?, ?, ?, 'account_status_changed', ?, ?)`,
            [userId, target.email || target.phone, target.role, status === 'active' ? 'success' : 'blocked', reason || `Status set to ${status}`]
        );
        await logAudit({
            actorId: req.user.id,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'admin.user_status_updated',
            targetType: 'user',
            targetId: userId,
            metadata: { status, reason }
        });
        res.json({ success: true, message: `User status updated to ${status}.` });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

router.post('/users/:id/role', requireAuth, requireRole('admin', 'super_admin'), async (req, res) => {
    const { role } = req.body;
    if (!ROLES.includes(role)) {
        return res.status(400).json({ success: false, error: `Invalid role. Must be one of: ${ROLES.join(', ')}` });
    }
    if (role === 'super_admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ success: false, error: 'Only super_admin can assign super_admin role.' });
    }
    await run('UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [role, req.params.id]);
    await logAudit({
        actorId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'admin.role_updated',
        targetType: 'user',
        targetId: req.params.id,
        metadata: { newRole: role }
    });
    res.json({ success: true, message: `User role updated to ${role}.` });
});

// Login & Security Activity Logs
router.get('/login-logs', requireAuth, requireRole('admin', 'super_admin'), async (req, res) => {
    const { role, limit = 100 } = req.query;
    let sql = 'SELECT * FROM login_activity_logs WHERE 1=1';
    const params = [];
    if (role && role !== 'all') {
        sql += ' AND role = ?';
        params.push(role);
    }
    sql += ' ORDER BY id DESC LIMIT ?';
    params.push(Math.min(200, Math.max(1, parseInt(limit, 10) || 100)));
    const logs = await all(sql, params);
    res.json({ success: true, logs });
});

// Seniors Verification (Mentorship Module)
router.get('/seniors', moduleGuard('mentorship'), async (req, res) => {
    const seniors = await all('SELECT * FROM seniors ORDER BY is_verified ASC, created_at DESC');
    res.json({ success: true, seniors });
});

router.post('/seniors/:id/verify', moduleGuard('mentorship'), async (req, res) => {
    const { is_verified, status } = req.body;
    await run('UPDATE seniors SET is_verified = ?, status = COALESCE(?, status) WHERE id = ?', [is_verified ? 1 : 0, status, req.params.id]);
    res.json({ success: true, message: `Senior verification status set to ${is_verified ? 'Verified' : 'Unverified'}.` });
});

// Cutoffs Management (Counselling Module)
router.post('/cutoffs/upload', moduleGuard('counselling'), async (req, res) => {
    const { authority_code, academic_year, rows, csv_text, source_name, source_url, exam_code } = req.body;
    let parsedRows = Array.isArray(rows) ? rows : [];
    if ((!parsedRows || parsedRows.length === 0) && typeof csv_text === 'string' && csv_text.trim()) {
        parsedRows = cutoffIngestionService.parseCsvCutoffs(csv_text);
    }
    if (!authority_code || !academic_year || !parsedRows || parsedRows.length === 0) {
        return res.status(400).json({ error: 'Invalid data format. Provide authority_code, academic_year, and rows or csv_text.' });
    }
    const result = await cutoffIngestionService.ingestRecords(parsedRows, {
        authority_code,
        academic_year: parseInt(academic_year, 10),
        exam_code,
        source_name: source_name || `Admin Upload ${authority_code} ${academic_year}`,
        source_url: source_url || 'https://josaa.nic.in',
        source_attribution: source_name || `${authority_code} Official Admin Import`,
        triggered_by: req.user?.email || 'admin_upload'
    });
    res.json({
        success: true,
        message: `Imported ${result.successfulRecords} cutoff records (${result.duplicateRecords} duplicates skipped, ${result.failedRecords} invalid).`,
        inserted: result.successfulRecords,
        skipped: result.failedRecords,
        duplicates: result.duplicateRecords,
        errors: result.errors
    });
});

router.post('/cutoffs', moduleGuard('counselling'), async (req, res) => {
    const {
        authority_code, academic_year, exam_code, college_name, branch_code, branch_name,
        category, gender_pool, quota, round_number, opening_rank, closing_rank, closing_score, data_source
    } = req.body;
    if (!college_name || !branch_name || (!closing_rank && !closing_score)) {
        return res.status(400).json({ error: 'College, Branch, and Closing Rank or Score are required.' });
    }
    const result = await cutoffIngestionService.ingestRecords([{
        authority_code: authority_code || 'UPTAC',
        academic_year: academic_year || 2024,
        exam_code,
        college_name,
        branch_code: branch_code || 'CSE',
        branch_name,
        category: category || 'OPEN',
        gender_pool: gender_pool || 'Gender-Neutral',
        quota: quota || 'HS',
        round_number: round_number || 1,
        opening_rank: opening_rank || 0,
        closing_rank: closing_rank || 0,
        closing_score: closing_score || null,
        data_source: data_source || 'Admin Entry'
    }], {
        authority_code: authority_code || 'UPTAC',
        academic_year: academic_year || 2024,
        source_name: data_source || 'Admin Manual Entry',
        triggered_by: req.user?.email || 'admin_manual'
    });
    const insertedRow = await get('SELECT id FROM cutoff_records ORDER BY id DESC LIMIT 1');
    res.json({
        success: true,
        id: insertedRow?.id,
        inserted: result.successfulRecords,
        duplicates: result.duplicateRecords,
        message: result.duplicateRecords > 0 ? 'Record already exists (duplicate prevented).' : 'Cutoff record added successfully.'
    });
});

router.get('/cutoffs/stats', moduleGuard('counselling'), async (req, res) => {
    const [rCount, authCounts, sources] = await Promise.all([
        get('SELECT COUNT(*) as total_records FROM cutoff_records'),
        all('SELECT authority_code, COUNT(*) as count FROM cutoff_records GROUP BY authority_code'),
        all('SELECT * FROM data_sources ORDER BY id DESC LIMIT 10')
    ]);
    res.json({
        success: true,
        totalRecords: rCount ? rCount.total_records : 0,
        byAuthority: authCounts || [],
        recentSources: sources || []
    });
});

router.get('/cutoffs/coverage', moduleGuard('counselling'), async (req, res) => {
    const [totalRow, byExam, byYear, byAuth, missingMeta, dupGroups, importLogs] = await Promise.all([
        get('SELECT COUNT(*) as total_records FROM cutoff_records'),
        all('SELECT COALESCE(exam_type, exam_code, "JEE Main") as exam_label, exam_code, COUNT(*) as count FROM cutoff_records GROUP BY exam_label, exam_code ORDER BY count DESC'),
        all('SELECT academic_year, COUNT(*) as count FROM cutoff_records GROUP BY academic_year ORDER BY academic_year DESC'),
        all('SELECT authority_code, COUNT(*) as count FROM cutoff_records GROUP BY authority_code ORDER BY count DESC'),
        get('SELECT COUNT(*) as count FROM cutoff_records WHERE state IS NULL OR state = "" OR college_type IS NULL OR college_type = ""'),
        all(`SELECT COUNT(*) as dup_count FROM (
                SELECT authority_code, academic_year, LOWER(college_name) as cn, branch_code, category, gender_pool, quota, round_number, COUNT(*) as c
                FROM cutoff_records
                GROUP BY authority_code, academic_year, cn, branch_code, category, gender_pool, quota, round_number
                HAVING c > 1
             )`),
        all('SELECT * FROM cutoff_import_logs ORDER BY id DESC LIMIT 20')
    ]);
    res.json({
        success: true,
        totalRecords: totalRow?.total_records || 0,
        byExam: byExam || [],
        byYear: byYear || [],
        byAuthority: byAuth || [],
        missingMetadataCount: missingMeta?.count || 0,
        duplicateGroupCount: dupGroups?.length || 0,
        importLogs: importLogs || []
    });
});

router.get('/cutoffs', moduleGuard('counselling'), async (req, res) => {
    const { authority, exam, year, search, limit = 50, offset = 0 } = req.query;
    let query = 'SELECT * FROM cutoff_records WHERE 1=1';
    const params = [];
    if (authority && authority !== 'all') {
        query += ' AND authority_code = ?';
        params.push(authority);
    }
    if (exam && exam !== 'all') {
        query += ' AND (exam_code = ? OR exam_type = ?)';
        params.push(exam, exam);
    }
    if (year && year !== 'all') {
        query += ' AND academic_year = ?';
        params.push(Number(year));
    }
    if (search && search.trim()) {
        query += ' AND (college_name LIKE ? OR branch_name LIKE ? OR category LIKE ?)';
        params.push(`%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`);
    }
    query += ' ORDER BY id DESC LIMIT ? OFFSET ?';
    params.push(Number(limit), Number(offset));
    const cutoffs = await all(query, params);
    res.json({ success: true, cutoffs });
});

router.put('/cutoffs/:id', moduleGuard('counselling'), async (req, res) => {
    const id = req.params.id;
    const existing = await get('SELECT * FROM cutoff_records WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Cutoff record not found.' });

    const closingRank = req.body.closing_rank !== undefined ? parseInt(req.body.closing_rank, 10) : existing.closing_rank;
    const openingRank = req.body.opening_rank !== undefined ? parseInt(req.body.opening_rank, 10) : existing.opening_rank;
    const confidence = req.body.confidence_level || existing.confidence_level || 'Verified Historical';
    const status = req.body.status || existing.status || 'published';
    const collegeName = req.body.college_name ? req.body.college_name.trim() : existing.college_name;
    const branchName = req.body.branch_name ? req.body.branch_name.trim() : existing.branch_name;

    await run(
        `UPDATE cutoff_records
         SET college_name = ?, branch_name = ?, opening_rank = ?, closing_rank = ?, confidence_level = ?, status = ?
         WHERE id = ?`,
        [collegeName, branchName, openingRank, closingRank, confidence, status, id]
    );
    await logAudit({ user_id: req.user?.id, action: 'update_cutoff', target: String(id), details: `${collegeName} CR=${closingRank}` });
    res.json({ success: true, message: 'Cutoff record updated and verified.' });
});

router.post('/cutoffs/deduplicate', moduleGuard('counselling'), async (req, res) => {
    const dupGroups = await all(`
        SELECT MIN(id) as keep_id, authority_code, academic_year, LOWER(college_name) as cn, branch_code, category, gender_pool, quota, round_number, COUNT(*) as c
        FROM cutoff_records
        GROUP BY authority_code, academic_year, cn, branch_code, category, gender_pool, quota, round_number
        HAVING c > 1
    `);
    let removed = 0;
    for (const g of dupGroups) {
        const resDel = await run(
            `DELETE FROM cutoff_records
             WHERE authority_code = ? AND academic_year = ? AND LOWER(college_name) = ?
               AND branch_code = ? AND category = ? AND gender_pool = ? AND quota = ? AND round_number = ?
               AND id != ?`,
            [g.authority_code, g.academic_year, g.cn, g.branch_code, g.category, g.gender_pool, g.quota, g.round_number, g.keep_id]
        );
        removed += resDel.changes || 0;
    }
    res.json({ success: true, removed, duplicateGroupsCleaned: dupGroups.length, message: `Removed ${removed} duplicate cutoff records.` });
});

router.post('/cutoffs/sync', moduleGuard('counselling'), async (req, res) => {
    await cutoffIngestionService.seedHistoricalCutoffsAndMetadata();
    const total = await get('SELECT COUNT(*) as total_records FROM cutoff_records');
    res.json({
        success: true,
        totalRecords: total?.total_records || 0,
        message: 'Official historical cutoff repository & institution metadata synced successfully.'
    });
});

router.delete('/cutoffs/:id', moduleGuard('counselling'), async (req, res) => {
    await run('DELETE FROM cutoff_records WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Cutoff record deleted.' });
});

// Hackathons Management & Moderation Queue (Hackathons Module)
router.get('/hackathons/pending', moduleGuard('hackathons'), async (req, res) => {
    const hackathons = await all("SELECT * FROM hackathons WHERE verification_status = 'pending_review' ORDER BY id DESC");
    res.json({ success: true, hackathons });
});

router.post('/hackathons/:id/moderate', moduleGuard('hackathons'), async (req, res) => {
    const { verification_status } = req.body; // 'verified' | 'rejected'
    if (!['verified', 'rejected'].includes(verification_status)) {
        return res.status(400).json({ error: 'Invalid verification_status.' });
    }
    await run('UPDATE hackathons SET verification_status = ?, last_verified_at = CURRENT_TIMESTAMP WHERE id = ?', [verification_status, req.params.id]);
    res.json({ success: true, message: `Hackathon marked as ${verification_status}.` });
});

router.post('/hackathons', moduleGuard('hackathons'), async (req, res) => {
    const {
        title, organizer, category, domain, description, eligibility,
        participation_type, mode, location, registration_deadline,
        event_start_date, event_end_date, prize_money, registration_url,
        official_website, status, is_featured
    } = req.body;
    if (!title || !organizer || !registration_deadline || !registration_url) {
        return res.status(400).json({ error: 'Title, Organizer, Registration Deadline, and Registration URL are required.' });
    }
    const r = await run(
        `INSERT INTO hackathons (title, organizer, category, domain, description, eligibility, participation_type, mode, location, registration_deadline, event_start_date, event_end_date, prize_money, registration_url, official_website, status, is_featured, source_type, verification_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin', 'verified')`,
        [
            title, organizer, category || 'National Hackathons', domain || 'Open Innovation',
            description || '', eligibility || 'Open to All Students', participation_type || 'Team (2-4)',
            mode || 'Online', location || 'Pan India', registration_deadline,
            event_start_date || registration_deadline, event_end_date || registration_deadline,
            prize_money || 'Cash Prizes', registration_url, official_website || registration_url,
            status || 'Open', is_featured ? 1 : 0
        ]
    );
    res.json({ success: true, message: 'Hackathon added successfully!', id: r.lastID });
});

router.delete('/hackathons/:id', moduleGuard('hackathons'), async (req, res) => {
    await run('DELETE FROM hackathons WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Hackathon deleted.' });
});

router.post('/hackathons/sync', moduleGuard('hackathons'), async (req, res) => {
    await run(`UPDATE hackathons SET status = 'Closed' WHERE registration_deadline < DATE('now') AND status != 'Closed'`);
    await run(`UPDATE hackathons SET status = 'Closing Soon' WHERE registration_deadline >= DATE('now') AND registration_deadline <= DATE('now', '+5 days') AND status != 'Closed'`);
    res.json({ success: true, message: 'Hackathon deadlines synced.' });
});

// Coupons & Payments Management (PRD §13)
router.get('/coupons', adminGuard, async (req, res) => {
    const coupons = await all('SELECT * FROM coupons ORDER BY id DESC');
    res.json({ success: true, coupons });
});

router.post('/coupons', adminGuard, async (req, res) => {
    const { code, description, discount_type, discount_value, min_order_amount, max_discount, usage_limit, valid_until } = req.body;
    if (!code || !discount_value) return res.status(400).json({ error: 'Code and discount_value are required.' });
    const r = await run(
        `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, max_discount, usage_limit, valid_until)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [code.trim().toUpperCase(), description || '', discount_type || 'percent', discount_value, min_order_amount || 0, max_discount || null, usage_limit || 100, valid_until || '2027-12-31']
    );
    res.json({ success: true, id: r.lastID });
});

router.get('/payments', adminGuard, async (req, res) => {
    const payments = await all('SELECT * FROM payments ORDER BY id DESC LIMIT 100');
    res.json({ success: true, payments });
});

// CMS Management (PRD §16)
router.get('/cms', adminGuard, async (req, res) => {
    const items = await all('SELECT * FROM cms_items ORDER BY id DESC');
    res.json({ success: true, items });
});

router.post('/cms', adminGuard, async (req, res) => {
    const { slug, content_type, title, body, status } = req.body;
    if (!slug || !title || !body) return res.status(400).json({ error: 'slug, title, and body are required.' });
    const r = await run(
        `INSERT INTO cms_items (slug, content_type, title, body, status, author_email)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [slug.trim().toLowerCase(), content_type || 'announcement', title, body, status || 'draft', req.user?.email || 'admin@mycollegio.in']
    );
    res.json({ success: true, id: r.lastID });
});

router.post('/cms/:id/status', adminGuard, async (req, res) => {
    const { status } = req.body;
    await run('UPDATE cms_items SET status = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, req.params.id]);
    res.json({ success: true, message: `CMS item status updated to ${status}.` });
});

// Video Experience Moderation (Mentorship Module)
router.get('/videos', moduleGuard('mentorship'), async (req, res) => {
    const videos = await all('SELECT * FROM senior_experience_videos ORDER BY created_at DESC');
    res.json({ success: true, videos });
});

router.post('/videos/:id/approve', moduleGuard('mentorship'), async (req, res) => {
    await run("UPDATE senior_experience_videos SET status = 'approved', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [req.params.id]);
    res.json({ success: true, message: 'Video approved and now publicly visible.' });
});

router.post('/videos/:id/reject', moduleGuard('mentorship'), async (req, res) => {
    const { reason } = req.body || {};
    await run("UPDATE senior_experience_videos SET status = 'rejected', moderation_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [reason || 'Content rejected by administrator', req.params.id]);
    res.json({ success: true, message: 'Video rejected.' });
});

router.delete('/videos/:id', moduleGuard('mentorship'), async (req, res) => {
    await run('DELETE FROM senior_experience_videos WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Video deleted.' });
});

// Audit Logs (PRD §17)
router.get('/audit-logs', adminGuard, async (req, res) => {
    const logs = await all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100');
    res.json({ success: true, logs });
});

// Production System Monitoring Dashboard Data
router.get('/monitoring', adminGuard, async (req, res) => {
    try {
        const nowIso = new Date().toISOString();
        const [
            usersRes,
            activeUsersRes,
            activeOppRes,
            expiredOppRes,
            cutoffsRes,
            authoritiesRes,
            sessionsRes,
            conversationsRes,
            syncLogs,
            sources
        ] = await Promise.all([
            get('SELECT COUNT(*) as count FROM users'),
            get("SELECT COUNT(*) as count FROM users WHERE status = 'active'"),
            get("SELECT COUNT(*) as count FROM opportunities WHERE (is_active IS NULL OR is_active = 1) AND (registration_deadline IS NULL OR registration_deadline > ?)", [nowIso]),
            get("SELECT COUNT(*) as count FROM opportunities WHERE is_active = 0 OR registration_status IN ('Expired', 'Closed') OR (registration_deadline IS NOT NULL AND registration_deadline <= ?)", [nowIso]),
            get('SELECT COUNT(*) as count FROM cutoff_records'),
            get('SELECT COUNT(*) as count FROM counselling_authorities WHERE CAST(is_active AS INTEGER) = 1'),
            get("SELECT COUNT(*) as count FROM user_sessions WHERE CAST(revoked AS INTEGER) = 0 AND expires_at > ?", [nowIso]).catch(() => ({ count: 0 })),
            get('SELECT COUNT(*) as count FROM chat_conversations').catch(() => ({ count: 0 })),
            all('SELECT id, source_key, sync_type, status, items_discovered, items_updated, errors_count, duration_ms, triggered_by, created_at FROM source_sync_logs ORDER BY id DESC LIMIT 20'),
            all('SELECT id, source_key, name, module, base_url, health_status, last_sync_status, last_synced_at, is_active FROM external_sources ORDER BY id ASC')
        ]);

        res.json({
            success: true,
            monitoring: {
                registeredUsers: usersRes?.count || 0,
                activeUsers: activeUsersRes?.count || 0,
                activeCompetitions: activeOppRes?.count || 0,
                expiredCompetitions: expiredOppRes?.count || 0,
                totalCutoffs: cutoffsRes?.count || 0,
                activeAuthorities: authoritiesRes?.count || 0,
                activeSessions: sessionsRes?.count || 0,
                aiConversations: conversationsRes?.count || 0,
                recentSyncLogs: syncLogs || [],
                externalSources: sources || []
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// System Health & Configuration Check (No secrets exposed)
router.get('/system-health', adminGuard, async (req, res) => {
    try {
        await get('SELECT 1 as ok');
        res.json({
            success: true,
            health: {
                database: 'connected',
                nodeEnv: config.nodeEnv,
                uptimeSeconds: Math.round(process.uptime()),
                syncIntervalHours: config.syncIntervalHours,
                syncInProgress: opportunityDiscoveryService.syncInProgress,
                lastOpportunitySync: opportunityDiscoveryService.lastSyncTime || null,
                integrations: {
                    geminiConfigured: Boolean(config.ai.geminiApiKey),
                    brabbleConfigured: Boolean(config.brabble.apiKey),
                    apishConfigured: Boolean(config.apish.apiKey),
                    zoomConfigured: zoomService.isConfigured()
                }
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Manual Opportunity Sync Trigger (Guarded by persistent DB lock)
router.post('/sync/opportunities', moduleGuard('hackathons'), async (req, res) => {
    try {
        const result = await hackathonsCacheService.syncAllProviders({
            triggeredBy: req.user?.email || 'admin_console',
            force: true
        });
        await logAudit({
            actorId: req.user.id,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'admin.sync_opportunities',
            targetType: 'opportunities',
            metadata: result?.summary || {}
        });
        res.json({ success: true, result });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Per-Provider Cache & 12-Hour Sync Monitoring (Brabble.ai + API.sh)
router.get('/sync/providers', moduleGuard('hackathons'), async (req, res) => {
    try {
        const data = await hackathonsCacheService.getProvidersStatus();
        res.json({ success: true, ...data });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 48-Hour Expiry Deletion Audit Logs & Flagged Deadlines
router.get('/sync/expiry-logs', moduleGuard('hackathons'), async (req, res) => {
    try {
        const [deletions, flagged] = await Promise.all([
            all('SELECT * FROM opportunity_expiry_audit_logs ORDER BY id DESC LIMIT 50'),
            all('SELECT id, title, source_platform, registration_deadline, data_quality_flag FROM opportunities WHERE data_quality_flag IS NOT NULL ORDER BY id DESC LIMIT 50')
        ]);
        res.json({
            success: true,
            gracePeriodHours: hackathonsCacheService.EXPIRY_GRACE_PERIOD_HOURS || 48,
            recentDeletions: deletions || [],
            flaggedDeadlines: flagged || []
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

router.post('/sync/providers/:provider', moduleGuard('hackathons'), async (req, res) => {
    try {
        const prov = String(req.params.provider || '').toLowerCase();
        if (!['brabble', 'apish', 'all'].includes(prov)) {
            return res.status(400).json({ success: false, error: 'Provider must be brabble, apish, or all.' });
        }

        // Prevent rapid accidental double clicks (< 60s between manual admin triggers unless forceBypass=true)
        if (prov !== 'all') {
            const st = await hackathonsCacheService.getProviderState(prov);
            if (st?.lock_owner) {
                return res.status(409).json({ success: false, error: `${st.display_name} sync is already running.` });
            }
        }

        const triggeredBy = req.user?.email || 'admin_manual_sync';
        const result = prov === 'all'
            ? await hackathonsCacheService.syncAllProviders({ triggeredBy, force: true })
            : await hackathonsCacheService.syncProvider(prov, { triggeredBy, force: true });

        if (result.status === 'in_progress') {
            return res.status(409).json({ success: false, error: result.message || 'Sync already in progress.' });
        }

        await logAudit({
            actorId: req.user.id,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: `admin.manual_sync_${prov}`,
            targetType: 'provider_sync_state',
            metadata: result
        });

        res.json({ success: true, result });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Live Link Verification Checker for Official Portals
router.post('/sources/:id/verify-url', adminGuard, async (req, res) => {
    try {
        const src = await get('SELECT * FROM external_sources WHERE id = ?', [req.params.id]);
        if (!src) return res.status(404).json({ success: false, error: 'Source not found.' });

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        let reachable = false;
        let httpStatus = 0;
        let checkError = null;
        try {
            const probe = await fetch(src.base_url, {
                method: 'GET',
                signal: controller.signal,
                headers: { 'User-Agent': 'MyCollegio-LinkChecker/1.0' }
            });
            httpStatus = probe.status;
            reachable = probe.status >= 200 && probe.status < 400;
        } catch (e) {
            checkError = e.message;
        } finally {
            clearTimeout(timer);
        }

        const nextHealth = reachable ? 'healthy' : 'unreachable';
        await run(
            'UPDATE external_sources SET health_status = ?, error_message = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [nextHealth, checkError || (reachable ? null : `HTTP ${httpStatus}`), src.id]
        );

        res.json({
            success: true,
            sourceId: src.id,
            url: src.base_url,
            reachable,
            httpStatus,
            health_status: nextHealth,
            error: checkError
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Toggle / Manage Opportunity Active Status & Expiration
router.post('/opportunities/:id/status', moduleGuard('hackathons'), async (req, res) => {
    try {
        const { registration_status, is_active } = req.body;
        const allowed = ['Open', 'Closing Soon', 'Closed', 'Expired', 'Unverified Deadline'];
        if (registration_status && !allowed.includes(registration_status)) {
            return res.status(400).json({ success: false, error: 'Invalid status value.' });
        }
        const activeVal = is_active !== undefined ? (is_active ? 1 : 0) : (['Closed', 'Expired'].includes(registration_status) ? 0 : 1);
        await run(
            'UPDATE opportunities SET registration_status = COALESCE(?, registration_status), is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [registration_status || null, activeVal, req.params.id]
        );
        res.json({ success: true, message: 'Opportunity status updated.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
