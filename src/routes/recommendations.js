const express = require('express');
const router = express.Router();
const { get } = require('../db/sqlite');
const { getDreamCollegeRecommendations } = require('../services/recommendation_service');

// GET /api/recommendations/dream-college
router.get('/dream-college', async (req, res) => {
    try {
        let dreamCollege = String(req.query.college || req.query.dream_college || '').trim();
        if (!dreamCollege && req.user) {
            const dbUser = await get('SELECT target_college FROM users WHERE id = ?', [req.user.id]);
            dreamCollege = dbUser?.target_college || '';
            if (!dreamCollege) {
                const sp = await get('SELECT dream_college, college_university FROM student_profiles WHERE user_id = ?', [req.user.id]);
                dreamCollege = sp?.dream_college || sp?.college_university || '';
            }
        }

        const result = await getDreamCollegeRecommendations(dreamCollege, {
            limitVideos: req.query.limit_videos,
            limitReviews: req.query.limit_reviews,
            limitResources: req.query.limit_resources
        });

        res.json({ success: true, ...result });
    } catch (err) {
        console.error('[Recommendations Error]', err);
        res.status(500).json({ success: false, error: 'Failed to generate personalized recommendations.' });
    }
});

module.exports = router;
