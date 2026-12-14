const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db/sqlite');
const { requireAuth } = require('../middleware/auth');
const { rateLimit } = require('../middleware/security');

const submitHackathonRateLimit = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    keyPrefix: 'hackathon_submit'
});

// GET /api/hackathons (Verified & active non-expired events by default)
router.get('/hackathons', async (req, res) => {
    const { category, domain, mode, status, source_type, search, is_free, include_expired, sort } = req.query;
    let query = "SELECT * FROM hackathons WHERE (verification_status IS NULL OR verification_status = 'verified')";
    const params = [];

    const wantsExpired = include_expired === '1' || ['Expired', 'Closed'].includes(status);
    if (!wantsExpired) {
        query += " AND (status IS NULL OR status NOT IN ('Expired', 'Closed')) AND (registration_deadline IS NULL OR datetime(registration_deadline) > datetime('now'))";
    }

    if (category && category !== 'all') {
        query += ' AND category LIKE ?';
        params.push(`%${category}%`);
    }
    if (domain && domain !== 'all') {
        query += ' AND domain LIKE ?';
        params.push(`%${domain}%`);
    }
    if (mode && mode !== 'all') {
        query += ' AND LOWER(mode) = LOWER(?)';
        params.push(mode);
    }
    if (source_type && source_type !== 'all') {
        query += ' AND source_type = ?';
        params.push(source_type);
    }
    if (is_free === '1' || is_free === 'true') {
        query += " AND (LOWER(registration_fee) = 'free' OR registration_fee IS NULL OR registration_fee = '')";
    } else if (is_free === '0' || is_free === 'false') {
        query += " AND LOWER(registration_fee) != 'free' AND registration_fee IS NOT NULL AND registration_fee != ''";
    }
    if (status && status !== 'all') {
        if (status === 'Closing Soon') {
            query += " AND (status = 'Closing Soon' OR (datetime(registration_deadline) >= datetime('now') AND datetime(registration_deadline) <= datetime('now', '+7 days')))";
        } else if (status === 'unstop') {
            query += " AND source_type = 'unstop'";
        } else {
            query += ' AND status = ?';
            params.push(status);
        }
    }
    if (search && search.trim()) {
        query += ' AND (title LIKE ? OR organizer LIKE ? OR description LIKE ? OR skills_categories LIKE ?)';
        params.push(`%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`);
    }

    if (sort === 'newest') {
        query += ' ORDER BY id DESC';
    } else {
        query += ' ORDER BY CASE WHEN registration_deadline IS NULL THEN 1 ELSE 0 END, datetime(registration_deadline) ASC, is_featured DESC';
    }

    const hackathons = await all(query, params);
    res.json({ success: true, count: hackathons.length, hackathons });
});

// POST /api/hackathons/submit (PRD §10: Community submission subject to admin approval)
router.post('/hackathons/submit', submitHackathonRateLimit, async (req, res) => {
    const {
        title, organizer, category, domain, description, eligibility,
        participation_type, mode, location, registration_deadline,
        prize_money, registration_url, submitted_by_email
    } = req.body || {};

    if (!title || !organizer || !registration_deadline || !registration_url) {
        return res.status(400).json({ error: 'Title, Organizer, Registration Deadline, and Registration URL are required.' });
    }
    if (!/^https?:\/\/\S+$/i.test(String(registration_url).trim())) {
        return res.status(400).json({ error: 'Registration URL must be a valid http:// or https:// URL.' });
    }

    const r = await run(
        `INSERT INTO hackathons
         (title, organizer, category, domain, description, eligibility, participation_type, mode, location, registration_deadline, prize_money, registration_url, official_website, status, is_featured, source_type, verification_status, submitted_by_email)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', 0, 'submission', 'pending_review', ?)`,
        [
            String(title).trim().slice(0, 180),
            String(organizer).trim().slice(0, 140),
            category || 'College Hackathons',
            domain || 'Open Innovation',
            description || '',
            eligibility || 'Open to College Students',
            participation_type || 'Team (2-4)',
            mode || 'Online',
            location || 'Pan India',
            registration_deadline,
            prize_money || 'Certificates & Prizes',
            String(registration_url).trim(),
            String(registration_url).trim(),
            req.user?.email || submitted_by_email || 'community'
        ]
    );

    res.json({
        success: true,
        id: r.lastID,
        message: 'Hackathon submitted for admin moderation! It will go live once verified.'
    });
});

router.get('/hackathons/saved', requireAuth, async (req, res) => {
    const userEmail = String(req.user.email || '').trim().toLowerCase();
    const requestedEmail = String(req.query.email || '').trim().toLowerCase();
    const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
    if (requestedEmail && requestedEmail !== userEmail && !isAdmin) {
        return res.status(403).json({ error: 'Forbidden: Cannot view another student\'s saved hackathons.' });
    }
    const targetEmail = isAdmin && requestedEmail ? requestedEmail : userEmail;
    const saved = await all(
        `SELECT h.* FROM hackathons h
         JOIN saved_hackathons s ON h.id = s.hackathon_id
         WHERE s.student_email = ?
         ORDER BY h.registration_deadline ASC`,
        [targetEmail]
    );
    res.json({ success: true, saved });
});

router.post('/hackathons/save', requireAuth, async (req, res) => {
    const { student_email, hackathon_id } = req.body || {};
    const ownerEmail = String(req.user.email || '').trim().toLowerCase();
    const requestedEmail = String(student_email || '').trim().toLowerCase();
    if (!hackathon_id) return res.status(400).json({ error: 'Hackathon ID required.' });
    if (requestedEmail && requestedEmail !== ownerEmail && !['admin', 'super_admin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Forbidden: Cannot save hackathons under another email.' });
    }
    await run('INSERT OR IGNORE INTO saved_hackathons (student_email, hackathon_id) VALUES (?, ?)', [ownerEmail, hackathon_id]);
    res.json({ success: true, message: 'Competition bookmarked!' });
});

router.get('/hackathons/:id', async (req, res) => {
    await run('UPDATE hackathons SET views_count = views_count + 1 WHERE id = ?', [req.params.id]);
    const hackathon = await get('SELECT * FROM hackathons WHERE id = ?', [req.params.id]);
    if (!hackathon) return res.status(404).json({ error: 'Hackathon not found' });
    res.json({ success: true, hackathon });
});

// Legacy opportunities
router.get('/opportunities', async (req, res) => {
    const rows = await all('SELECT *, COALESCE(is_featured, featured, 0) as featured FROM opportunities ORDER BY is_featured DESC, registration_deadline ASC');
    res.json({ opportunities: rows });
});

module.exports = router;
