const express = require('express');
const router = express.Router();
const opportunityDiscoveryService = require('../services/opportunity_discovery_service');
const hackathonsCacheService = require('../services/hackathons_cache_service');
const { all, get, run } = require('../db/sqlite');
const { requireAuth } = require('../middleware/auth');

/**
 * Helper to parse JSON fields safely
 */
function parseOpportunity(row) {
    if (!row) return null;
    let sourceIds = {};
    let sourceUrls = {};
    let skills = [];
    let sourceMetadata = {};

    try { sourceIds = JSON.parse(row.source_ids || '{}'); } catch (_) { }
    try { sourceUrls = JSON.parse(row.source_urls || '{}'); } catch (_) { }
    try { skills = JSON.parse(row.skills || '[]'); } catch (_) { }
    try { sourceMetadata = JSON.parse(row.source_metadata || '{}'); } catch (_) { }

    return {
        ...row,
        sourceIds,
        sourceUrls,
        skills,
        sourceMetadata,
        // Canonical camelCase aliases for multi-platform model compliance
        sourcePlatform: row.source_platform,
        originalRegistrationUrl: row.original_registration_url,
        opportunityType: row.opportunity_type,
        registrationStatus: row.registration_status,
        registrationStart: row.registration_start,
        registrationDeadline: row.registration_deadline,
        eventStartDate: row.event_start_date,
        eventEndDate: row.event_end_date,
        prizeDetails: row.prize_details,
        participationFee: row.participation_fee,
        isFree: Boolean(row.is_free),
        lastUpdatedAt: row.last_updated_at,
        firstDiscoveredAt: row.first_discovered_at,
        lastSyncedAt: row.last_synced_at
    };
}

/**
 * GET /api/opportunities/stats
 * Real aggregated metrics for dashboard overview
 */
router.get('/stats', async (req, res) => {
    try {
        const nowIso = new Date().toISOString();
        const activeWhere = "(is_active IS NULL OR is_active = 1) AND (registration_status IS NULL OR registration_status NOT IN ('Expired', 'Closed')) AND (registration_deadline IS NULL OR registration_deadline > ?)";
        const [
            totRes,
            hackRes,
            compRes,
            openRes,
            closeRes,
            onlineRes,
            freeRes,
            expiredRes,
            platformRes,
            lastSyncRow
        ] = await Promise.all([
            get(`SELECT COUNT(*) as count FROM opportunities WHERE ${activeWhere}`, [nowIso]),
            get(`SELECT COUNT(*) as count FROM opportunities WHERE opportunity_type = 'Hackathon' AND ${activeWhere}`, [nowIso]),
            get(`SELECT COUNT(*) as count FROM opportunities WHERE opportunity_type != 'Hackathon' AND ${activeWhere}`, [nowIso]),
            get(`SELECT COUNT(*) as count FROM opportunities WHERE registration_status IN ('Open', 'Closing Soon') AND ${activeWhere}`, [nowIso]),
            get(`SELECT COUNT(*) as count FROM opportunities WHERE registration_status = 'Closing Soon' AND ${activeWhere}`, [nowIso]),
            get(`SELECT COUNT(*) as count FROM opportunities WHERE LOWER(mode) = 'online' AND ${activeWhere}`, [nowIso]),
            get(`SELECT COUNT(*) as count FROM opportunities WHERE CAST(is_free AS INTEGER) = 1 AND ${activeWhere}`, [nowIso]),
            get("SELECT COUNT(*) as count FROM opportunities WHERE is_active = 0 OR registration_status IN ('Expired', 'Closed') OR (registration_deadline IS NOT NULL AND registration_deadline <= ?)", [nowIso]),
            all(`SELECT source_platform, COUNT(*) as count FROM opportunities WHERE ${activeWhere} GROUP BY source_platform ORDER BY count DESC`, [nowIso]),
            get("SELECT created_at, status, duration_ms FROM source_sync_logs WHERE source_key = 'multi_platform_discovery' ORDER BY created_at DESC LIMIT 1")
        ]);

        const platformBreakdown = {};
        (platformRes || []).forEach(p => {
            platformBreakdown[p.source_platform] = Number(p.count || 0);
        });

        res.json({
            success: true,
            stats: {
                totalOpportunities: Number(totRes?.count || 0),
                totalHackathons: Number(hackRes?.count || 0),
                totalCompetitions: Number(compRes?.count || 0),
                openRegistrations: Number(openRes?.count || 0),
                closingSoon: Number(closeRes?.count || 0),
                onlineOpportunities: Number(onlineRes?.count || 0),
                freeOpportunities: Number(freeRes?.count || 0),
                expiredOpportunities: Number(expiredRes?.count || 0),
                platforms: platformBreakdown,
                latestSyncTime: lastSyncRow?.created_at || opportunityDiscoveryService.lastSyncTime || null,
                syncStatus: lastSyncRow?.status || 'healthy'
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/opportunities/sync-status
 * Health & sync audit status
 */
router.get('/sync-status', async (req, res) => {
    try {
        const [lastLog, providersStatus] = await Promise.all([
            get("SELECT * FROM source_sync_logs WHERE source_key IN ('multi_platform_discovery', 'brabble', 'apish') ORDER BY id DESC LIMIT 1"),
            hackathonsCacheService.getProvidersStatus()
        ]);
        const normalizedStatus = ['success', 'healthy', 'idle'].includes(lastLog?.status)
            ? lastLog.status
            : (providersStatus.providers.some(p => p.lastResult === 'success') ? 'success' : 'idle');

        res.json({
            success: true,
            status: normalizedStatus,
            inProgress: providersStatus.providers.some(p => p.isLocked) || opportunityDiscoveryService.syncInProgress,
            lastSyncTime: lastLog?.created_at || opportunityDiscoveryService.lastSyncTime || null,
            durationMs: lastLog?.duration_ms || 0,
            refreshIntervalHours: providersStatus.refreshIntervalHours,
            providers: providersStatus.providers,
            summary: lastLog?.log_details ? JSON.parse(lastLog.log_details) : null
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * POST /api/opportunities/refresh
 * Manual on-demand synchronization (Strictly protected: Admin role or CRON_SECRET)
 */
router.post('/refresh', async (req, res) => {
    try {
        const config = require('../config/env');
        const cronSecret = req.headers['x-cron-secret'] || (String(req.headers.authorization || '').startsWith('Bearer ') ? String(req.headers.authorization).slice(7).trim() : '');
        const hasValidCronSecret = Boolean(config.cronSecret && cronSecret === config.cronSecret);
        const isAdmin = Boolean(req.user && ['admin', 'super_admin', 'hackathon_admin'].includes(req.user.role));

        if (!isAdmin && !hasValidCronSecret) {
            if (req.user) {
                return res.status(403).json({ success: false, error: 'Administrative permission required to trigger sync.' });
            }
            return res.status(401).json({ success: false, error: 'Authentication required to trigger manual synchronization.' });
        }

        const triggeredBy = req.user?.email || 'scheduled_cron_webhook';
        const force = req.body?.force !== undefined ? Boolean(req.body.force) : isAdmin;
        const result = await opportunityDiscoveryService.syncOpportunities(triggeredBy, { force });
        res.json({ success: true, result });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/opportunities/suggestions
 * Autocomplete search suggestions across active competitions
 */
router.get('/suggestions', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim();
        if (q.length < 2) {
            return res.json({ success: true, suggestions: [] });
        }
        const term = `%${q}%`;
        const nowIso = new Date().toISOString();
        const rows = await all(`
            SELECT id, title, organiser, opportunity_type, registration_deadline, source_platform
            FROM opportunities
            WHERE (is_active IS NULL OR is_active = 1)
              AND (registration_deadline IS NULL OR registration_deadline > ?)
              AND (title LIKE ? OR organiser LIKE ? OR skills LIKE ?)
            ORDER BY CASE WHEN registration_deadline IS NULL THEN 1 ELSE 0 END, registration_deadline ASC
            LIMIT 8
        `, [nowIso, term, term, term]);

        res.json({
            success: true,
            suggestions: rows.map(r => ({
                id: r.id,
                title: r.title,
                organiser: r.organiser,
                type: r.opportunity_type,
                deadline: r.registration_deadline,
                platform: r.source_platform
            }))
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/opportunities/featured
 * High-profile and trending active opportunities
 */
router.get('/featured', async (req, res) => {
    try {
        const nowIso = new Date().toISOString();
        const rows = await all(`
            SELECT * FROM opportunities
            WHERE (is_active IS NULL OR is_active = 1)
              AND registration_status IN ('Open', 'Closing Soon', 'Unverified Deadline')
              AND (registration_deadline IS NULL OR registration_deadline > ?)
            ORDER BY is_featured DESC, CASE WHEN registration_deadline IS NULL THEN 1 ELSE 0 END, registration_deadline ASC, views_count DESC
            LIMIT 6
        `, [nowIso]);
        res.json({
            success: true,
            opportunities: rows.map(parseOpportunity)
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/opportunities/recommended
 * Personalized recommendation engine using existing student profile
 */
router.get('/recommended', async (req, res) => {
    try {
        const email = req.query.email || req.user?.email || 'student@mycollegio.in';
        const user = await get('SELECT * FROM users WHERE email = ?', [email]);

        // Default preferences if profile is partial
        const studentBranch = user?.target_exam ? 'Computer Science' : 'Engineering';
        const studentState = user?.state || 'Uttar Pradesh';

        // Fetch active opportunities that are currently open
        const rows = await all(`
            SELECT * FROM opportunities
            WHERE registration_status IN ('Open', 'Closing Soon')
            ORDER BY registration_deadline ASC, views_count DESC
            LIMIT 40
        `);

        // Score and annotate each opportunity
        const scored = rows.map(r => {
            const parsed = parseOpportunity(r);
            let score = 0;
            let reasons = [];

            const titleDesc = (parsed.title + ' ' + (parsed.description || '')).toLowerCase();
            const skillsStr = (parsed.skills || []).join(' ').toLowerCase();

            // 1. Branch relevance
            if (titleDesc.includes('code') || titleDesc.includes('hackathon') || skillsStr.includes('python') || skillsStr.includes('problem solving')) {
                score += 30;
                reasons.push('Matches Tech & CS Focus');
            }

            // 2. Mode & Location
            if (parsed.mode === 'Online') {
                score += 20;
                reasons.push('Online & Accessible Remotely');
            } else if (parsed.city && parsed.city.toLowerCase().includes(studentState.toLowerCase())) {
                score += 25;
                reasons.push(`In Your State (${studentState})`);
            }

            // 3. Free participation
            if (parsed.isFree) {
                score += 15;
                reasons.push('100% Free Registration');
            }

            // 4. Closing soon urgency
            if (parsed.registration_status === 'Closing Soon') {
                score += 10;
                reasons.push('Closing Soon — Apply Promptly');
            }

            return {
                ...parsed,
                recommendationScore: score,
                recommendationReason: reasons.slice(0, 2).join(' • ') || 'Curated for College Students',
                matchReason: reasons.slice(0, 2).join(' • ') || 'Curated for College Students'
            };
        });

        // Sort by highest relevance score
        scored.sort((a, b) => b.recommendationScore - a.recommendationScore);

        res.json({
            success: true,
            studentProfile: {
                name: user?.name || 'Student',
                email,
                branch: studentBranch,
                state: studentState
            },
            count: scored.slice(0, 8).length,
            recommended: scored.slice(0, 8)
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/opportunities
 * Multi-Platform Search, Multi-Filter, Pagination & Sorting
 */
router.get('/', async (req, res) => {
    try {
        const search = req.query.search;
        const source_platform = req.query.source_platform || req.query.sourcePlatform || req.query.platform || req.query.source;
        const opportunity_type = req.query.opportunity_type || req.query.opportunityType || req.query.type || req.query.category;
        const competition_type = req.query.competition_type || req.query.competitionType;
        const mode = req.query.mode;
        const registration_status = req.query.registration_status || req.query.registrationStatus || req.query.status;
        const deadline_window = req.query.deadline_window || req.query.deadlineWindow;
        const prize_pool = req.query.prize_pool || req.query.prizePool;
        const eligibility = req.query.eligibility;
        const is_free_param = req.query.is_free !== undefined ? req.query.is_free : (req.query.isFree !== undefined ? req.query.isFree : (req.query.participationFee === 'free' ? 1 : (req.query.participationFee === 'paid' ? 0 : undefined)));
        const city = req.query.city || req.query.location;
        const includeExpired = req.query.include_expired === '1' || ['Expired', 'Closed'].includes(registration_status);
        const sort = req.query.sort || req.query.sortBy || 'deadline';
        const page = parseInt(req.query.page, 10) || 1;
        const limit = parseInt(req.query.limit, 10) || 20;

        let sql = 'SELECT * FROM opportunities WHERE 1=1';
        let countSql = 'SELECT COUNT(*) as count FROM opportunities WHERE 1=1';
        const params = [];
        const countParams = [];

        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();

        // Active & non-expired default enforcement
        if (!includeExpired) {
            const activeClause = " AND (is_active IS NULL OR is_active = 1) AND (registration_status IS NULL OR registration_status NOT IN ('Expired', 'Closed')) AND (registration_deadline IS NULL OR registration_deadline > ?)";
            sql += activeClause;
            countSql += activeClause;
            params.push(nowIso);
            countParams.push(nowIso);
        }

        // 1. Keyword search (title, organiser, description, skills, city)
        if (search && search.trim()) {
            const term = `%${search.trim()}%`;
            const searchClause = ' AND (title LIKE ? OR organiser LIKE ? OR description LIKE ? OR skills LIKE ? OR city LIKE ?)';
            sql += searchClause;
            countSql += searchClause;
            params.push(term, term, term, term, term);
            countParams.push(term, term, term, term, term);
        }

        // 2. Source Platform filter
        if (source_platform && source_platform !== 'all') {
            const platClause = ' AND source_platform LIKE ?';
            sql += platClause;
            countSql += platClause;
            params.push(`%${source_platform}%`);
            countParams.push(`%${source_platform}%`);
        }

        // 3. Opportunity / Competition Type filter
        if (opportunity_type && opportunity_type !== 'all') {
            const typeClause = ' AND (opportunity_type LIKE ? OR category LIKE ?)';
            sql += typeClause;
            countSql += typeClause;
            params.push(`%${opportunity_type}%`, `%${opportunity_type}%`);
            countParams.push(`%${opportunity_type}%`, `%${opportunity_type}%`);
        }
        if (competition_type && competition_type !== 'all') {
            const cTypeClause = ' AND (competition_type LIKE ? OR opportunity_type LIKE ?)';
            sql += cTypeClause;
            countSql += cTypeClause;
            params.push(`%${competition_type}%`, `%${competition_type}%`);
            countParams.push(`%${competition_type}%`, `%${competition_type}%`);
        }

        // 4. Mode filter
        if (mode && mode !== 'all') {
            const modeClause = ' AND LOWER(mode) = LOWER(?)';
            sql += modeClause;
            countSql += modeClause;
            params.push(mode);
            countParams.push(mode);
        }

        // 5. Registration status filter
        if (registration_status && registration_status !== 'all') {
            if (registration_status === 'Closing Soon') {
                const sevenDaysIso = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();
                const closeClause = " AND (registration_status = 'Closing Soon' OR (registration_deadline > ? AND registration_deadline <= ?))";
                sql += closeClause;
                countSql += closeClause;
                params.push(nowIso, sevenDaysIso);
                countParams.push(nowIso, sevenDaysIso);
            } else if (registration_status === 'Open') {
                const openClause = " AND registration_status IN ('Open', 'Closing Soon', 'Unverified Deadline')";
                sql += openClause;
                countSql += openClause;
            } else {
                const statClause = ' AND registration_status = ?';
                sql += statClause;
                countSql += statClause;
                params.push(registration_status);
                countParams.push(registration_status);
            }
        }

        // 5B. Deadline Window filter
        if (deadline_window && deadline_window !== 'all') {
            const daysMap = { '7d': 7, '14d': 14, '30d': 30 };
            if (daysMap[deadline_window]) {
                const winIso = new Date(nowMs + daysMap[deadline_window] * 24 * 60 * 60 * 1000).toISOString();
                const winClause = ' AND registration_deadline IS NOT NULL AND registration_deadline > ? AND registration_deadline <= ?';
                sql += winClause;
                countSql += winClause;
                params.push(nowIso, winIso);
                countParams.push(nowIso, winIso);
            }
        }

        // 6. Free vs Paid participation
        if (is_free_param !== undefined && is_free_param !== 'all' && is_free_param !== '') {
            const freeClause = ' AND CAST(is_free AS INTEGER) = ?';
            sql += freeClause;
            countSql += freeClause;
            params.push(Number(is_free_param));
            countParams.push(Number(is_free_param));
        }

        // 6B. Prize pool filter
        if (prize_pool && prize_pool !== 'all') {
            if (prize_pool === 'has_cash') {
                const pClause = ' AND prize_amount > 0';
                sql += pClause;
                countSql += pClause;
            } else if (/^\d+k$/i.test(prize_pool)) {
                const minAmt = parseInt(prize_pool, 10) * 1000;
                const pClause = ' AND prize_amount >= ?';
                sql += pClause;
                countSql += pClause;
                params.push(minAmt);
                countParams.push(minAmt);
            }
        }

        // 6C. Eligibility filter
        if (eligibility && eligibility !== 'all' && eligibility.trim()) {
            const elClause = ' AND LOWER(eligibility) LIKE LOWER(?)';
            sql += elClause;
            countSql += elClause;
            params.push(`%${eligibility.trim()}%`);
            countParams.push(`%${eligibility.trim()}%`);
        }

        // 7. City / Location filter
        if (city && city !== 'all' && city.trim()) {
            const cityClause = ' AND city LIKE ?';
            sql += cityClause;
            countSql += cityClause;
            params.push(`%${city.trim()}%`);
            countParams.push(`%${city.trim()}%`);
        }

        // Sorting
        if (sort === 'newest') {
            sql += ' ORDER BY first_discovered_at DESC, id DESC';
        } else if (sort === 'popular') {
            sql += ' ORDER BY views_count DESC, id DESC';
        } else if (sort === 'prize_pool') {
            sql += ' ORDER BY prize_amount DESC, views_count DESC, id DESC';
        } else if (sort === 'deadline') {
            sql += ' ORDER BY CASE WHEN registration_deadline IS NULL THEN 1 ELSE 0 END, registration_deadline ASC, id DESC';
        } else {
            sql += ' ORDER BY is_featured DESC, CASE WHEN registration_deadline IS NULL THEN 1 ELSE 0 END, registration_deadline ASC, views_count DESC';
        }

        // Pagination
        const p = Math.max(1, parseInt(page, 10) || 1);
        const l = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
        const offset = (p - 1) * l;

        sql += ' LIMIT ? OFFSET ?';
        params.push(l, offset);

        const [totResult, rows, cacheMeta] = await Promise.all([
            get(countSql, countParams),
            all(sql, params),
            hackathonsCacheService.checkAndServeCacheMetadata()
        ]);

        const total = totResult?.count || 0;
        const pageCount = Math.ceil(total / l) || 1;

        res.json({
            success: true,
            total,
            page: p,
            page_count: pageCount,
            count: rows.length,
            cacheMeta: {
                servedFromCache: true,
                refreshIntervalHours: 12,
                staleProviders: cacheMeta.staleProviders
            },
            opportunities: rows.map(parseOpportunity)
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/opportunities/:id
 * Single Opportunity details + view increment
 */
router.get('/:id', async (req, res) => {
    try {
        const row = await get('SELECT * FROM opportunities WHERE id = ?', [req.params.id]);
        if (!row) {
            return res.status(404).json({ success: false, error: 'Opportunity not found' });
        }

        // Increment view count asynchronously
        run('UPDATE opportunities SET views_count = views_count + 1 WHERE id = ?', [req.params.id]).catch(() => { });

        res.json({
            success: true,
            opportunity: parseOpportunity(row)
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * POST /api/opportunities/:id/save
 * Student bookmarking
 */
router.post('/:id/save', requireAuth, async (req, res) => {
    try {
        const oppId = String(req.params.id || '').trim();
        if (!oppId) {
            return res.status(400).json({ success: false, error: 'Valid opportunity ID is required.' });
        }

        const userEmail = String(req.user.email || '').trim().toLowerCase();
        const requestedEmail = String(req.body?.student_email || req.body?.email || req.query?.student_email || req.query?.email || '').trim().toLowerCase();
        if (requestedEmail && requestedEmail !== userEmail && !['admin', 'super_admin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Forbidden: Cannot save opportunities for another student.' });
        }
        const email = userEmail;

        const opp = await get('SELECT id FROM opportunities WHERE id = ?', [oppId]);
        if (!opp) {
            return res.status(404).json({ success: false, error: 'Opportunity not found' });
        }

        await run(
            'INSERT OR IGNORE INTO saved_opportunities (student_email, opportunity_id) VALUES (?, ?)',
            [email, oppId]
        );

        res.json({ success: true, message: 'Opportunity saved to your dashboard.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * DELETE /api/opportunities/:id/save
 * Remove student bookmark
 */
router.delete('/:id/save', requireAuth, async (req, res) => {
    try {
        const oppId = String(req.params.id || '').trim();
        if (!oppId) {
            return res.status(400).json({ success: false, error: 'Valid opportunity ID is required.' });
        }

        const userEmail = String(req.user.email || '').trim().toLowerCase();
        const requestedEmail = String(req.body?.student_email || req.body?.email || req.query?.student_email || req.query?.email || '').trim().toLowerCase();
        if (requestedEmail && requestedEmail !== userEmail && !['admin', 'super_admin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Forbidden: Cannot remove another student\'s saved opportunity.' });
        }

        await run('DELETE FROM saved_opportunities WHERE student_email = ? AND opportunity_id = ?', [userEmail, oppId]);
        res.json({ success: true, message: 'Opportunity removed from saved list.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/opportunities/saved
 * List student saved opportunities
 */
router.get('/student/saved', requireAuth, async (req, res) => {
    try {
        const userEmail = String(req.user.email || '').trim().toLowerCase();
        const requestedEmail = String(req.query.email || '').trim().toLowerCase();
        const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
        if (requestedEmail && requestedEmail !== userEmail && !isAdmin) {
            return res.status(403).json({ success: false, error: 'Forbidden: Cannot view another student\'s saved opportunities.' });
        }
        const email = isAdmin && requestedEmail ? requestedEmail : userEmail;

        const rows = await all(`
            SELECT o.* FROM opportunities o
            JOIN saved_opportunities s ON o.id = s.opportunity_id
            WHERE s.student_email = ?
            ORDER BY s.created_at DESC
        `, [email]);

        const parsed = rows.map(parseOpportunity);
        res.json({
            success: true,
            count: rows.length,
            saved: parsed,
            savedOpportunities: parsed
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
