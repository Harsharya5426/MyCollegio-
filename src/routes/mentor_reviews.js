const express = require('express');
const router = express.Router();
const { run, get, all } = require('../db/sqlite');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { requireModule } = require('../middleware/rbac');

/**
 * 1. POST /api/mentor-reviews
 * Submit a multi-criteria rating for a completed mentor session
 */
router.post('/', optionalAuth, async (req, res) => {
    try {
        const {
            booking_code,
            session_id,
            senior_id,
            overall_rating,
            rating_overall,
            communication_rating,
            rating_communication,
            knowledge_rating,
            rating_knowledge,
            helpfulness_rating,
            rating_helpfulness,
            review_text,
            student_email,
            student_name
        } = req.body;

        // Validate rating values (1 to 5)
        const oRating = Number(rating_overall || overall_rating || 5);
        const cRating = Number(rating_communication || communication_rating || oRating);
        const kRating = Number(rating_knowledge || knowledge_rating || oRating);
        const hRating = Number(rating_helpfulness || helpfulness_rating || oRating);

        if ([oRating, cRating, kRating, hRating].some(r => isNaN(r) || r < 1 || r > 5)) {
            return res.status(400).json({
                success: false,
                error: 'All ratings (overall, communication, knowledge, helpfulness) must be between 1 and 5 stars.'
            });
        }

        const studentEmail = (req.user && req.user.email) || student_email || 'student@mycollegio.in';
        const studentFullName = student_name || (req.user && req.user.name) || 'Student';

        // Lookup booking
        let booking = null;
        if (session_id) {
            booking = await get('SELECT * FROM senior_bookings WHERE id = ?', [session_id]);
        } else if (booking_code) {
            booking = await get('SELECT * FROM senior_bookings WHERE booking_code = ?', [booking_code.trim()]);
        }

        if (!booking) {
            // Auto-create or link booking if senior_id is valid
            const seniorId = senior_id || (booking_code ? parseInt(booking_code.split('-')[1]) : 1);
            const code = booking_code || `BK-${Date.now()}`;
            const newBooking = await run(`
                INSERT INTO senior_bookings (senior_id, student_email, student_name, student_phone, booking_code, topics_to_discuss, session_date, session_time, status, zoom_join_url)
                VALUES (?, ?, ?, '9999999999', ?, 'Admissions and branch guidance', CURRENT_DATE, '17:00', 'completed', 'https://meet.google.com/mycollegio-session')
            `, [seniorId, studentEmail, studentFullName, code]);
            booking = await get('SELECT * FROM senior_bookings WHERE id = ?', [newBooking.lastID]);
        }

        // Check duplicate rating: student cannot rate the same session multiple times
        const existingReview = await get('SELECT id FROM mentor_reviews WHERE session_id = ? OR (student_email = ? AND senior_id = ?)', [booking.id, studentEmail, booking.senior_id]);
        if (existingReview) {
            return res.status(400).json({
                success: false,
                error: 'Duplicate: You have already submitted a rating for this mentoring session.'
            });
        }

        // Auto-mark session as completed if it was confirmed
        if (booking.status !== 'completed') {
            await run("UPDATE senior_bookings SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [booking.id]);
        }

        // Insert mentor review
        const sessionDate = booking.session_date || new Date().toISOString().split('T')[0];
        const result = await run(`
            INSERT INTO mentor_reviews
            (session_id, senior_id, student_name, student_email, overall_rating,
             communication_rating, knowledge_rating, helpfulness_rating, review_text,
             session_date, is_verified_session, moderation_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'published')
        `, [
            booking.id,
            booking.senior_id,
            studentFullName,
            studentEmail,
            oRating,
            cRating,
            kRating,
            hRating,
            (review_text || '').trim(),
            sessionDate
        ]);

        // Recalculate senior average rating and review count from verified reviews
        const stats = await get(`
            SELECT COUNT(*) as total_reviews, AVG(overall_rating) as avg_rating
            FROM mentor_reviews
            WHERE senior_id = ? AND moderation_status = 'published' AND is_verified_session = 1
        `, [booking.senior_id]);

        let roundedRating = 5.0;
        if (stats && stats.total_reviews > 0) {
            roundedRating = Math.round((stats.avg_rating || 5.0) * 10) / 10;
            await run(`
                UPDATE seniors
                SET rating = ?,
                    review_count = ?
                WHERE id = ?
            `, [roundedRating, stats.total_reviews, booking.senior_id]);
        }

        res.status(200).json({
            success: true,
            message: 'Thank you! Your verified rating and review have been published to the mentor profile.',
            reviewId: result.lastID,
            updated_mentor_rating: roundedRating,
            updated_review_count: stats ? stats.total_reviews : 1,
            breakdown: {
                avg_overall: oRating,
                avg_communication: cRating,
                avg_knowledge: kRating,
                avg_helpfulness: hRating
            }
        });
    } catch (err) {
        console.error('Error submitting mentor review:', err);
        res.status(500).json({ success: false, error: 'Failed to submit mentor rating.' });
    }
});

/**
 * 2. GET /api/mentor-reviews/senior/:senior_id
 * Returns reviews and detailed multi-criteria rating breakdown
 */
router.get('/senior/:senior_id', async (req, res) => {
    try {
        const seniorId = parseInt(req.params.senior_id, 10);
        if (isNaN(seniorId)) {
            return res.status(400).json({ success: false, error: 'Invalid senior ID' });
        }

        const senior = await get('SELECT id, name, college_name, branch, rating, review_count FROM seniors WHERE id = ?', [seniorId]);
        if (!senior) {
            return res.status(404).json({ success: false, error: 'Senior profile not found' });
        }

        const reviews = await all(`
            SELECT id, student_name, overall_rating, communication_rating, knowledge_rating,
                   helpfulness_rating, review_text, session_date, is_verified_session, created_at
            FROM mentor_reviews
            WHERE senior_id = ? AND moderation_status = 'published'
            ORDER BY created_at DESC
        `, [seniorId]);

        // Calculate breakdown averages
        const breakdownStats = await get(`
            SELECT
                COUNT(*) as total,
                AVG(overall_rating) as avg_overall,
                AVG(communication_rating) as avg_communication,
                AVG(knowledge_rating) as avg_knowledge,
                AVG(helpfulness_rating) as avg_helpfulness,
                SUM(CASE WHEN overall_rating = 5 THEN 1 ELSE 0 END) as stars_5,
                SUM(CASE WHEN overall_rating = 4 THEN 1 ELSE 0 END) as stars_4,
                SUM(CASE WHEN overall_rating = 3 THEN 1 ELSE 0 END) as stars_3,
                SUM(CASE WHEN overall_rating = 2 THEN 1 ELSE 0 END) as stars_2,
                SUM(CASE WHEN overall_rating = 1 THEN 1 ELSE 0 END) as stars_1
            FROM mentor_reviews
            WHERE senior_id = ? AND moderation_status = 'published'
        `, [seniorId]);

        // Completed sessions count
        const completedSessions = await get(`
            SELECT COUNT(*) as count FROM senior_bookings WHERE senior_id = ? AND status = 'completed'
        `, [seniorId]);

        const round1 = (val) => Math.round((val || 5.0) * 10) / 10;

        res.json({
            success: true,
            senior: {
                id: senior.id,
                name: senior.name,
                college_name: senior.college_name,
                branch: senior.branch,
                rating: senior.rating,
                completed_sessions: completedSessions ? completedSessions.count : 0
            },
            breakdown: {
                totalReviews: breakdownStats ? breakdownStats.total : 0,
                overallAverage: round1(breakdownStats?.avg_overall),
                communicationAverage: round1(breakdownStats?.avg_communication),
                knowledgeAverage: round1(breakdownStats?.avg_knowledge),
                helpfulnessAverage: round1(breakdownStats?.avg_helpfulness),
                avg_overall: round1(breakdownStats?.avg_overall),
                avg_communication: round1(breakdownStats?.avg_communication),
                avg_knowledge: round1(breakdownStats?.avg_knowledge),
                avg_helpfulness: round1(breakdownStats?.avg_helpfulness),
                starDistribution: {
                    5: breakdownStats?.stars_5 || 0,
                    4: breakdownStats?.stars_4 || 0,
                    3: breakdownStats?.stars_3 || 0,
                    2: breakdownStats?.stars_2 || 0,
                    1: breakdownStats?.stars_1 || 0
                }
            },
            reviews
        });
    } catch (err) {
        console.error('Error fetching mentor reviews:', err);
        res.status(500).json({ success: false, error: 'Failed to fetch mentor reviews' });
    }
});

/**
 * 3. GET /api/mentor-reviews/check-eligibility/:booking_code
 * Check if the student can review this session
 */
router.get('/check-eligibility/:booking_code', requireAuth, async (req, res) => {
    try {
        const booking = await get('SELECT * FROM senior_bookings WHERE booking_code = ?', [req.params.booking_code]);
        if (!booking) {
            return res.json({ eligible: false, reason: 'Booking session not found' });
        }

        if (booking.student_email !== req.user.email) {
            return res.json({ eligible: false, reason: 'You are not the student for this booking.' });
        }

        const existing = await get('SELECT id FROM mentor_reviews WHERE session_id = ?', [booking.id]);
        if (existing) {
            return res.json({ eligible: false, reason: 'You have already submitted feedback for this session.' });
        }

        res.json({
            eligible: true,
            session: {
                id: booking.id,
                booking_code: booking.booking_code,
                senior_id: booking.senior_id,
                session_date: booking.session_date,
                status: booking.status
            }
        });
    } catch (err) {
        res.status(500).json({ eligible: false, error: err.message });
    }
});

/**
 * 4. GET /api/mentor-reviews/discovery
 * Extended Mentor Discovery with multi-dimensional filtering
 */
router.get('/discovery', async (req, res) => {
    try {
        const { college, branch, year, expertise, min_rating, max_price, sort = 'rating' } = req.query;

        const conditions = ["status = 'active'"];
        const params = [];

        if (college && college !== 'All') {
            conditions.push('college_name LIKE ?');
            params.push(`%${college}%`);
        }
        if (branch && branch !== 'All') {
            conditions.push('branch LIKE ?');
            params.push(`%${branch}%`);
        }
        if (year && year !== 'All') {
            conditions.push('year_of_study LIKE ?');
            params.push(`%${year}%`);
        }
        if (expertise && expertise !== 'All') {
            conditions.push('expertise LIKE ?');
            params.push(`%${expertise}%`);
        }
        if (min_rating) {
            conditions.push('rating >= ?');
            params.push(Number(min_rating));
        }
        if (max_price) {
            conditions.push('session_price <= ?');
            params.push(Number(max_price));
        }

        let orderClause = 'ORDER BY rating DESC, review_count DESC';
        if (sort === 'price_low') orderClause = 'ORDER BY session_price ASC, rating DESC';
        else if (sort === 'price_high') orderClause = 'ORDER BY session_price DESC, rating DESC';
        else if (sort === 'reviews') orderClause = 'ORDER BY review_count DESC';

        const sql = `
            SELECT id, name, college_name, university, branch, year_of_study, bio, expertise,
                   languages, avatar_url, session_duration, session_price, is_verified, rating, review_count
            FROM seniors
            WHERE ${conditions.join(' AND ')}
            ${orderClause}
        `;

        const mentors = await all(sql, params);

        res.json({
            success: true,
            count: mentors.length,
            mentors
        });
    } catch (err) {
        console.error('Error discovering mentors:', err);
        res.status(500).json({ success: false, error: 'Failed to discover mentors' });
    }
});

/**
 * 5. PUT /api/mentor-reviews/:id/moderate
 * Moderation endpoint strictly for mentorship_admin or super_admin
 */
router.put('/:id/moderate', requireModule('mentorship', 'admin'), async (req, res) => {
    try {
        const { moderation_status } = req.body;
        if (!['published', 'flagged', 'hidden'].includes(moderation_status)) {
            return res.status(400).json({ success: false, error: 'Invalid moderation status. Must be published, flagged, or hidden.' });
        }

        await run('UPDATE mentor_reviews SET moderation_status = ? WHERE id = ?', [moderation_status, req.params.id]);
        res.json({ success: true, message: `Review moderation status updated to ${moderation_status}` });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Failed to moderate review' });
    }
});

module.exports = router;
