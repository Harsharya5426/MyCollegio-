const express = require('express');
const router = express.Router();
const { all, run } = require('../db/sqlite');
const { getPreferences } = require('../services/notification_service');

// GET /api/notifications
router.get('/', async (req, res) => {
    try {
        const email = req.user?.email || req.query.email;
        if (!email) return res.status(400).json({ success: false, error: 'Email is required.' });
        const notifications = await all('SELECT * FROM notifications WHERE user_email = ? ORDER BY id DESC LIMIT 30', [email]);
        const unreadCount = notifications.filter((n) => !n.is_read).length;
        res.json({ success: true, notifications, unreadCount });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// POST /api/notifications/:id/read
router.post('/:id/read', async (req, res) => {
    try {
        await run('UPDATE notifications SET is_read = 1 WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// GET /api/notifications/preferences
router.get('/preferences', async (req, res) => {
    try {
        const email = req.user?.email || req.query.email;
        if (!email) return res.status(400).json({ success: false, error: 'Email is required.' });
        const preferences = await getPreferences(email);
        res.json({ success: true, preferences });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// PUT /api/notifications/preferences
router.put('/preferences', async (req, res) => {
    try {
        const email = req.user?.email || req.body.email;
        if (!email) return res.status(400).json({ success: false, error: 'Email is required.' });
        await getPreferences(email);
        const {
            in_app_enabled, email_enabled, sms_enabled, whatsapp_enabled,
            counselling_alerts, hackathon_alerts, promotional_alerts
        } = req.body;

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
            [in_app_enabled, email_enabled, sms_enabled, whatsapp_enabled, counselling_alerts, hackathon_alerts, promotional_alerts, email]
        );
        const preferences = await getPreferences(email);
        res.json({ success: true, preferences });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
