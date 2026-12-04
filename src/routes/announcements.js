const express = require('express');
const router = express.Router();
const announcementsService = require('../services/announcements_service');
const { requireAuth, requireRole } = require('../middleware/auth');
const { rateLimit } = require('../middleware/security');

const adminRefreshRateLimit = rateLimit({ windowMs: 5 * 60_000, max: 5, keyPrefix: 'ann_refresh' });

// GET /api/announcements — Public feed for Counselling Sidebar & Directories
router.get('/', async (req, res) => {
    try {
        const { category, search, authority, include_expired, limit } = req.query;
        const data = await announcementsService.listAnnouncements({
            category,
            search,
            authority,
            includeExpired: include_expired === '1' || include_expired === 'true',
            limit
        });
        res.json({ success: true, count: data.announcements.length, ...data });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Failed to load official announcements.' });
    }
});

// POST /api/announcements/refresh — Rate-limited Authorized Admin Manual Refresh
router.post(
    '/refresh',
    requireAuth,
    requireRole('admin', 'super_admin', 'counselling_admin'),
    adminRefreshRateLimit,
    async (req, res) => {
        try {
            const result = await announcementsService.syncAllOfficialAnnouncements(`manual_admin:${req.user.email || req.user.id}`);
            res.json(result);
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    }
);

module.exports = router;
