const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db/sqlite');
const config = require('../config/env');
const { requireAuth, requireRole } = require('../middleware/auth');
const { reportingChecklistsData } = require('../../data_service');
const { prioritizeItemsForDreamCollege } = require('../services/recommendation_service');

// Choice Filling Requests
router.post('/counselling/choice-filling', async (req, res) => {
    const {
        student_name, student_email, student_phone, exam, rank,
        category, home_state, preferred_branches, preferred_colleges,
        preferred_cities, college_type_pref, fee_budget,
        placement_expectation, career_goals, notes
    } = req.body;

    if (!student_name || !student_email || !student_phone || !rank || !home_state) {
        return res.status(400).json({ error: 'Please provide all mandatory counselling fields: name, email, phone, rank, and home state.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(student_email)) {
        return res.status(400).json({ error: 'Please provide a valid student email address.' });
    }

    const numericRank = parseInt(rank, 10);
    if (isNaN(numericRank) || numericRank <= 0 || numericRank > 1500000) {
        return res.status(400).json({ error: 'Rank must be a valid positive number between 1 and 1,500,000.' });
    }

    const r = await run(
        `INSERT INTO choice_filling_requests
         (student_name, student_email, student_phone, exam, rank, category, home_state, preferred_branches, preferred_colleges, preferred_cities, college_type_pref, fee_budget, placement_expectation, career_goals, notes, status, assigned_counsellor)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', 'Senior Guidance Team')`,
        [
            student_name, student_email, student_phone, exam || 'JEE Main',
            parseInt(rank, 10), category || 'OPEN', home_state, preferred_branches || 'All Tech Branches',
            preferred_colleges || '', preferred_cities || '', college_type_pref || 'Government & Autonomous',
            fee_budget || 'Standard Govt Fee', placement_expectation || 'High ROI',
            career_goals || 'Software Engineering / Tech', notes || ''
        ]
    );

    await run(
        `INSERT INTO counselling_messages (request_id, sender_role, sender_name, message)
         VALUES (?, 'counsellor', 'MyCollegio Counselling Desk', ?)`,
        [r.lastID, `Welcome ${student_name}! We received your choice-filling request for Rank ${rank} (${category || 'OPEN'}). A dedicated counsellor is reviewing your profile.`]
    );

    res.json({
        success: true,
        message: 'Your personalized choice-filling request has been created!',
        requestId: r.lastID
    });
});

router.get('/counselling/choice-filling', async (req, res) => {
    const { email } = req.query;
    const rows = email && email !== 'all'
        ? await all('SELECT * FROM choice_filling_requests WHERE student_email = ? ORDER BY id DESC', [email])
        : await all('SELECT * FROM choice_filling_requests ORDER BY id DESC');
    res.json({ success: true, requests: rows });
});

router.get('/counselling/choice-filling/:id', async (req, res) => {
    const request = await get('SELECT * FROM choice_filling_requests WHERE id = ?', [req.params.id]);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    const messages = await all('SELECT * FROM counselling_messages WHERE request_id = ? ORDER BY id ASC', [req.params.id]);
    res.json({ success: true, request, messages });
});

router.post('/counselling/choice-filling/:id/message', async (req, res) => {
    const { sender_role, sender_name, message } = req.body;
    if (!message || !message.trim()) return res.status(400).json({ error: 'Message cannot be empty.' });
    const r = await run(
        'INSERT INTO counselling_messages (request_id, sender_role, sender_name, message) VALUES (?, ?, ?, ?)',
        [req.params.id, sender_role || 'student', sender_name || 'Student', message.trim()]
    );
    await run('UPDATE choice_filling_requests SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [req.params.id]);
    res.json({ success: true, messageId: r.lastID });
});

router.post('/counselling/choice-filling/:id/status', async (req, res) => {
    const { status, assigned_counsellor, assigned_counsellor_email, final_choice_list, notes } = req.body;
    await run(
        `UPDATE choice_filling_requests SET
            status = COALESCE(?, status),
            assigned_counsellor = COALESCE(?, assigned_counsellor),
            assigned_counsellor_email = COALESCE(?, assigned_counsellor_email),
            final_choice_list = COALESCE(?, final_choice_list),
            notes = COALESCE(?, notes),
            updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [status, assigned_counsellor, assigned_counsellor_email, final_choice_list, notes, req.params.id]
    );
    res.json({ success: true, message: 'Choice filling request updated successfully.' });
});

// POST /api/counselling/feedback (PRD §15 Counsellor Feedback)
router.post('/counselling/feedback', requireAuth, async (req, res) => {
    const { request_id, counsellor_email, rating, feedback_text } = req.body || {};
    const ratingNum = Number(rating);
    if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) {
        return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
    }
    const studentEmail = String(req.user.email || '').trim().toLowerCase();
    const studentName = String(req.user.name || 'Student').trim();
    await run(
        `INSERT INTO counsellor_feedback (request_id, counsellor_email, student_name, student_email, rating, feedback_text)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [request_id || null, counsellor_email || 'counsellor@mycollegio.in', studentName, studentEmail, ratingNum, String(feedback_text || '').trim()]
    );
    res.json({ success: true, message: 'Counsellor feedback submitted privately.' });
});

// Reporting Assistance
router.post('/counselling/reporting-assistance', async (req, res) => {
    const {
        student_name, student_email, student_phone, allotted_college,
        allotted_branch, counselling_round, expected_reporting_date, notes
    } = req.body;

    if (!student_name || !student_email || !student_phone || !allotted_college || !expected_reporting_date) {
        return res.status(400).json({ error: 'Please fill in all mandatory reporting fields.' });
    }

    const matchedSenior = await get(
        'SELECT id, name, phone FROM seniors WHERE (college_name LIKE ? OR university LIKE ?) AND CAST(is_verified AS INTEGER) = 1 LIMIT 1',
        [`%${allotted_college}%`, `%${allotted_college}%`]
    );

    const seniorId = matchedSenior ? matchedSenior.id : null;
    const seniorName = matchedSenior ? `${matchedSenior.name} (Assigned Senior)` : 'Assigned Senior Pending';
    const seniorPhone = matchedSenior ? matchedSenior.phone : '+91 98765 00000';
    const status = matchedSenior ? 'assigned' : 'pending';

    const r = await run(
        `INSERT INTO reporting_assistance_requests
         (student_name, student_email, student_phone, allotted_college, allotted_branch, counselling_round, expected_reporting_date, assigned_senior_id, assigned_senior_name, assigned_senior_phone, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            student_name, student_email, student_phone, allotted_college,
            allotted_branch || 'Engineering Branch', counselling_round || 'Round 1',
            expected_reporting_date, seniorId, seniorName, seniorPhone, status,
            notes || 'Physical document verification guidance on campus'
        ]
    );

    res.json({
        success: true,
        message: 'Physical reporting assistance request confirmed!',
        requestId: r.lastID,
        assignedSenior: seniorName,
        reportingChecklist: reportingChecklistsData.generalChecklist
    });
});

router.get('/counselling/reporting-assistance', async (req, res) => {
    const { email, senior_id } = req.query;
    let query = 'SELECT * FROM reporting_assistance_requests WHERE 1=1';
    const params = [];
    if (email && email !== 'all') {
        query += ' AND student_email = ?';
        params.push(email);
    }
    if (senior_id) {
        query += ' AND assigned_senior_id = ?';
        params.push(senior_id);
    }
    query += ' ORDER BY expected_reporting_date ASC';
    const requests = await all(query, params);
    res.json({ success: true, requests });
});

router.post('/counselling/reporting-assistance/:id/assign', requireAuth, requireRole('admin', 'super_admin'), async (req, res) => {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
        return res.status(400).json({ error: 'Invalid reporting assistance request ID.' });
    }
    const existing = await get('SELECT id FROM reporting_assistance_requests WHERE id = ?', [requestId]);
    if (!existing) {
        return res.status(404).json({ error: 'Reporting assistance request not found.' });
    }
    const { assigned_senior_id, assigned_senior_name, assigned_senior_phone, status, notes } = req.body || {};
    await run(
        `UPDATE reporting_assistance_requests SET
            assigned_senior_id = COALESCE(?, assigned_senior_id),
            assigned_senior_name = COALESCE(?, assigned_senior_name),
            assigned_senior_phone = COALESCE(?, assigned_senior_phone),
            status = COALESCE(?, status),
            notes = COALESCE(?, notes)
         WHERE id = ?`,
        [assigned_senior_id ?? null, assigned_senior_name ?? null, assigned_senior_phone ?? null, status ?? null, notes ?? null, requestId]
    );
    res.json({ success: true, message: 'Reporting assistance assignment updated.' });
});

router.get('/counselling/reporting-checklist/:college', (req, res) => {
    res.json({
        success: true,
        college: req.params.college,
        documents: reportingChecklistsData.generalChecklist,
        procedureSteps: reportingChecklistsData.stepByStepProcess
    });
});

// College Reviews & Subscriptions
router.get('/college-reviews', async (req, res) => {
    const { college, category, premium } = req.query;
    let query = 'SELECT * FROM college_reviews WHERE 1=1';
    const params = [];
    if (college && college !== 'all') {
        query += ' AND college_name LIKE ?';
        params.push(`%${college}%`);
    }
    if (category && category !== 'all') {
        query += ' AND category_tag = ?';
        params.push(category);
    }
    if (premium !== undefined && premium !== 'all') {
        query += ' AND is_premium = ?';
        params.push(premium === '1' || premium === 'true' ? 1 : 0);
    }
    query += ' ORDER BY id ASC';
    const rawReviews = await all(query, params);
    let dreamCollege = String(req.query.dream_college || '').trim();
    if (!dreamCollege && req.user) {
        const u = await get('SELECT target_college FROM users WHERE id = ?', [req.user.id]);
        dreamCollege = u?.target_college || '';
    }
    const reviews = dreamCollege
        ? prioritizeItemsForDreamCollege(rawReviews, dreamCollege, {
            primary: (r) => `${r.college_name || ''} ${r.title || ''}`,
            secondary: (r) => `${r.description || ''} ${r.category_tag || ''}`
        })
        : rawReviews;
    res.json({ success: true, dreamCollege: dreamCollege || null, reviews });
});

router.get('/subscriptions/status', async (req, res) => {
    const { email } = req.query;
    if (!email) return res.status(400).json({ error: 'Email required' });
    const sub = await get("SELECT * FROM subscriptions WHERE student_email = ? AND status = 'active'", [email]);
    if (sub) {
        return res.json({ success: true, isPremium: true, subscription: sub });
    }
    res.json({ success: true, isPremium: false, subscription: { plan_name: 'Explorer Free', student_email: email } });
});

router.post('/subscriptions/unlock', requireAuth, async (req, res) => {
    const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
    if (!isAdmin && (config.nodeEnv === 'production' || config.payment.provider !== 'mock')) {
        return res.status(403).json({
            success: false,
            error: 'Verified payment is required to unlock subscriptions.'
        });
    }
    const studentEmail = String(req.user.email || '').trim().toLowerCase();
    if (!studentEmail) {
        return res.status(400).json({ error: 'Authenticated account email is required.' });
    }
    const { plan_name, amount } = req.body || {};
    await run(
        `INSERT OR REPLACE INTO subscriptions (student_email, plan_name, amount, status, started_at, expires_at)
         VALUES (?, ?, ?, 'active', CURRENT_TIMESTAMP, DATE('now', '+1 year'))`,
        [studentEmail, plan_name || 'Senior Insider', amount || 499]
    );
    res.json({ success: true, message: `Successfully unlocked ${plan_name || 'Senior Insider'} pass!` });
});

module.exports = router;
