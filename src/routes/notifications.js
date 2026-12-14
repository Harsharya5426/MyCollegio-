const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db/sqlite');
const { requireAuth } = require('../middleware/auth');
const { getPreferences } = require('../services/notification_service');

function resolveTargetEmail(req, providedEmail) {
    const userEmail = String(req.user.email || '').trim().toLowerCase();
    const requested = String(providedEmail || '').trim().toLowerCase();
    const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
    if (requested && requested !== userEmail && !isAdmin) {
        return { forbidden: true };
    }
    return { email: isAdmin && requested ? requested : userEmail };
}

// GET /api/notifications
router.get('/', requireAuth, async (req, res) => {
    try {
        const resolved = resolveTargetEmail(req, req.query.email);
        if (resolved.forbidden) {
            return res.status(403).json({ success: false, error: 'Forbidden: Cannot view another user\'s notifications.' });
        }
        const notifications = await all('SELECT * FROM notifications WHERE user_email = ? ORDER BY id DESC LIMIT 30', [resolved.email]);
        const unreadCount = notifications.filter((n) => !n.is_read).length;
        res.json({ success: true, notifications, unreadCount });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// POST /api/notifications/:id/read
router.post('/:id/read', requireAuth, async (req, res) => {
    try {
        const notifId = Number(req.params.id);
        if (!Number.isInteger(notifId) || notifId <= 0) {
            return res.status(400).json({ success: false, error: 'Invalid notification ID.' });
        }
        const existing = await get('SELECT id, user_email FROM notifications WHERE id = ?', [notifId]);
        if (!existing) {
            return res.status(404).json({ success: false, error: 'Notification not found.' });
        }
        const userEmail = String(req.user.email || '').trim().toLowerCase();
        const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
        if (!isAdmin && String(existing.user_email || '').trim().toLowerCase() !== userEmail) {
            return res.status(403).json({ success: false, error: 'Forbidden: Cannot modify another user\'s notification.' });
        }
        await run('UPDATE notifications SET is_read = 1 WHERE id = ?', [notifId]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// GET /api/notifications/preferences
router.get('/preferences', requireAuth, async (req, res) => {
    try {
        const resolved = resolveTargetEmail(req, req.query.email);
        if (resolved.forbidden) {
            return res.status(403).json({ success: false, error: 'Forbidden: Cannot view another user\'s notification preferences.' });
        }
        const preferences = await getPreferences(resolved.email);
        res.json({ success: true, preferences });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// PUT /api/notifications/preferences
router.put('/preferences', requireAuth, async (req, res) => {
    try {
        const body = req.body || {};
        const resolved = resolveTargetEmail(req, body.email);
        if (resolved.forbidden) {
            return res.status(403).json({ success: false, error: 'Forbidden: Cannot update another user\'s notification preferences.' });
        }
        await getPreferences(resolved.email);
        const {
            in_app_enabled, email_enabled, sms_enabled, whatsapp_enabled,
            counselling_alerts, hackathon_alerts, promotional_alerts
        } = body;

        await run(
            `UPDATE notification_preferences SET
                in_app_enabled = COALESCE(?, in_app_enabled),
                email_enabled = COALESCE(?, email_enabled),
                sms_enabled = COALESCE(?, sms_enabled),
                whatsapp_enabled = COALESCE(?, whatsapp_enabled),
                counselling_alerts = COALESCE(?, counselling_alerts),
                hackathon_alerts = COALESCE(?, hackathon_alerts),
                promotional_alerts = COALESCE(?, promotional_alerts),
                updated_at = CURRENT_TIMESTAMP
             WHERE user_email = ?`,
            [
                in_app_enabled ?? null,
                email_enabled ?? null,
                sms_enabled ?? null,
                whatsapp_enabled ?? null,
                counselling_alerts ?? null,
                hackathon_alerts ?? null,
                promotional_alerts ?? null,
                resolved.email
            ]
        );
        const preferences = await getPreferences(resolved.email);
        res.json({ success: true, preferences });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
