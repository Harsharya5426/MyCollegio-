const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db/sqlite');
const { requireAuth } = require('../middleware/auth');
const zoomService = require('../../zoom_service');
const { sendNotification } = require('../services/notification_service');

// GET /api/seniors
router.get('/seniors', async (req, res) => {
    const { college, branch, year, expertise, max_price, verified } = req.query;
    let query = "SELECT * FROM seniors WHERE status = 'active'";
    const params = [];

    if (college && college !== 'all') {
        query += ' AND (college_name LIKE ? OR university LIKE ?)';
        params.push(`%${college}%`, `%${college}%`);
    }
    if (branch && branch !== 'all') {
        query += ' AND branch LIKE ?';
        params.push(`%${branch}%`);
    }
    if (year && year !== 'all') {
        query += ' AND year_of_study LIKE ?';
        params.push(`%${year}%`);
    }
    if (expertise && expertise !== 'all') {
        query += ' AND expertise LIKE ?';
        params.push(`%${expertise}%`);
    }
    if (max_price) {
        query += ' AND session_price <= ?';
        params.push(Number(max_price));
    }
    if (verified === 'true' || verified === '1') {
        query += ' AND CAST(is_verified AS INTEGER) = 1';
    }
    query += ' ORDER BY is_verified DESC, rating DESC, review_count DESC';

    const seniors = await all(query, params);
    res.json({ success: true, seniors });
});

// GET /api/seniors/:id
router.get('/seniors/:id', async (req, res) => {
    const seniorId = req.params.id;
    const senior = await get('SELECT * FROM seniors WHERE id = ?', [seniorId]);
    if (!senior) return res.status(404).json({ error: 'Senior not found' });

    const availableSlots = await all(
        "SELECT * FROM senior_availability WHERE senior_id = ? AND is_booked = 0 AND available_date >= DATE('now') ORDER BY available_date ASC, start_time ASC",
        [seniorId]
    );
    const reviews = await all(
        "SELECT student_name, rating, feedback_text, is_verified_session, created_at FROM session_feedback WHERE senior_id = ? AND moderation_status = 'published' ORDER BY id DESC LIMIT 10",
        [seniorId]
    );

    res.json({ success: true, senior, availableSlots, reviews });
});

// GET /api/seniors/:id/availability
router.get('/seniors/:id/availability', async (req, res) => {
    const seniorId = req.params.id;
    const { date } = req.query;
    let query = 'SELECT * FROM senior_availability WHERE senior_id = ? AND is_booked = 0';
    const params = [seniorId];
    if (date) {
        query += ' AND available_date = ?';
        params.push(date);
    } else {
        query += " AND available_date >= DATE('now')";
    }
    query += ' ORDER BY available_date ASC, start_time ASC';
    const slots = await all(query, params);
    res.json({ success: true, slots });
});

// POST /api/seniors/register
router.post('/seniors/register', async (req, res) => {
    const {
        name, email, phone, college_name, university, branch,
        year_of_study, bio, expertise, achievements, languages, session_duration, session_price
    } = req.body;

    if (!name || !email || !college_name || !branch) {
        return res.status(400).json({ error: 'Please provide all required profile fields.' });
    }

    try {
        const result = await run(
            `INSERT INTO seniors (name, email, phone, college_name, university, branch, year_of_study, bio, expertise, achievements, languages, session_duration, session_price, is_verified, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending_approval')`,
            [
                name, email, phone || '', college_name, university || '', branch,
                year_of_study || '3rd Year', bio || '', expertise || 'Campus Guidance, Placements',
                achievements || '', languages || 'Hindi, English', session_duration || 30, session_price || 99
            ]
        );
        res.json({
            success: true,
            message: 'Senior profile submitted successfully! Your account will be verified by the admin shortly.',
            seniorId: result.lastID
        });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            return res.status(409).json({ error: 'A senior profile with this email already exists.' });
        }
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/seniors/:id
router.put('/seniors/:id', async (req, res) => {
    const seniorId = req.params.id;
    const { bio, expertise, achievements, languages, session_duration, session_price, phone, college_name, branch, year_of_study } = req.body;
    await run(
        `UPDATE seniors SET
            bio = COALESCE(?, bio), expertise = COALESCE(?, expertise), achievements = COALESCE(?, achievements),
            languages = COALESCE(?, languages), session_duration = COALESCE(?, session_duration),
            session_price = COALESCE(?, session_price), phone = COALESCE(?, phone),
            college_name = COALESCE(?, college_name), branch = COALESCE(?, branch), year_of_study = COALESCE(?, year_of_study)
         WHERE id = ?`,
        [bio, expertise, achievements, languages, session_duration, session_price, phone, college_name, branch, year_of_study, seniorId]
    );
    res.json({ success: true, message: 'Profile updated successfully.' });
});

// POST /api/seniors/:id/availability
router.post('/seniors/:id/availability', async (req, res) => {
    const seniorId = req.params.id;
    const { slots } = req.body;
    if (!Array.isArray(slots) || slots.length === 0) {
        return res.status(400).json({ error: 'Please provide at least one availability slot.' });
    }
    for (const s of slots) {
        await run(
            'INSERT INTO senior_availability (senior_id, available_date, start_time, end_time, slot_duration, is_booked) VALUES (?, ?, ?, ?, 30, 0)',
            [seniorId, s.available_date, s.start_time, s.end_time || s.start_time]
        );
    }
    res.json({ success: true, message: `${slots.length} availability slots saved.` });
});

// POST /api/bookings (Double-booking concurrency protection + Zoom + Notification)
router.post('/bookings', async (req, res) => {
    const {
        senior_id, student_name, student_email, student_phone,
        student_rank, student_category, student_state,
        topics_to_discuss, session_date, session_time, duration_minutes
    } = req.body;

    if (!senior_id || !student_name || !student_email || !student_phone || !session_date || !session_time) {
        return res.status(400).json({ error: 'All booking fields are required.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(student_email)) {
        return res.status(400).json({ error: 'Please provide a valid student email address.' });
    }

    const conflict = await get(
        `SELECT id FROM senior_bookings WHERE senior_id = ? AND session_date = ? AND session_time = ? AND status != 'cancelled'`,
        [senior_id, session_date, session_time]
    );
    if (conflict) {
        return res.status(409).json({
            error: 'Slot Unavailable: This senior was just booked for this time slot by another student. Please select an alternate slot.'
        });
    }

    const senior = await get('SELECT name, email, college_name, session_price FROM seniors WHERE id = ?', [senior_id]);
    if (!senior) return res.status(404).json({ error: 'Selected senior not found.' });

    const duration = duration_minutes || 30;
    const price = senior.session_price || 99;
    const bookingCode = `MC-SEN-${1000 + Math.floor(Math.random() * 9000)}`;

    let zoomMeeting;
    try {
        zoomMeeting = await zoomService.createMeeting({
            topic: `MyCollegio Consultation: ${student_name} with ${senior.name} (${senior.college_name})`,
            sessionDate: session_date,
            sessionTime: session_time,
            duration,
            studentName: student_name,
            mentorName: senior.name
        });
    } catch {
        zoomMeeting = {
            meetingId: '8' + Math.floor(100000000 + Math.random() * 900000000),
            joinUrl: 'https://zoom.us/j/8123456789?pwd=MC' + Math.floor(1000 + Math.random() * 9000),
            passcode: 'MC2026',
            isOfficial: false
        };
    }

    const bRes = await run(
        `INSERT INTO senior_bookings
         (booking_code, senior_id, student_name, student_email, student_phone, student_rank, student_category, student_state, topics_to_discuss, session_date, session_time, duration_minutes, price, status, zoom_meeting_id, zoom_join_url, zoom_passcode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`,
        [
            bookingCode, senior_id, student_name, student_email, student_phone,
            student_rank || '', student_category || 'General', student_state || '',
            topics_to_discuss || 'General College Guidance',
            session_date, session_time, duration, price,
            zoomMeeting.meetingId, zoomMeeting.joinUrl, zoomMeeting.passcode
        ]
    );
    const bookingId = bRes.lastID;

    await run('UPDATE senior_availability SET is_booked = 1 WHERE senior_id = ? AND available_date = ? AND start_time = ?', [senior_id, session_date, session_time]);
    await run(
        `INSERT INTO zoom_meetings (booking_id, meeting_id, topic, start_time, duration, join_url, start_url, password, status, is_manual)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)`,
        [bookingId, zoomMeeting.meetingId, `1-on-1 Consultation: ${senior.name} & ${student_name}`, `${session_date} ${session_time}`, duration, zoomMeeting.joinUrl, zoomMeeting.startUrl || zoomMeeting.joinUrl, zoomMeeting.passcode, zoomMeeting.isOfficial ? 0 : 1]
    );

    if (senior.user_id && student_email) {
        await run(
            "UPDATE users SET assigned_mentor_id = ? WHERE LOWER(email) = LOWER(?) AND role = 'student' AND assigned_mentor_id IS NULL",
            [senior.user_id, String(student_email).trim()]
        );
    }

    await sendNotification({
        userEmail: student_email,
        category: 'booking',
        title: `Session Confirmed with ${senior.name}`,
        message: `Your 1-on-1 Zoom call (${bookingCode}) is scheduled for ${session_date} at ${session_time} IST.`,
        actionUrl: '/dashboard.html',
        transactional: true
    });

    res.json({
        success: true,
        booking: {
            id: bookingId,
            bookingCode,
            seniorName: senior.name,
            college: senior.college_name,
            studentName: student_name,
            studentEmail: student_email,
            sessionDate: session_date,
            sessionTime: session_time,
            durationMinutes: duration,
            price,
            zoomMeetingId: zoomMeeting.meetingId,
            zoomJoinUrl: zoomMeeting.joinUrl,
            zoomPasscode: zoomMeeting.passcode,
            isOfficialZoom: zoomMeeting.isOfficial,
            timezone: 'Asia/Kolkata',
            confirmationMessage: `Your 1-on-1 guidance call with ${senior.name} is confirmed for ${session_date} at ${session_time} IST!`
        }
    });
});

router.get('/bookings/student', async (req, res) => {
    const { email } = req.query;
    if (!email) return res.status(400).json({ error: 'Student email is required.' });
    const bookings = await all(
        `SELECT b.*, s.name as senior_name, s.college_name, s.branch as senior_branch, s.avatar_url, s.phone as senior_phone
         FROM senior_bookings b
         JOIN seniors s ON b.senior_id = s.id
         WHERE b.student_email = ?
         ORDER BY b.session_date DESC, b.session_time DESC`,
        [email]
    );
    res.json({ success: true, bookings });
});

router.get('/bookings/senior/:id', requireAuth, async (req, res) => {
    const seniorId = Number(req.params.id);
    if (!Number.isInteger(seniorId) || seniorId <= 0) {
        return res.status(400).json({ error: 'Invalid senior ID.' });
    }
    const senior = await get('SELECT id, email FROM seniors WHERE id = ?', [seniorId]);
    if (!senior) {
        return res.status(404).json({ error: 'Senior profile not found.' });
    }
    const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
    const isOwner = req.user.role === 'senior'
        && String(senior.email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
    if (!isAdmin && !isOwner) {
        return res.status(403).json({ error: 'You are not authorized to view these mentor bookings.' });
    }
    const bookings = await all('SELECT * FROM senior_bookings WHERE senior_id = ? ORDER BY session_date ASC, session_time ASC', [seniorId]);
    res.json({ success: true, bookings });
});

router.post('/bookings/:id/status', requireAuth, async (req, res) => {
    const bookingId = Number(req.params.id);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
        return res.status(400).json({ error: 'Invalid booking ID.' });
    }
    const booking = await get(
        `SELECT b.*, s.email AS senior_email
         FROM senior_bookings b
         LEFT JOIN seniors s ON s.id = b.senior_id
         WHERE b.id = ?`,
        [bookingId]
    );
    if (!booking) {
        return res.status(404).json({ error: 'Booking not found.' });
    }

    const userEmail = String(req.user.email || '').toLowerCase();
    const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
    const isBookingStudent = Boolean(userEmail && String(booking.student_email || '').toLowerCase() === userEmail);
    const isBookingSenior = req.user.role === 'senior'
        && Boolean(userEmail && String(booking.senior_email || '').toLowerCase() === userEmail);

    if (!isAdmin && !isBookingStudent && !isBookingSenior) {
        return res.status(403).json({ error: 'You are not authorized to modify this booking.' });
    }

    const { status, notes, zoom_join_url } = req.body || {};
    if (!status && !zoom_join_url) {
        return res.status(400).json({ error: 'Status or Zoom link update required.' });
    }

    const allowedStatuses = new Set(['pending', 'confirmed', 'completed', 'cancelled']);
    if (status && !allowedStatuses.has(String(status))) {
        return res.status(400).json({ error: 'Invalid booking status.' });
    }

    if (!isAdmin && !isBookingSenior) {
        if ((status && status !== 'cancelled') || zoom_join_url) {
            return res.status(403).json({ error: 'Students may only cancel their own booking.' });
        }
    }

    await run(
        `UPDATE senior_bookings SET status = COALESCE(?, status), notes = COALESCE(?, notes), zoom_join_url = COALESCE(?, zoom_join_url), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [status ?? null, notes ?? null, zoom_join_url ?? null, bookingId]
    );
    if (status === 'cancelled') {
        await run('UPDATE senior_availability SET is_booked = 0 WHERE senior_id = ? AND available_date = ? AND start_time = ?', [booking.senior_id, booking.session_date, booking.session_time]);
    }
    res.json({ success: true, message: `Booking status updated to ${status || 'updated'}.` });
});

// POST /api/bookings/:id/feedback (PRD §9: Eligible only on non-cancelled / completed sessions)
router.post('/bookings/:id/feedback', requireAuth, async (req, res) => {
    const bookingId = Number(req.params.id);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
        return res.status(400).json({ error: 'Invalid booking ID.' });
    }
    const { rating, feedback_text } = req.body || {};
    const ratingNum = Number(rating);
    if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) {
        return res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
    }
    const b = await get('SELECT senior_id, student_email, status FROM senior_bookings WHERE id = ?', [bookingId]);
    if (!b) return res.status(404).json({ error: 'Booking not found.' });

    const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
    const isBookingStudent = String(b.student_email || '').toLowerCase() === String(req.user.email || '').toLowerCase();
    if (!isAdmin && !isBookingStudent) {
        return res.status(403).json({ error: 'You are not authorized to submit feedback for this booking.' });
    }
    if (b.status === 'cancelled') {
        return res.status(400).json({ error: 'Reviews cannot be submitted for cancelled sessions.' });
    }

    const studentName = String(req.user.name || 'Student').trim();
    await run(
        `INSERT INTO session_feedback (booking_id, senior_id, student_name, student_email, rating, feedback_text, is_verified_session)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [bookingId, b.senior_id, studentName, b.student_email, ratingNum, String(feedback_text || '').trim(), b.status === 'completed' ? 1 : 0]
    );

    const stats = await get('SELECT AVG(rating) as avg_rating, COUNT(*) as total_reviews FROM session_feedback WHERE senior_id = ?', [b.senior_id]);
    if (stats) {
        await run('UPDATE seniors SET rating = ROUND(?, 2), review_count = ? WHERE id = ?', [stats.avg_rating, stats.total_reviews, b.senior_id]);
    }
    res.json({ success: true, message: 'Thank you for your feedback!' });
});

router.get('/zoom/config', (req, res) => {
    res.json({
        success: true,
        isConfigured: zoomService.isConfigured(),
        accountIdSet: !!process.env.ZOOM_ACCOUNT_ID,
        clientIdSet: !!process.env.ZOOM_CLIENT_ID
    });
});

// Legacy endpoints
router.get('/live-sessions', async (req, res) => {
    const { college } = req.query;
    const rows = college && college !== 'all'
        ? await all('SELECT * FROM live_sessions WHERE college = ? ORDER BY id ASC', [college])
        : await all('SELECT * FROM live_sessions ORDER BY id ASC');
    res.json({ sessions: rows });
});

router.post('/book-slot', async (req, res) => {
    const { session_id, student_name, student_phone, student_email, student_rank, student_doubt } = req.body;
    if (!session_id || !student_name || !student_phone || !student_email) {
        return res.status(400).json({ error: 'Please provide all required fields.' });
    }
    const r = await run(
        'INSERT INTO slot_bookings (session_id, student_name, student_phone, student_email, student_rank, student_doubt) VALUES (?, ?, ?, ?, ?, ?)',
        [session_id, student_name, student_phone, student_email, student_rank, student_doubt]
    );
    const bookingId = `MC-SLOT-${1000 + r.lastID}`;
    await run('UPDATE live_sessions SET booked_slots = booked_slots + 1 WHERE id = ? AND booked_slots < total_slots', [session_id]);
    const session = await get('SELECT * FROM live_sessions WHERE id = ?', [session_id]);
    res.json({ success: true, bookingId, studentName: student_name, session: session || {} });
});

module.exports = router;
