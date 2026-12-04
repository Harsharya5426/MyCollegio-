const express = require('express');
const router = express.Router();
const { all } = require('../db/sqlite');

// GET /api/cms/public
router.get('/public', async (req, res) => {
    const { type } = req.query;
    let query = `SELECT id, slug, content_type, title, body, version, updated_at FROM cms_items WHERE status = 'published'`;
    const params = [];
    if (type && type !== 'all') {
        query += ' AND content_type = ?';
        params.push(type);
    }
    query += ' ORDER BY id DESC';
    const items = await all(query, params);
    res.json({ success: true, items });
});

module.exports = router;
