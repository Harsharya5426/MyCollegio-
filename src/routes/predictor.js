const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db/sqlite');
const { requireAuth } = require('../middleware/auth');

const AUTHORITY_SOURCES = {
    JoSAA: 'https://josaa.nic.in',
    CSAB: 'https://csab.nic.in',
    UPTAC: 'https://uptac.admissions.nic.in',
    JAC_DELHI: 'https://jacdelhi.admissions.nic.in',
    JAC: 'https://jacdelhi.admissions.nic.in',
    MCC: 'https://mcc.nic.in',
    DGME_UP: 'https://upneet.gov.in',
    NEET: 'https://mcc.nic.in',
    DU_CSAS: 'https://admission.uod.ac.in',
    CUET: 'https://cuet.nta.nic.in'
};

function resolveExamFilter(examRaw, authorityCode) {
    const raw = String(examRaw || '').trim().toLowerCase();
    if (!raw || raw === 'all') {
        if (authorityCode === 'MCC' || String(authorityCode || '').startsWith('DGME')) return ['NEET_UG', 'NEET_PG'];
        if (authorityCode === 'DU_CSAS' || authorityCode === 'BHU_CAP') return ['CUET_UG'];
        return null;
    }
    if (raw.includes('neet-pg') || raw.includes('neet pg') || raw === 'neet_pg') return ['NEET_PG'];
    if (raw.includes('neet') || raw === 'neet_ug') return ['NEET_UG'];
    if (raw.includes('cuet')) return ['CUET_UG'];
    if (raw.includes('adv')) return ['JEE_ADV'];
    if (raw.includes('jee') || raw.includes('uptac') || raw.includes('jac')) return ['JEE_MAIN'];
    return null;
}

// POST /api/predictor/advanced & /api/predictor/predict
router.post(['/predictor/advanced', '/predictor/predict'], async (req, res) => {
    try {
        const {
            exam, rank, score, percentile, category, gender,
            home_state, preferred_state, college_type, quota,
            branches, authority, round, academic_year, preferred_college
        } = req.body;

        const studentRank = parseInt(rank, 10) || 0;
        const studentScore = score !== undefined && score !== null && score !== '' ? Number(score) : null;
        const examCodes = resolveExamFilter(exam, authority);
        const isScoreMode = (!studentRank || studentRank <= 0) && studentScore !== null && !Number.isNaN(studentScore);

        if (!isScoreMode && (studentRank <= 0 || studentRank > 2500000)) {
            return res.status(400).json({ error: 'Please enter a valid positive rank between 1 and 2,500,000.' });
        }

        if (percentile !== undefined && percentile !== null && percentile !== '') {
            const p = Number(percentile);
            if (Number.isNaN(p) || p < 0 || p > 100) {
                return res.status(400).json({ error: 'Percentile must be a numeric value between 0 and 100.' });
            }
        }

        const cat = category || 'OPEN';
        const state = home_state || 'Uttar Pradesh';
        const prefState = String(preferred_state || '').trim();
        const prefCollegeType = String(college_type || '').trim();
        const authCode = authority && authority !== 'all' ? authority : null;
        const selectedRound = round && round !== 'all' ? parseInt(round, 10) : null;
        const year = academic_year === 'all' ? null : (academic_year ? parseInt(academic_year, 10) : 2024);
        const prefCollege = String(preferred_college || '').trim();

        await run(
            `INSERT INTO student_predictions (student_email, exam, rank, category, gender, home_state, quota, preferred_branch)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.user?.email || null,
                exam || 'JEE Main',
                studentRank || Math.round(studentScore || 0),
                cat,
                gender || 'Gender-Neutral',
                state,
                quota || 'all',
                Array.isArray(branches) ? branches.join(',') : 'all'
            ]
        );

        let query = `
            SELECT c.*,
                   COALESCE(NULLIF(c.state, ''), col.state) AS resolved_state,
                   COALESCE(NULLIF(c.city, ''), col.city) AS resolved_city,
                   COALESCE(NULLIF(c.college_type, ''), col.college_type) AS resolved_college_type,
                   COALESCE(c.nirf_rank, crk.nirf_rank, col.nirf_rank) AS resolved_nirf_rank,
                   COALESCE(c.annual_tuition_fees, cf.annual_tuition_fees) AS resolved_tuition_fees,
                   COALESCE(c.hostel_fees, cf.hostel_fees) AS resolved_hostel_fees,
                   COALESCE(c.total_course_fees, cf.total_course_fees) AS resolved_total_fees,
                   COALESCE(c.avg_package_lpa, crk.avg_package_lpa) AS resolved_avg_package,
                   COALESCE(c.highest_package_lpa, crk.highest_package_lpa) AS resolved_highest_package,
                   COALESCE(c.accreditation, crk.accreditation) AS resolved_accreditation,
                   col.rating AS college_rating, col.logo_url, col.campus_video_url
            FROM cutoff_records c
            LEFT JOIN colleges col ON LOWER(c.college_name) = LOWER(col.name)
            LEFT JOIN college_fees cf ON LOWER(c.college_name) = LOWER(cf.college_name)
            LEFT JOIN college_rankings crk ON LOWER(c.college_name) = LOWER(crk.college_name) AND crk.ranking_body = 'NIRF'
            WHERE (c.category = ? OR c.category = 'OPEN')
              AND (c.status IS NULL OR c.status = 'published')
        `;
        const params = [cat];

        if (examCodes && examCodes.length > 0) {
            const ph = examCodes.map(() => '?').join(',');
            query += ` AND c.exam_code IN (${ph})`;
            examCodes.forEach((ec) => params.push(ec));
        }
        if (authCode) {
            query += ' AND c.authority_code = ?';
            params.push(authCode);
        }
        if (selectedRound) {
            query += ' AND c.round_number = ?';
            params.push(selectedRound);
        }
        if (year) {
            query += ' AND c.academic_year = ?';
            params.push(year);
        }
        if (gender && gender !== 'Gender-Neutral') {
            query += " AND (c.gender_pool = ? OR c.gender_pool = 'Gender-Neutral')";
            params.push(gender);
        } else if (gender === 'Gender-Neutral') {
            query += " AND (c.gender_pool = 'Gender-Neutral' OR c.gender_pool IS NULL)";
        }
        if (prefCollege) {
            query += ' AND LOWER(c.college_name) LIKE LOWER(?)';
            params.push(`%${prefCollege}%`);
        }
        if (prefState && prefState !== 'all') {
            query += ' AND LOWER(COALESCE(NULLIF(c.state, \'\'), col.state, \'\')) = LOWER(?)';
            params.push(prefState);
        }
        if (prefCollegeType && prefCollegeType !== 'all') {
            query += ' AND LOWER(COALESCE(NULLIF(c.college_type, \'\'), col.college_type, \'\')) LIKE LOWER(?)';
            params.push(`%${prefCollegeType}%`);
        }
        if (branches && Array.isArray(branches) && branches.length > 0 && !branches.includes('all')) {
            const placeholders = branches.map(() => '?').join(',');
            query += ` AND c.branch_code IN (${placeholders})`;
            branches.forEach((b) => params.push(b));
        }
        query += isScoreMode ? ' ORDER BY c.closing_score DESC, c.academic_year DESC' : ' ORDER BY c.closing_rank ASC, c.academic_year DESC';

        const rows = await all(query, params);
        const filtered = rows.filter((r) => {
            const rq = r.quota || 'AI';
            if (quota && quota !== 'all') {
                return rq === quota || rq === 'AI' || rq === 'Open Seat Quota' || (quota === 'AIQ 15%' && rq === 'Open Seat Quota');
            }
            if (r.exam_code === 'NEET_UG' || r.exam_code === 'NEET_PG' || r.exam_code === 'CUET_UG') {
                if (rq === 'AI' || rq === 'AIQ 15%' || rq === 'Open Seat Quota') return true;
                return r.resolved_state && r.resolved_state.toLowerCase() === state.toLowerCase();
            }
            if (r.resolved_state && r.resolved_state.toLowerCase() === state.toLowerCase()) {
                return rq === 'HS' || rq === 'AI' || rq === 'D';
            }
            return rq === 'OS' || rq === 'AI' || rq === 'OD';
        });

        // Deduplicate if multiple years were queried (`year === null`) keeping latest year per (college, branch, category, quota)
        const dedupedFiltered = [];
        const seenLatest = new Set();
        for (const r of filtered) {
            const key = `${r.college_name}|${r.branch_code}|${r.category}|${r.quota}`;
            if (!seenLatest.has(key)) {
                seenLatest.add(key);
                dedupedFiltered.push(r);
            }
        }

        // Retrieve multi-year historical comparison across all available years for matching rows
        const multiYearMap = new Map();
        if (dedupedFiltered.length > 0) {
            const archiveRows = await all(
                `SELECT college_name, branch_code, category, quota, academic_year, MIN(closing_rank) AS best_cr, MAX(closing_score) AS best_score
                 FROM cutoff_records
                 WHERE (status IS NULL OR status = 'published')
                 GROUP BY college_name, branch_code, category, quota, academic_year
                 ORDER BY academic_year ASC`
            );
            archiveRows.forEach((ar) => {
                const k = `${ar.college_name}|${ar.branch_code}|${ar.category}|${ar.quota}`;
                if (!multiYearMap.has(k)) multiYearMap.set(k, []);
                multiYearMap.get(k).push({ year: ar.academic_year, closing_rank: ar.best_cr, closing_score: ar.best_score });
            });
        }

        const safeOptions = [];
        const targetOptions = [];
        const lowChances = [];
        const reachOptions = [];

        dedupedFiltered.forEach((item) => {
            const cr = item.closing_rank;
            const targetYear = item.academic_year;
            const historyArr = multiYearMap.get(`${item.college_name}|${item.branch_code}|${item.category}|${item.quota}`) || [];
            const priorEntry = historyArr.filter((h) => h.year < targetYear).slice(-1)[0] || null;
            const prevCr = priorEntry ? priorEntry.closing_rank : null;

            let yearTrend = `Archive ${targetYear}`;
            if (prevCr) {
                const delta = cr - prevCr;
                yearTrend = delta >= 0
                    ? `+${delta.toLocaleString()} relaxed vs ${priorEntry.year}`
                    : `${delta.toLocaleString()} tighter vs ${priorEntry.year}`;
            }
            const multiYearTrend = historyArr.length > 1
                ? historyArr.map((h) => `${h.year}: #${h.closing_rank.toLocaleString()}`).join(' → ')
                : `Verified ${targetYear}: #${cr.toLocaleString()}`;

            const diff = isScoreMode
                ? Math.round((studentScore - (item.closing_score || 0)) * 10) / 10
                : cr - studentRank;

            const location = [item.resolved_city, item.resolved_state].filter(Boolean).join(', ') || 'Pan India';
            const enhancedItem = {
                ...item,
                state: item.resolved_state || null,
                college_state: item.resolved_state || 'Pan India',
                city: item.resolved_city || null,
                location,
                college_type: item.resolved_college_type || 'Public Institution',
                nirf_rank: item.resolved_nirf_rank || null,
                annual_tuition_fees: item.resolved_tuition_fees || null,
                hostel_fees: item.resolved_hostel_fees || null,
                total_course_fees: item.resolved_total_fees || null,
                avg_package_lpa: item.resolved_avg_package || null,
                highest_package_lpa: item.resolved_highest_package || null,
                accreditation: item.resolved_accreditation || null,
                prev_year_closing_rank: prevCr,
                multiYearTrend,
                historyYears: historyArr,
                rankDifference: diff,
                marginStatus: isScoreMode
                    ? (diff >= 0 ? `Above cutoff by +${diff} marks` : `Below cutoff by ${diff} marks`)
                    : (diff >= 0 ? `Safe by +${diff.toLocaleString()} ranks` : `Behind by -${Math.abs(diff).toLocaleString()} ranks`),
                yearTrend,
                source_attribution: item.source_attribution || item.data_source || item.authority_code,
                source_url: item.source_url || AUTHORITY_SOURCES[item.authority_code] || 'https://josaa.nic.in',
                confidenceLevel: item.confidence_level || 'Verified Historical',
                reviewVideoAvailable: Boolean(item.campus_video_url)
            };

            const isSafe = isScoreMode
                ? (studentScore >= (item.closing_score || 0) + 15)
                : (studentRank <= cr * 0.90);
            const isTarget = isScoreMode
                ? (studentScore >= (item.closing_score || 0) - 10)
                : (studentRank <= cr * 1.08);
            const isCloseReach = isScoreMode
                ? (studentScore >= (item.closing_score || 0) - 35)
                : (studentRank <= cr * 1.25);

            if (isSafe) {
                enhancedItem.chance = 'high';
                enhancedItem.tier = 'Safe Options';
                enhancedItem.predictionCategory = 'Safe Options';
                enhancedItem.chanceLabel = 'Safe Option';
                enhancedItem.explanation = isScoreMode
                    ? `Your score (${studentScore}) exceeds the ${targetYear} closing score (${item.closing_score}).`
                    : `Your rank (#${studentRank.toLocaleString()}) is comfortably inside the ${targetYear} closing rank (#${cr.toLocaleString()}).`;
                safeOptions.push(enhancedItem);
            } else if (isTarget) {
                enhancedItem.chance = 'mod';
                enhancedItem.tier = 'Target Options';
                enhancedItem.predictionCategory = 'Target Options';
                enhancedItem.chanceLabel = 'Target Option';
                enhancedItem.explanation = isScoreMode
                    ? `Your score (${studentScore}) sits close to the ${targetYear} cutoff (${item.closing_score}); monitor seat movement across rounds.`
                    : `Your rank (#${studentRank.toLocaleString()}) is within +/-8-10% of the ${targetYear} closing rank (#${cr.toLocaleString()}).`;
                targetOptions.push(enhancedItem);
            } else if (isCloseReach) {
                enhancedItem.chance = 'low';
                enhancedItem.tier = 'Reach Options';
                enhancedItem.predictionCategory = 'Reach Options';
                enhancedItem.chanceLabel = 'Reach (Spot Round)';
                enhancedItem.explanation = `Historical ${targetYear} cutoff closed slightly tighter (#${cr.toLocaleString()}); consider as an aspirational or spot-round choice.`;
                lowChances.push(enhancedItem);
            } else {
                enhancedItem.chance = 'reach';
                enhancedItem.tier = 'Reach Options';
                enhancedItem.predictionCategory = 'Reach Options';
                enhancedItem.chanceLabel = 'Reach Option';
                enhancedItem.explanation = `Waitlist/stretch choice relative to ${targetYear} closing cutoff (#${cr.toLocaleString()}).`;
                reachOptions.push(enhancedItem);
            }
        });

        const reachCombined = [...lowChances, ...reachOptions];

        res.json({
            success: true,
            disclaimer: 'Historical cutoffs are statistical reference indicators from past counselling rounds and do not guarantee future admission.',
            missingDataNotice: dedupedFiltered.length === 0
                ? 'Insufficient historical data for a reliable prediction. Try widening branch, quota, or year filters.'
                : null,
            summary: {
                exam: exam || 'JEE Main',
                studentRank,
                studentScore,
                category: cat,
                homeState: state,
                academicYear: year || 'Multi-Year Latest',
                totalMatches: dedupedFiltered.length,
                highCount: safeOptions.length,
                modCount: targetOptions.length,
                lowCount: lowChances.length,
                reachCount: reachOptions.length,
                safeCount: safeOptions.length,
                targetCount: targetOptions.length,
                ambitiousCount: reachCombined.length
            },
            results: {
                safe: safeOptions.slice(0, 30),
                target: targetOptions.slice(0, 30),
                reach: reachCombined.slice(0, 40),
                moderate: targetOptions.slice(0, 30),
                ambitious: reachCombined.slice(0, 40),
                highChances: safeOptions.slice(0, 30),
                moderateChances: targetOptions.slice(0, 30),
                lowChances: lowChances.slice(0, 30),
                reachOptions: reachOptions.slice(0, 20)
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/predictor/history — Historical year-by-year & round-by-round cutoff comparison for a college
router.get('/predictor/history', async (req, res) => {
    try {
        const { college_name, branch_code, category, quota, exam_code } = req.query;
        if (!college_name) {
            return res.status(400).json({ success: false, error: 'college_name query parameter is required.' });
        }

        let sql = `
            SELECT academic_year, authority_code, exam_code, exam_type, branch_code, branch_name,
                   category, gender_pool, quota, round_number, round_name,
                   opening_rank, closing_rank, opening_score, closing_score, closing_percentile,
                   data_source, source_attribution, source_url
            FROM cutoff_records
            WHERE LOWER(college_name) LIKE LOWER(?)
              AND (status IS NULL OR status = 'published')
        `;
        const params = [`%${String(college_name).trim()}%`];
        if (branch_code && branch_code !== 'all') {
            sql += ' AND branch_code = ?';
            params.push(branch_code);
        }
        if (category && category !== 'all') {
            sql += ' AND category = ?';
            params.push(category);
        }
        if (quota && quota !== 'all') {
            sql += ' AND quota = ?';
            params.push(quota);
        }
        if (exam_code && exam_code !== 'all') {
            sql += ' AND exam_code = ?';
            params.push(exam_code);
        }
        sql += ' ORDER BY academic_year DESC, round_number ASC, closing_rank ASC LIMIT 60';

        const [history, fees, rankings] = await Promise.all([
            all(sql, params),
            get('SELECT * FROM college_fees WHERE LOWER(college_name) LIKE LOWER(?)', [`%${String(college_name).trim()}%`]),
            get("SELECT * FROM college_rankings WHERE LOWER(college_name) LIKE LOWER(?) ORDER BY academic_year DESC LIMIT 1", [`%${String(college_name).trim()}%`])
        ]);

        res.json({
            success: true,
            college_name,
            count: history.length,
            history,
            fees: fees || null,
            rankings: rankings || null,
            disclaimer: 'Historical cutoffs are reference indicators published from past counselling rounds and do not guarantee future allotment.'
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// GET /api/colleges/compare?names=CollegeA,CollegeB (PRD §8 College Comparison)
router.get('/colleges/compare', async (req, res) => {
    try {
        const names = String(req.query.names || '').split(',').map((s) => s.trim()).filter(Boolean);
        if (names.length === 0) {
            return res.json({ success: true, colleges: [] });
        }
        const placeholders = names.map(() => '?').join(',');
        const colleges = await all(`SELECT * FROM colleges WHERE name IN (${placeholders}) OR short_name IN (${placeholders})`, [...names, ...names]);
        const cutoffs = await all(
            `SELECT college_name, branch_name, category, quota, academic_year, round_name, opening_rank, closing_rank
             FROM cutoff_records WHERE college_name IN (${placeholders}) ORDER BY academic_year DESC, closing_rank ASC LIMIT 50`,
            names
        );
        res.json({ success: true, colleges, cutoffs });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/colleges/all', async (req, res) => {
    const rows = await all('SELECT * FROM colleges ORDER BY nirf_rank ASC, name ASC');
    res.json({ success: true, colleges: rows });
});

router.get('/counselling-authorities', async (req, res) => {
    const rows = await all('SELECT * FROM counselling_authorities WHERE CAST(is_active AS INTEGER) = 1');
    res.json({ success: true, authorities: rows });
});

router.get('/branches/list', async (req, res) => {
    const rows = await all('SELECT * FROM branches ORDER BY name ASC');
    res.json({ success: true, branches: rows });
});

router.get('/colleges/saved', requireAuth, async (req, res) => {
    const targetEmail = !['admin', 'super_admin'].includes(req.user.role)
        ? req.user.email
        : (req.query.email || req.user.email);
    if (!targetEmail) return res.status(400).json({ error: 'Email is required.' });
    const rows = await all('SELECT * FROM saved_colleges WHERE student_email = ? ORDER BY id DESC', [targetEmail]);
    res.json({ success: true, saved: rows });
});

router.post('/colleges/saved', requireAuth, async (req, res) => {
    const { student_email, college_name, branch_name, chance_level, notes } = req.body;
    const ownerEmail = req.user.email;
    if (!ownerEmail || !college_name || !branch_name) {
        return res.status(400).json({ error: 'Email, College, and Branch are required.' });
    }
    if (student_email && student_email !== req.user.email && !['admin', 'super_admin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Forbidden: Cannot modify another user shortlist.' });
    }
    const targetOwner = (['admin', 'super_admin'].includes(req.user.role) && student_email) ? student_email : ownerEmail;
    const result = await run(
        'INSERT INTO saved_colleges (student_email, college_name, branch_name, chance_level, notes) VALUES (?, ?, ?, ?, ?)',
        [targetOwner, college_name, branch_name, chance_level || 'high', notes || '']
    );
    res.json({ success: true, id: result.lastID, message: 'Saved to shortlist!' });
});

router.delete('/colleges/saved/:id', requireAuth, async (req, res) => {
    const existing = await get('SELECT student_email FROM saved_colleges WHERE id = ?', [req.params.id]);
    if (!existing) {
        return res.status(404).json({ error: 'Saved college entry not found.' });
    }
    if (!['admin', 'super_admin'].includes(req.user.role) && existing.student_email !== req.user.email) {
        return res.status(403).json({ error: 'Forbidden: Cannot delete another user shortlist item.' });
    }
    await run('DELETE FROM saved_colleges WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Removed from shortlist.' });
});

// Legacy Predict
router.post('/predict', async (req, res) => {
    const { exam, rank, category, state, branch } = req.body;
    await run('INSERT INTO predictions (exam, rank, category, state, branch) VALUES (?, ?, ?, ?, ?)', [exam, rank, category, state, branch]);
    const rows = await all("SELECT * FROM colleges WHERE state = ? OR state = 'Uttar Pradesh'", [state]);
    res.json({ colleges: rows });
});

module.exports = router;
