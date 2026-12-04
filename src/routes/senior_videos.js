const express = require('express');
const router = express.Router();
const { run, get, all } = require('../db/sqlite');
const { requireAuth, requireRole } = require('../middleware/auth');
const { prioritizeItemsForDreamCollege } = require('../services/recommendation_service');
const {
    VIDEO_CATEGORIES,
    getDefaultThumbnail,
    saveBase64Video,
    saveBase64Thumbnail,
    streamVideoFile,
    serveThumbnailFile
} = require('../services/video_service');

/**
 * 1. GET /api/senior-videos
 * Search & filter videos (students see only approved, seniors/admins can see all)
 */
router.get('/', async (req, res) => {
    try {
        const { search, q, college, category, senior, sort = 'latest', limit = 50, offset = 0 } = req.query;
        const searchQuery = (search || q || '').trim();

        const conditions = [];
        const params = [];

        // Visibility condition: default to approved unless admin or senior requesting own
        const isAdmin = req.user && req.user.role === 'admin';
        if (!isAdmin) {
            conditions.push("status = 'approved'");
        }

        if (searchQuery) {
            conditions.push(`(
                title LIKE ? OR
                college_name LIKE ? OR
                senior_name LIKE ? OR
                description LIKE ? OR
                category LIKE ?
            )`);
            const term = `%${searchQuery}%`;
            params.push(term, term, term, term, term);
        }

        if (college && college !== 'All') {
            conditions.push('college_name LIKE ?');
            params.push(`%${college}%`);
        }

        if (category && category !== 'All') {
            conditions.push('category = ?');
            params.push(category);
        }

        if (senior) {
            conditions.push('(senior_name LIKE ? OR senior_id = ?)');
            params.push(`%${senior}%`, senior);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

        let orderClause = 'ORDER BY created_at DESC';
        if (sort === 'views') {
            orderClause = 'ORDER BY views DESC, created_at DESC';
        } else if (sort === 'title') {
            orderClause = 'ORDER BY title ASC';
        }

        const sql = `
            SELECT id, title, college_name, senior_id, senior_name, senior_email,
                   senior_branch, senior_year, senior_avatar, category, description,
                   video_url, thumbnail_url, duration, views, status, created_at
            FROM senior_experience_videos
            ${whereClause}
            ${orderClause}
            LIMIT ? OFFSET ?
        `;

        const rawVideos = await all(sql, [...params, Number(limit) || 50, Number(offset) || 0]);

        let dreamCollege = String(req.query.dream_college || '').trim();
        if (!dreamCollege && req.user) {
            const u = await get('SELECT target_college FROM users WHERE id = ?', [req.user.id]);
            dreamCollege = u?.target_college || '';
        }

        const videos = dreamCollege && sort === 'latest'
            ? prioritizeItemsForDreamCollege(rawVideos, dreamCollege, {
                primary: (v) => `${v.college_name || ''} ${v.title || ''}`,
                secondary: (v) => `${v.description || ''} ${v.category || ''}`
            })
            : rawVideos;

        const countRow = await get(
            `SELECT COUNT(*) as total FROM senior_experience_videos ${whereClause}`,
            params
        );

        res.json({
            success: true,
            total: countRow ? countRow.total : 0,
            count: videos.length,
            dreamCollege: dreamCollege || null,
            videos
        });
    } catch (err) {
        console.error('Error fetching senior videos:', err);
        res.status(500).json({ success: false, error: 'Failed to fetch experience videos' });
    }
});

/**
 * 2. GET /api/senior-videos/categories
 * List all 11 categories with video counts
 */
router.get('/categories', async (req, res) => {
    try {
        const counts = await all(`
            SELECT category, COUNT(*) as count
            FROM senior_experience_videos
            WHERE status = 'approved'
            GROUP BY category
        `);

        const countMap = {};
        counts.forEach(c => { countMap[c.category] = c.count; });

        const categoriesWithStats = VIDEO_CATEGORIES.map(cat => ({
            name: cat,
            count: countMap[cat] || 0,
            defaultThumbnail: getDefaultThumbnail(cat)
        }));

        res.json({
            success: true,
            categories: categoriesWithStats
        });
    } catch (err) {
        console.error('Error fetching categories:', err);
        res.status(500).json({ success: false, error: 'Failed to fetch categories' });
    }
});

/**
 * 3. GET /api/senior-videos/colleges
 * List all colleges that have uploaded videos
 */
router.get('/colleges', async (req, res) => {
    try {
        const colleges = await all(`
            SELECT college_name, COUNT(*) as video_count
            FROM senior_experience_videos
            WHERE status = 'approved'
            GROUP BY college_name
            ORDER BY video_count DESC, college_name ASC
        `);

        res.json({
            success: true,
            colleges
        });
    } catch (err) {
        console.error('Error fetching colleges:', err);
        res.status(500).json({ success: false, error: 'Failed to fetch colleges' });
    }
});

/**
 * 4. GET /api/senior-videos/suggestions
 * Live search auto-suggestions
 */
router.get('/suggestions', async (req, res) => {
    try {
        const term = (req.query.q || '').trim();
        if (!term || term.length < 2) {
            return res.json({ success: true, suggestions: [] });
        }

        const likeTerm = `%${term}%`;
        const results = await all(`
            SELECT DISTINCT title as value, 'video' as type, title as label
            FROM senior_experience_videos
            WHERE status = 'approved' AND title LIKE ?
            UNION
            SELECT DISTINCT college_name as value, 'college' as type, college_name as label
            FROM senior_experience_videos
            WHERE status = 'approved' AND college_name LIKE ?
            UNION
            SELECT DISTINCT senior_name as value, 'senior' as type, senior_name as label
            FROM senior_experience_videos
            WHERE status = 'approved' AND senior_name LIKE ?
            LIMIT 10
        `, [likeTerm, likeTerm, likeTerm]);

        res.json({ success: true, suggestions: results });
    } catch (err) {
        res.json({ success: true, suggestions: [] });
    }
});

/**
 * 5. GET /api/senior-videos/stream/:filename
 * HTTP 206 Partial Content Video Streaming
 */
router.get('/stream/:filename', (req, res) => {
    streamVideoFile(req, res, req.params.filename);
});

/**
 * 6. GET /api/senior-videos/thumbnail/:filename
 * Serve uploaded thumbnail image
 */
router.get('/thumbnail/:filename', (req, res) => {
    serveThumbnailFile(req, res, req.params.filename);
});

/**
 * 7. GET /api/senior-videos/senior/my-uploads
 * Senior self-management: view all own uploaded videos
 */
router.get('/senior/my-uploads', requireAuth, async (req, res) => {
    try {
        let seniorRow = null;
        if (req.user.role === 'senior') {
            seniorRow = await get('SELECT * FROM seniors WHERE email = ?', [req.user.email]);
        }

        let sql = `
            SELECT * FROM senior_experience_videos
            WHERE senior_email = ? OR (senior_id = ? AND senior_id IS NOT NULL)
            ORDER BY created_at DESC
        `;
        const seniorId = seniorRow ? seniorRow.id : null;
        const myVideos = await all(sql, [req.user.email, seniorId]);

        res.json({
            success: true,
            count: myVideos.length,
            senior: seniorRow || { name: req.user.name, email: req.user.email },
            videos: myVideos
        });
    } catch (err) {
        console.error('Error fetching senior uploads:', err);
        res.status(500).json({ success: false, error: 'Failed to fetch your uploads' });
    }
});

/**
 * 8. GET /api/senior-videos/:id
 * Single video details + view increment + "more from same college/senior"
 */
router.get('/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        if (isNaN(id)) {
            return res.status(400).json({ success: false, error: 'Invalid video ID' });
        }

        const video = await get('SELECT * FROM senior_experience_videos WHERE id = ?', [id]);
        if (!video) {
            return res.status(404).json({ success: false, error: 'Video not found' });
        }

        // Increment view count asynchronously
        run('UPDATE senior_experience_videos SET views = views + 1 WHERE id = ?', [id]).catch(() => {});
        video.views = (video.views || 0) + 1;

        // Fetch "More from the same college"
        const moreFromCollege = await all(`
            SELECT id, title, college_name, senior_name, category, thumbnail_url, duration, views
            FROM senior_experience_videos
            WHERE college_name = ? AND id != ? AND status = 'approved'
            ORDER BY views DESC LIMIT 4
        `, [video.college_name, id]);

        // Fetch "More from the same senior"
        const moreFromSenior = await all(`
            SELECT id, title, college_name, senior_name, category, thumbnail_url, duration, views
            FROM senior_experience_videos
            WHERE (senior_id = ? OR senior_name = ?) AND id != ? AND status = 'approved'
            ORDER BY views DESC LIMIT 4
        `, [video.senior_id, video.senior_name, id]);

        // Fetch senior details for 1-on-1 mentorship call connect
        let seniorInfo = null;
        if (video.senior_id) {
            seniorInfo = await get(`
                SELECT id, name, college_name, branch, year_of_study, bio, expertise,
                       avatar_url, session_price, rating, review_count
                FROM seniors WHERE id = ?
            `, [video.senior_id]);
        }
        if (!seniorInfo && video.senior_name) {
            seniorInfo = await get(`
                SELECT id, name, college_name, branch, year_of_study, bio, expertise,
                       avatar_url, session_price, rating, review_count
                FROM seniors WHERE name LIKE ?
            `, [`%${video.senior_name}%`]);
        }

        res.json({
            success: true,
            video,
            moreFromCollege,
            moreFromSenior,
            seniorProfile: seniorInfo
        });
    } catch (err) {
        console.error('Error fetching video details:', err);
        res.status(500).json({ success: false, error: 'Failed to fetch video details' });
    }
});

/**
 * 9. POST /api/senior-videos/upload
 * Seniors upload experience videos with auto-populated profile info
 */
router.post('/upload', requireAuth, async (req, res) => {
    try {
        // Enforce approved senior mentor or admin role
        if (req.user.role !== 'senior' && !['admin', 'super_admin'].includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                error: 'Only approved mentors and platform admins can upload college experience videos.'
            });
        }
        if (req.user.role === 'senior' && req.user.approval_status && req.user.approval_status !== 'approved') {
            return res.status(403).json({
                success: false,
                error: 'Your mentor account is awaiting administrator approval.'
            });
        }

        const {
            title,
            college_name: customCollege,
            category,
            description,
            video_file, // { originalName, mimeType, base64Data }
            video_url,  // string URL / embed
            thumbnail_file, // { originalName, mimeType, base64Data }
            thumbnail_url,  // string URL
            duration = '08:00'
        } = req.body;

        if (!title || !title.trim()) {
            return res.status(400).json({ success: false, error: 'Video title is required.' });
        }

        if (!category || !category.trim()) {
            return res.status(400).json({ success: false, error: 'Video category is required.' });
        }

        // Lookup senior profile in database
        let senior = await get('SELECT * FROM seniors WHERE email = ?', [req.user.email]);
        if (!senior && req.user.role === 'admin') {
            senior = {
                id: null,
                name: req.user.name || 'Platform Administrator',
                email: req.user.email,
                college_name: customCollege || 'Indian Institute of Technology Kanpur (IIT Kanpur)',
                branch: 'Platform Administration',
                year_of_study: 'Staff',
                avatar_url: '/images/founder.jpg'
            };
        }

        if (!senior && req.user.role === 'senior') {
            // Create minimal senior record or fallback
            senior = {
                id: null,
                name: req.user.name,
                email: req.user.email,
                college_name: customCollege || 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
                branch: 'Engineering',
                year_of_study: 'Senior',
                avatar_url: '/images/mentor_hero.jpg'
            };
        }

        // College resolution: prioritize user selection or senior profile
        const resolvedCollege = (customCollege || (senior && senior.college_name) || 'MYCOLLEGIO Verified Partner College').trim();

        // Process Video file or URL
        let finalVideoUrl = '';
        let storedVideoFilename = null;

        if (video_file && video_file.base64Data) {
            const saved = saveBase64Video(video_file);
            finalVideoUrl = saved.url;
            storedVideoFilename = saved.filename;
        } else if (video_url && video_url.trim()) {
            finalVideoUrl = video_url.trim();
        } else {
            return res.status(400).json({
                success: false,
                error: 'Please provide either a video file upload or a valid video URL.'
            });
        }

        // Process Thumbnail file or default
        let finalThumbnailUrl = '';
        if (thumbnail_file && thumbnail_file.base64Data) {
            const savedThumb = saveBase64Thumbnail(thumbnail_file);
            finalThumbnailUrl = savedThumb.url;
        } else if (thumbnail_url && thumbnail_url.trim()) {
            finalThumbnailUrl = thumbnail_url.trim();
        } else {
            finalThumbnailUrl = getDefaultThumbnail(category);
        }

        // Status: Admin uploads and verified senior uploads are auto-approved for instant visibility
        const status = 'approved';

        const result = await run(`
            INSERT INTO senior_experience_videos
            (title, college_name, senior_id, senior_name, senior_email, senior_branch,
             senior_year, senior_avatar, category, description, video_url, video_filename,
             thumbnail_url, duration, views, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        `, [
            title.trim(),
            resolvedCollege,
            senior ? senior.id : null,
            senior ? senior.name : req.user.name,
            req.user.email,
            senior ? senior.branch : 'Engineering',
            senior ? senior.year_of_study : 'Senior',
            senior ? senior.avatar_url : '/images/mentor_hero.jpg',
            category.trim(),
            (description || '').trim(),
            finalVideoUrl,
            storedVideoFilename,
            finalThumbnailUrl,
            duration,
            status
        ]);

        const createdVideo = await get('SELECT * FROM senior_experience_videos WHERE id = ?', [result.lastID]);

        res.status(201).json({
            success: true,
            message: 'Experience video uploaded successfully! It is now live for students to discover.',
            video: createdVideo
        });
    } catch (err) {
        console.error('Error uploading senior video:', err);
        res.status(500).json({ success: false, error: err.message || 'Failed to upload video.' });
    }
});

/**
 * 10. PUT /api/senior-videos/:id
 * Edit an existing video (Owner senior or Admin)
 */
router.put('/:id', requireAuth, async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        const existing = await get('SELECT * FROM senior_experience_videos WHERE id = ?', [id]);
        if (!existing) {
            return res.status(404).json({ success: false, error: 'Video not found' });
        }

        const isAdmin = req.user.role === 'admin';
        const isOwner = existing.senior_email === req.user.email;

        if (!isAdmin && !isOwner) {
            return res.status(403).json({ success: false, error: 'You do not have permission to edit this video.' });
        }

        const { title, category, description, college_name, thumbnail_url, duration } = req.body;

        await run(`
            UPDATE senior_experience_videos
            SET title = COALESCE(?, title),
                category = COALESCE(?, category),
                description = COALESCE(?, description),
                college_name = COALESCE(?, college_name),
                thumbnail_url = COALESCE(?, thumbnail_url),
                duration = COALESCE(?, duration),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [
            title ? title.trim() : null,
            category ? category.trim() : null,
            description !== undefined ? description.trim() : null,
            college_name ? college_name.trim() : null,
            thumbnail_url ? thumbnail_url.trim() : null,
            duration || null,
            id
        ]);

        const updated = await get('SELECT * FROM senior_experience_videos WHERE id = ?', [id]);
        res.json({ success: true, message: 'Video updated successfully', video: updated });
    } catch (err) {
        console.error('Error updating video:', err);
        res.status(500).json({ success: false, error: 'Failed to update video.' });
    }
});

/**
 * 11. DELETE /api/senior-videos/:id
 * Delete video (Owner senior or Admin)
 */
router.delete('/:id', requireAuth, async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        const existing = await get('SELECT * FROM senior_experience_videos WHERE id = ?', [id]);
        if (!existing) {
            return res.status(404).json({ success: false, error: 'Video not found' });
        }

        const isAdmin = req.user.role === 'admin';
        const isOwner = existing.senior_email === req.user.email;

        if (!isAdmin && !isOwner) {
            return res.status(403).json({ success: false, error: 'You do not have permission to delete this video.' });
        }

        await run('DELETE FROM senior_experience_videos WHERE id = ?', [id]);
        res.json({ success: true, message: 'Video deleted successfully' });
    } catch (err) {
        console.error('Error deleting video:', err);
        res.status(500).json({ success: false, error: 'Failed to delete video.' });
    }
});

/**
 * 12. POST /api/senior-videos/:id/status
 * Admin moderation: approve / reject video
 */
router.post('/:id/status', requireRole('admin'), async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        const { status, moderation_notes } = req.body;

        if (!['approved', 'rejected', 'pending'].includes(status)) {
            return res.status(400).json({ success: false, error: 'Invalid status. Must be approved, rejected, or pending.' });
        }

        const video = await get('SELECT * FROM senior_experience_videos WHERE id = ?', [id]);
        if (!video) {
            return res.status(404).json({ success: false, error: 'Video not found' });
        }

        await run(`
            UPDATE senior_experience_videos
            SET status = ?, moderation_notes = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [status, moderation_notes || null, id]);

        res.json({
            success: true,
            message: `Video ${status} successfully.`,
            video: { ...video, status, moderation_notes }
        });
    } catch (err) {
        console.error('Error updating video status:', err);
        res.status(500).json({ success: false, error: 'Failed to update video status.' });
    }
});

module.exports = router;
