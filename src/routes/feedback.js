const express = require('express');
const crypto = require('crypto');
const { run, get, all } = require('../db/sqlite');
const { requireAuth, requireRole } = require('../middleware/auth');
const { rateLimit } = require('../middleware/security');

const router = express.Router();

const ALLOWED_SUBMIT_ROLES = new Set(['student', 'senior']);
const ALLOWED_CATEGORIES = new Set([
    'general',
    'bug_report',
    'feature_request',
    'ux',
    'performance',
    'content',
    'other'
]);
const ALLOWED_STATUSES = new Set(['new', 'in_review', 'resolved', 'closed']);

const submitFeedbackRateLimit = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    keyPrefix: 'feedback_submit'
});

function buildFingerprint(userId, subject, description) {
    return crypto
        .createHash('sha256')
        .update(`${userId}|${subject.toLowerCase()}|${description.toLowerCase()}`)
        .digest('hex');
}

// POST /api/feedback — Authenticated Student or Mentor feedback submission
router.post('/', requireAuth, submitFeedbackRateLimit, async (req, res) => {
    try {
        // Role and user identity are derived strictly from the verified session user
        const userId = req.user.id;
        const userRole = String(req.user.role || '').trim().toLowerCase();

        if (!ALLOWED_SUBMIT_ROLES.has(userRole)) {
            return res.status(403).json({
                success: false,
                error: 'Only student and mentor accounts can submit platform feedback.'
            });
        }

        const body = req.body || {};
        const category = String(body.category || '').trim().toLowerCase();
        const ratingNum = Number(body.rating);
        const subject = String(body.subject || '').trim();
        const description = String(body.description || '').trim();
        const suggestions = String(body.suggestions || '').trim();
        const pageOrFeature = String(body.pageOrFeature || body.page_or_feature || '').trim();

        if (!ALLOWED_CATEGORIES.has(category)) {
            return res.status(400).json({
                success: false,
                error: 'Please select a valid feedback category.'
            });
        }

        if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
            return res.status(400).json({
                success: false,
                error: 'Rating must be a whole number between 1 and 5.'
            });
        }

        if (subject.length < 3 || subject.length > 120) {
            return res.status(400).json({
                success: false,
                error: 'Subject must be between 3 and 120 characters.'
            });
        }

        if (description.length < 10 || description.length > 2000) {
            return res.status(400).json({
                success: false,
                error: 'Description must be between 10 and 2000 characters.'
            });
        }

        if (suggestions.length > 1000) {
            return res.status(400).json({
                success: false,
                error: 'Suggestions must be 1000 characters or fewer.'
            });
        }

        if (pageOrFeature.length > 120) {
            return res.status(400).json({
                success: false,
                error: 'Page or feature name must be 120 characters or fewer.'
            });
        }

        const fingerprint = buildFingerprint(userId, subject, description);
        const recentMatch = await get(
            `SELECT id, created_at FROM platform_feedback
             WHERE user_id = ? AND submission_fingerprint = ?
             ORDER BY id DESC LIMIT 1`,
            [userId, fingerprint]
        );

        if (recentMatch && recentMatch.created_at) {
            const rawTs = recentMatch.created_at instanceof Date
                ? recentMatch.created_at.toISOString()
                : String(recentMatch.created_at);
            const normalizedTs = rawTs.includes('T') ? rawTs : `${rawTs.replace(' ', 'T')}Z`;
            const ageMs = Date.now() - new Date(normalizedTs).getTime();
            if (!Number.isNaN(ageMs) && ageMs < 5 * 60 * 1000) {
                return res.status(409).json({
                    success: false,
                    error: 'Duplicate feedback submission detected. Please wait a few minutes before submitting the same feedback again.'
                });
            }
        }

        const insertResult = await run(
            `INSERT INTO platform_feedback (
                user_id, user_role, category, rating, subject, description,
                suggestions, page_or_feature, submission_fingerprint, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')`,
            [
                userId,
                userRole,
                category,
                ratingNum,
                subject,
                description,
                suggestions,
                pageOrFeature,
                fingerprint
            ]
        );

        const created = await get(
            `SELECT id, user_id, user_role, category, rating, subject, description,
                    suggestions, page_or_feature, status, admin_response, reviewed_at, created_at, updated_at
             FROM platform_feedback WHERE id = ?`,
            [insertResult.lastID]
        );

        return res.status(201).json({
            success: true,
            message: 'Thank you for your feedback. Our team will review it shortly.',
            feedback: created
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to submit feedback.' });
    }
});

// GET /api/feedback/mine — Authenticated user's own feedback history
router.get('/mine', requireAuth, async (req, res) => {
    try {
        const rows = await all(
            `SELECT id, user_id, user_role, category, rating, subject, description,
                    suggestions, page_or_feature, status, admin_response, reviewed_at, created_at, updated_at
             FROM platform_feedback
             WHERE user_id = ?
             ORDER BY created_at DESC, id DESC`,
            [req.user.id]
        );

        return res.json({ success: true, feedback: rows });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to load your feedback history.' });
    }
});

// GET /api/feedback/admin — Admin-only feedback management list with filters
router.get('/admin', requireAuth, requireRole('admin', 'super_admin'), async (req, res) => {
    try {
        const conditions = [];
        const params = [];

        const role = String(req.query.role || '').trim().toLowerCase();
        if (role && ALLOWED_SUBMIT_ROLES.has(role)) {
            conditions.push('f.user_role = ?');
            params.push(role);
        }

        const category = String(req.query.category || '').trim().toLowerCase();
        if (category && ALLOWED_CATEGORIES.has(category)) {
            conditions.push('f.category = ?');
            params.push(category);
        }

        if (req.query.rating !== undefined && String(req.query.rating).trim() !== '') {
            const ratingNum = Number(req.query.rating);
            if (Number.isInteger(ratingNum) && ratingNum >= 1 && ratingNum <= 5) {
                conditions.push('f.rating = ?');
                params.push(ratingNum);
            }
        }

        const status = String(req.query.status || '').trim().toLowerCase();
        if (status && ALLOWED_STATUSES.has(status)) {
            conditions.push('f.status = ?');
            params.push(status);
        }

        const fromDate = String(req.query.fromDate || '').trim();
        if (fromDate && /^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
            conditions.push('f.created_at >= ?');
            params.push(`${fromDate} 00:00:00`);
        }

        const toDate = String(req.query.toDate || '').trim();
        if (toDate && /^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
            conditions.push('f.created_at <= ?');
            params.push(`${toDate} 23:59:59`);
        }

        const search = String(req.query.search || '').trim();
        if (search) {
            const pattern = `%${search.toLowerCase()}%`;
            conditions.push(
                `(LOWER(f.subject) LIKE ? OR LOWER(f.description) LIKE ? OR LOWER(COALESCE(f.suggestions, '')) LIKE ? OR LOWER(COALESCE(f.page_or_feature, '')) LIKE ? OR LOWER(COALESCE(u.name, '')) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ?)`
            );
            params.push(pattern, pattern, pattern, pattern, pattern, pattern);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

        const rows = await all(
            `SELECT f.id, f.user_id, f.user_role, f.category, f.rating, f.subject, f.description,
                    f.suggestions, f.page_or_feature, f.status, f.admin_response,
                    f.reviewed_by, f.reviewed_at, f.created_at, f.updated_at,
                    u.name AS user_name, u.email AS user_email,
                    r.name AS reviewer_name
             FROM platform_feedback f
             LEFT JOIN users u ON u.id = f.user_id
             LEFT JOIN users r ON r.id = f.reviewed_by
             ${whereClause}
             ORDER BY f.created_at DESC, f.id DESC`,
            params
        );

        return res.json({ success: true, feedback: rows });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to load platform feedback.' });
    }
});

// PATCH /api/feedback/admin/:id — Admin-only status & response update
router.patch('/admin/:id', requireAuth, requireRole('admin', 'super_admin'), async (req, res) => {
    try {
        const feedbackId = Number(req.params.id);
        if (!Number.isInteger(feedbackId) || feedbackId <= 0) {
            return res.status(400).json({ success: false, error: 'Invalid feedback ID.' });
        }

        const existing = await get('SELECT id, status, admin_response FROM platform_feedback WHERE id = ?', [feedbackId]);
        if (!existing) {
            return res.status(404).json({ success: false, error: 'Feedback entry not found.' });
        }

        const body = req.body || {};
        const hasStatus = body.status !== undefined;
        const hasResponse = body.adminResponse !== undefined || body.admin_response !== undefined;

        if (!hasStatus && !hasResponse) {
            return res.status(400).json({
                success: false,
                error: 'Provide a status or adminResponse to update.'
            });
        }

        let nextStatus = existing.status;
        if (hasStatus) {
            const candidateStatus = String(body.status || '').trim().toLowerCase();
            if (!ALLOWED_STATUSES.has(candidateStatus)) {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid status. Allowed values: new, in_review, resolved, closed.'
                });
            }
            nextStatus = candidateStatus;
        }

        let nextResponse = existing.admin_response || '';
        if (hasResponse) {
            const rawResponse = body.adminResponse !== undefined ? body.adminResponse : body.admin_response;
            const candidateResponse = String(rawResponse || '').trim();
            if (candidateResponse.length > 2000) {
                return res.status(400).json({
                    success: false,
                    error: 'Admin response must be 2000 characters or fewer.'
                });
            }
            nextResponse = candidateResponse;
        }

        await run(
            `UPDATE platform_feedback
             SET status = ?, admin_response = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [nextStatus, nextResponse, req.user.id, feedbackId]
        );

        const updated = await get(
            `SELECT f.id, f.user_id, f.user_role, f.category, f.rating, f.subject, f.description,
                    f.suggestions, f.page_or_feature, f.status, f.admin_response,
                    f.reviewed_by, f.reviewed_at, f.created_at, f.updated_at,
                    u.name AS user_name, u.email AS user_email,
                    r.name AS reviewer_name
             FROM platform_feedback f
             LEFT JOIN users u ON u.id = f.user_id
             LEFT JOIN users r ON r.id = f.reviewed_by
             WHERE f.id = ?`,
            [feedbackId]
        );

        return res.json({ success: true, feedback: updated });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to update feedback entry.' });
    }
});

module.exports = router;
