const express = require('express');
const router = express.Router();
const { all } = require('../db/sqlite');

// GET /api/search?q=...&type=all|colleges|seniors|hackathons|cms (PRD §25 #43 Global Search)
router.get('/', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim();
        const type = req.query.type || 'all';
        if (!q) {
            return res.json({ success: true, results: { colleges: [], seniors: [], hackathons: [], content: [] } });
        }
        const like = `%${q}%`;

        const [colleges, seniors, hackathons, content] = await Promise.all([
            type === 'all' || type === 'colleges'
                ? all(`SELECT id, name, short_name, city, state, college_type, nirf_rank FROM colleges WHERE name LIKE ? OR short_name LIKE ? OR city LIKE ? OR state LIKE ? LIMIT 8`, [like, like, like, like])
                : Promise.resolve([]),
            type === 'all' || type === 'seniors'
                ? all(`SELECT id, name, college_name, branch, year_of_study, expertise, session_price, rating FROM seniors WHERE status = 'active' AND (name LIKE ? OR college_name LIKE ? OR branch LIKE ? OR expertise LIKE ?) LIMIT 8`, [like, like, like, like])
                : Promise.resolve([]),
            type === 'all' || type === 'hackathons'
                ? all(`SELECT id, title, organizer, category, domain, mode, registration_deadline, prize_money FROM hackathons WHERE verification_status = 'verified' AND (title LIKE ? OR organizer LIKE ? OR domain LIKE ? OR description LIKE ?) LIMIT 8`, [like, like, like, like])
                : Promise.resolve([]),
            type === 'all' || type === 'cms'
                ? all(`SELECT id, slug, content_type, title, body FROM cms_items WHERE status = 'published' AND (title LIKE ? OR body LIKE ?) LIMIT 5`, [like, like])
                : Promise.resolve([])
        ]);

        res.json({
            success: true,
            query: q,
            results: { colleges, seniors, hackathons, content }
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
