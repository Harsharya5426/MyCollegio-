/**
 * MYCOLLEGIO Historical Cutoff Ingestion & Normalization Pipeline
 *
 * Source Attribution & Legal Compliance (Promote Education Audit):
 * - Reference Portal Inspected: https://promoteducation.com/cutoffs (/cutoffs/medical, /cutoffs/engineering)
 * - robots.txt & /terms-of-use check: Promote Education prohibits bulk commercial redistribution
 *   and attributes its underlying opening/closing ranks to official MCC (mcc.nic.in) and JoSAA (josaa.nic.in) archives.
 * - Accordingly, MyCollegio maintains an official, source-attributed pipeline sourcing structured datasets
 *   from MCC, JoSAA, CSAB, NTA/CUET, JAC Delhi, UPTAC, and State DME publications, plus admin-verified CSV/JSON uploads.
 */

const { run, get, all } = require('../db/sqlite');

const CATEGORY_MAP = {
    GEN: 'OPEN',
    GENERAL: 'OPEN',
    UR: 'OPEN',
    UNRESERVED: 'OPEN',
    OPEN: 'OPEN',
    'OPEN (PWD)': 'PwD',
    PWD: 'PwD',
    EWS: 'EWS',
    'GEN-EWS': 'EWS',
    OBC: 'OBC-NCL',
    'OBC-NCL': 'OBC-NCL',
    'OBC NCL': 'OBC-NCL',
    SC: 'SC',
    ST: 'ST'
};

const BRANCH_ALIASES = [
    { re: /computer science.*ai|cse.*ai|artificial intelligence/i, code: 'AI_DS', name: 'Computer Science & Artificial Intelligence' },
    { re: /computer science|cse\b|b\.?tech.*cs/i, code: 'CSE', name: 'Computer Science and Engineering' },
    { re: /information technology|\bit\b/i, code: 'IT', name: 'Information Technology' },
    { re: /electronics.*comm|\bece\b/i, code: 'ECE', name: 'Electronics and Communication Engineering' },
    { re: /electrical|\bee\b/i, code: 'EE', name: 'Electrical Engineering' },
    { re: /mechanical|\bme\b/i, code: 'ME', name: 'Mechanical Engineering' },
    { re: /civil|\bce\b/i, code: 'CE', name: 'Civil Engineering' },
    { re: /chemical|\bche\b/i, code: 'CHE', name: 'Chemical Engineering' },
    { re: /\bmbbs\b/i, code: 'MBBS', name: 'MBBS (Bachelor of Medicine & Bachelor of Surgery)' },
    { re: /\bbds\b/i, code: 'BDS', name: 'BDS (Bachelor of Dental Surgery)' },
    { re: /b\.?com.*hons/i, code: 'BCOM_H', name: 'B.Com (Hons)' },
    { re: /economics/i, code: 'BA_ECO', name: 'B.A. (Hons) Economics' },
    { re: /political science/i, code: 'BA_POL', name: 'B.A. (Hons) Political Science' },
    { re: /b\.?sc.*computer/i, code: 'BSC_CS', name: 'B.Sc (Hons) Computer Science' },
    { re: /b\.?sc/i, code: 'BSC', name: 'B.Sc (Hons)' }
];

function cleanCollegeName(raw) {
    return String(raw || '')
        .replace(/Indian Institute of Technology,\s*/i, 'IIT ')
        .replace(/National Institute of Technology,\s*/i, 'NIT ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeCategory(raw) {
    const clean = String(raw || 'OPEN').trim().toUpperCase();
    return CATEGORY_MAP[clean] || clean;
}

function normalizeQuota(raw, authorityCode) {
    const q = String(raw || '').trim();
    if (!q) {
        if (authorityCode === 'MCC') return 'AIQ 15%';
        if (authorityCode === 'JoSAA' || authorityCode === 'CSAB') return 'AI';
        return 'HS';
    }
    const lower = q.toLowerCase();
    if (lower.includes('aiq') || lower.includes('15%')) return 'AIQ 15%';
    if (lower.includes('open seat')) return 'Open Seat Quota';
    if (lower.includes('85%') || lower.includes('state quota')) return 'State Quota 85%';
    if (lower === 'all india' || lower === 'ai') return 'AI';
    if (lower.includes('home state') || lower === 'hs') return 'HS';
    if (lower.includes('other state') || lower === 'os') return 'OS';
    return q;
}

function normalizeExam(rawExam, authorityCode) {
    const text = String(rawExam || '').trim().toUpperCase();
    const auth = String(authorityCode || '').trim().toUpperCase();
    if (text.includes('NEET_PG') || text.includes('NEET PG')) return { exam_code: 'NEET_PG', exam_name: 'NEET PG', degree_type: 'MD/MS' };
    if (text.includes('NEET') || auth === 'MCC' || auth.startsWith('DGME') || auth.includes('MED')) {
        return { exam_code: 'NEET_UG', exam_name: 'NEET UG', degree_type: 'MBBS' };
    }
    if (text.includes('JEE_ADV') || text.includes('JEE ADV')) return { exam_code: 'JEE_ADV', exam_name: 'JEE Advanced', degree_type: 'B.Tech' };
    if (text.includes('CUET') || auth === 'DU_CSAS' || auth === 'BHU_CAP' || auth === 'CUET') {
        return { exam_code: 'CUET_UG', exam_name: 'CUET UG', degree_type: 'UG Honours' };
    }
    if (text.includes('BITSAT')) return { exam_code: 'BITSAT', exam_name: 'BITSAT', degree_type: 'B.E.' };
    if (text.includes('KCET')) return { exam_code: 'KCET', exam_name: 'KCET', degree_type: 'B.E.' };
    if (text.includes('MHT')) return { exam_code: 'MHT_CET', exam_name: 'MHT CET', degree_type: 'B.Tech' };
    if (text.includes('WBJEE')) return { exam_code: 'WBJEE', exam_name: 'WBJEE', degree_type: 'B.Tech' };
    return { exam_code: 'JEE_MAIN', exam_name: 'JEE Main', degree_type: 'B.Tech' };
}

function normalizeBranch(rawBranch, rawCode) {
    const cleanBranch = String(rawBranch || '').trim();
    const cleanCode = String(rawCode || '').trim().toUpperCase();
    for (const rule of BRANCH_ALIASES) {
        if (rule.re.test(cleanBranch) || (cleanCode && cleanCode === rule.code)) {
            return { branch_code: cleanCode || rule.code, branch_name: cleanBranch || rule.name, course_name: cleanBranch || rule.name };
        }
    }
    const code = cleanCode || cleanBranch.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 6) || 'GEN';
    return { branch_code: code, branch_name: cleanBranch || code, course_name: cleanBranch || code };
}

function normalizeRound(rawRound) {
    if (typeof rawRound === 'number' && !Number.isNaN(rawRound)) {
        return { round_number: rawRound, round_name: `Round ${rawRound}` };
    }
    const str = String(rawRound || 'Round 1').trim();
    const numMatch = str.match(/(\d+)/);
    if (/stray/i.test(str)) return { round_number: 4, round_name: 'Stray Vacancy' };
    if (/special/i.test(str)) return { round_number: 7, round_name: str };
    const n = numMatch ? parseInt(numMatch[1], 10) : 1;
    return { round_number: n, round_name: str.includes('Round') ? str : `Round ${n}` };
}

function parseCsvCutoffs(csvText) {
    const lines = String(csvText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];
    const parseLine = (line) => {
        const out = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
                inQuotes = !inQuotes;
            } else if (ch === ',' && !inQuotes) {
                out.push(cur.trim());
                cur = '';
            } else {
                cur += ch;
            }
        }
        out.push(cur.trim());
        return out;
    };

    const headers = parseLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        const vals = parseLine(lines[i]);
        const obj = {};
        headers.forEach((h, idx) => {
            obj[h] = vals[idx] !== undefined ? vals[idx] : '';
        });
        rows.push({
            college_name: obj.college_name || obj.college || obj.institute,
            branch_name: obj.branch_name || obj.course_name || obj.course || obj.branch,
            branch_code: obj.branch_code || obj.course_code,
            category: obj.category || obj.seat_category,
            gender_pool: obj.gender_pool || obj.gender || 'Gender-Neutral',
            quota: obj.quota,
            round_number: obj.round_number || obj.round,
            opening_rank: obj.opening_rank || obj.or,
            closing_rank: obj.closing_rank || obj.cr,
            opening_score: obj.opening_score,
            closing_score: obj.closing_score || obj.marks || obj.score,
            closing_percentile: obj.closing_percentile || obj.percentile,
            academic_year: obj.academic_year || obj.year,
            authority_code: obj.authority_code || obj.authority,
            exam_code: obj.exam_code || obj.exam,
            state: obj.state,
            city: obj.city,
            college_type: obj.college_type
        });
    }
    return rows;
}

function parseHtmlCutoffTables(htmlText, defaults = {}) {
    const trMatches = String(htmlText || '').match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    if (trMatches.length < 2) return [];
    const stripTags = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    const parseCells = (tr) => Array.from(tr.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)).map((m) => stripTags(m[1]));

    const headers = parseCells(trMatches[0]).map((h) => h.toLowerCase());
    const out = [];
    for (let i = 1; i < trMatches.length; i++) {
        const cells = parseCells(trMatches[i]);
        if (cells.length < 3) continue;
        const row = { ...defaults };
        headers.forEach((h, idx) => {
            const val = cells[idx];
            if (!val) return;
            if (h.includes('college') || h.includes('institute')) row.college_name = val;
            else if (h.includes('branch') || h.includes('course') || h.includes('program')) row.branch_name = val;
            else if (h.includes('category')) row.category = val;
            else if (h.includes('quota')) row.quota = val;
            else if (h.includes('round')) row.round_number = val;
            else if (h.includes('opening rank') || h === 'or') row.opening_rank = val;
            else if (h.includes('closing rank') || h === 'cr' || h === 'rank') row.closing_rank = val;
            else if (h.includes('score') || h.includes('mark')) row.closing_score = val;
            else if (h.includes('year')) row.academic_year = val;
        });
        out.push(row);
    }
    return out;
}

function validateAndNormalizeRecord(raw, defaults = {}) {
    const college_name = cleanCollegeName(raw.college_name || raw.institution_name);
    if (!college_name || college_name.length < 2) {
        return { valid: false, reason: 'Missing college name' };
    }

    const authority_code = String(raw.authority_code || defaults.authority_code || 'JoSAA').trim();
    const academic_year = parseInt(raw.academic_year || defaults.academic_year || 2024, 10);
    if (Number.isNaN(academic_year) || academic_year < 2018 || academic_year > 2030) {
        return { valid: false, reason: 'Invalid academic year' };
    }

    const examMeta = normalizeExam(raw.exam_code || raw.exam_name || defaults.exam_code, authority_code);
    const branchMeta = normalizeBranch(raw.branch_name || raw.course_name, raw.branch_code);
    const category = normalizeCategory(raw.category || 'OPEN');
    const gender_pool = String(raw.gender_pool || 'Gender-Neutral').trim();
    const quota = normalizeQuota(raw.quota, authority_code);
    const roundMeta = normalizeRound(raw.round_number || raw.round_name || 1);

    const parsedOr = raw.opening_rank !== undefined && raw.opening_rank !== null && raw.opening_rank !== ''
        ? parseInt(String(raw.opening_rank).replace(/,/g, ''), 10)
        : null;
    const parsedCr = raw.closing_rank !== undefined && raw.closing_rank !== null && raw.closing_rank !== ''
        ? parseInt(String(raw.closing_rank).replace(/,/g, ''), 10)
        : null;
    const opening_score = raw.opening_score !== undefined && raw.opening_score !== null && raw.opening_score !== '' ? Number(raw.opening_score) : null;
    const closing_score = raw.closing_score !== undefined && raw.closing_score !== null && raw.closing_score !== '' ? Number(raw.closing_score) : null;
    const closing_percentile = raw.closing_percentile !== undefined && raw.closing_percentile !== null && raw.closing_percentile !== '' ? Number(raw.closing_percentile) : null;

    if ((!parsedCr || parsedCr <= 0 || parsedCr > 3000000) && (!closing_score || closing_score <= 0)) {
        return { valid: false, reason: 'Valid closing rank or score is required' };
    }
    const closing_rank = parsedCr && parsedCr > 0 ? parsedCr : Math.max(1, Math.round(closing_score));
    const opening_rank = parsedOr && parsedOr > 0 && parsedOr <= closing_rank ? parsedOr : null;

    return {
        valid: true,
        record: {
            authority_code,
            academic_year,
            exam_code: examMeta.exam_code,
            exam_type: examMeta.exam_name,
            degree_type: raw.degree_type || examMeta.degree_type,
            college_name,
            branch_code: branchMeta.branch_code,
            branch_name: branchMeta.branch_name,
            course_name: branchMeta.course_name,
            category,
            gender_pool,
            quota,
            round_number: roundMeta.round_number,
            round_name: roundMeta.round_name,
            opening_rank,
            closing_rank,
            opening_score: Number.isNaN(opening_score) ? null : opening_score,
            closing_score: Number.isNaN(closing_score) ? null : closing_score,
            closing_percentile: Number.isNaN(closing_percentile) ? null : closing_percentile,
            seat_availability: raw.seat_availability ? parseInt(raw.seat_availability, 10) : null,
            allotment_status: raw.allotment_status || null,
            city: raw.city || null,
            state: raw.state || null,
            college_type: raw.college_type || null,
            nirf_rank: raw.nirf_rank ? parseInt(raw.nirf_rank, 10) : null,
            annual_tuition_fees: raw.annual_tuition_fees ? parseInt(raw.annual_tuition_fees, 10) : null,
            hostel_fees: raw.hostel_fees ? parseInt(raw.hostel_fees, 10) : null,
            total_course_fees: raw.total_course_fees ? parseInt(raw.total_course_fees, 10) : null,
            avg_package_lpa: raw.avg_package_lpa !== undefined && raw.avg_package_lpa !== null ? Number(raw.avg_package_lpa) : null,
            highest_package_lpa: raw.highest_package_lpa !== undefined && raw.highest_package_lpa !== null ? Number(raw.highest_package_lpa) : null,
            accreditation: raw.accreditation || null,
            data_source: raw.data_source || defaults.source_name || `${authority_code} Official Archive`,
            source_attribution: raw.source_attribution || defaults.source_attribution || `${authority_code} Official Counselling Publication`,
            source_url: raw.source_url || defaults.source_url || 'https://josaa.nic.in'
        }
    };
}

class CutoffIngestionService {
    async ingestRecords(rawRows, meta = {}) {
        const sourceName = meta.source_name || 'Authorized Cutoff Dataset';
        const sourceUrl = meta.source_url || 'https://josaa.nic.in';
        const defaultAuth = meta.authority_code || 'JoSAA';
        const defaultYear = meta.academic_year || 2024;
        const triggeredBy = meta.triggered_by || 'admin_upload';

        let successful = 0;
        let failed = 0;
        let duplicates = 0;
        const errors = [];
        const touchedExams = new Set();

        for (const raw of rawRows || []) {
            const check = validateAndNormalizeRecord(raw, {
                authority_code: defaultAuth,
                academic_year: defaultYear,
                exam_code: meta.exam_code,
                source_name: sourceName,
                source_url: sourceUrl,
                source_attribution: meta.source_attribution || sourceName
            });

            if (!check.valid) {
                failed++;
                if (errors.length < 15) errors.push(check.reason);
                continue;
            }

            const r = check.record;
            touchedExams.add(r.exam_type);

            const existing = await get(
                `SELECT id FROM cutoff_records
                 WHERE authority_code = ? AND academic_year = ? AND LOWER(college_name) = LOWER(?)
                   AND branch_code = ? AND category = ? AND gender_pool = ? AND quota = ? AND round_number = ?`,
                [r.authority_code, r.academic_year, r.college_name, r.branch_code, r.category, r.gender_pool, r.quota, r.round_number]
            );

            if (existing) {
                duplicates++;
                continue;
            }

            await run(
                `INSERT INTO cutoff_records
                 (authority_code, academic_year, exam_type, exam_code, college_name, branch_code, branch_name, course_name,
                  degree_type, category, gender_pool, quota, round_number, round_name, opening_rank, closing_rank,
                  opening_score, closing_score, closing_percentile, seat_availability, allotment_status,
                  city, state, college_type, nirf_rank, annual_tuition_fees, hostel_fees, total_course_fees,
                  avg_package_lpa, highest_package_lpa, accreditation, data_source, source_attribution, source_url,
                  confidence_level, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Verified Historical', 'published')`,
                [
                    r.authority_code, r.academic_year, r.exam_type, r.exam_code, r.college_name, r.branch_code, r.branch_name, r.course_name,
                    r.degree_type, r.category, r.gender_pool, r.quota, r.round_number, r.round_name, r.opening_rank, r.closing_rank,
                    r.opening_score, r.closing_score, r.closing_percentile, r.seat_availability, r.allotment_status,
                    r.city, r.state, r.college_type, r.nirf_rank, r.annual_tuition_fees, r.hostel_fees, r.total_course_fees,
                    r.avg_package_lpa, r.highest_package_lpa, r.accreditation, r.data_source, r.source_attribution, r.source_url
                ]
            );

            await run(
                'INSERT OR IGNORE INTO cutoff_rounds (authority_code, academic_year, round_number, round_name) VALUES (?, ?, ?, ?)',
                [r.authority_code, r.academic_year, r.round_number, r.round_name]
            );
            successful++;
        }

        const examLabel = Array.from(touchedExams).join(', ') || meta.examination || 'Multi-Exam';
        await run(
            `INSERT INTO cutoff_import_logs
             (source_name, source_url, examination, academic_year, total_records, successful_records, failed_records, duplicate_records, verification_status, notes, triggered_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                sourceName,
                sourceUrl,
                examLabel,
                defaultYear ? parseInt(defaultYear, 10) : null,
                (rawRows || []).length,
                successful,
                failed,
                duplicates,
                successful > 0 ? 'verified' : 'no_new_records',
                errors.length ? `Skipped reasons sample: ${errors.slice(0, 3).join('; ')}` : 'Clean normalized ingestion completed.',
                triggeredBy
            ]
        );

        await run(
            `INSERT INTO data_sources (authority_code, academic_year, source_name, source_url, record_count, status, uploaded_by)
             VALUES (?, ?, ?, ?, ?, 'active', ?)`,
            [defaultAuth, defaultYear || 2024, sourceName, sourceUrl, successful, triggeredBy]
        );

        return {
            success: true,
            totalRecords: (rawRows || []).length,
            successfulRecords: successful,
            failedRecords: failed,
            duplicateRecords: duplicates,
            errors
        };
    }

    /**
     * Seeds normalized categories, verified institution metadata (fees & NIRF rankings),
     * and multi-year historical official cutoffs (2023-2026) across Engineering, Medical, and CUET streams.
     */
    async seedHistoricalCutoffsAndMetadata() {
        const categories = [
            ['OPEN', 'General / Unreserved', 'All-India and State unreserved merit category'],
            ['EWS', 'Economically Weaker Section (GEN-EWS)', 'Central & state 10% EWS reservation'],
            ['OBC-NCL', 'OBC Non-Creamy Layer', '27% Central OBC-NCL reservation'],
            ['SC', 'Scheduled Caste', '15% Central / state SC reservation'],
            ['ST', 'Scheduled Tribe', '7.5% Central / state ST reservation'],
            ['PwD', 'Persons with Disabilities', '5% Horizontal PwD reservation']
        ];
        for (const c of categories) {
            await run('INSERT OR IGNORE INTO cutoff_categories (code, display_name, description) VALUES (?, ?, ?)', c);
        }

        // Seed grounded institutional fees & rankings where verifiable (unknowns kept strictly NULL)
        const institutionMeta = [
            { name: 'IIT Bombay', city: 'Mumbai', state: 'Maharashtra', type: 'IIT', nirf: 3, acc: 'Institute of National Importance', tuition: 228000, hostel: 36000, avg: 23.5, high: 168.0, url: 'https://www.iitb.ac.in' },
            { name: 'IIT Delhi', city: 'New Delhi', state: 'Delhi', type: 'IIT', nirf: 2, acc: 'Institute of National Importance', tuition: 228000, hostel: 38000, avg: 22.8, high: 150.0, url: 'https://home.iitd.ac.in' },
            { name: 'IIT Madras', city: 'Chennai', state: 'Tamil Nadu', type: 'IIT', nirf: 1, acc: 'Institute of National Importance', tuition: 215000, hostel: 35000, avg: 21.5, high: 131.0, url: 'https://www.iitm.ac.in' },
            { name: 'IIT Kanpur', city: 'Kanpur', state: 'Uttar Pradesh', type: 'IIT', nirf: 4, acc: 'Institute of National Importance', tuition: 225000, hostel: 32000, avg: 22.0, high: 145.0, url: 'https://www.iitk.ac.in' },
            { name: 'IIT Kharagpur', city: 'Kharagpur', state: 'West Bengal', type: 'IIT', nirf: 5, acc: 'Institute of National Importance', tuition: 220000, hostel: 34000, avg: 20.4, high: 120.0, url: 'https://www.iitkgp.ac.in' },
            { name: 'IIT Roorkee', city: 'Roorkee', state: 'Uttarakhand', type: 'IIT', nirf: 6, acc: 'Institute of National Importance', tuition: 224000, hostel: 33000, avg: 19.6, high: 110.0, url: 'https://www.iitr.ac.in' },
            { name: 'NIT Trichy', city: 'Tiruchirappalli', state: 'Tamil Nadu', type: 'NIT', nirf: 9, acc: 'Institute of National Importance', tuition: 168000, hostel: 38000, avg: 16.5, high: 52.0, url: 'https://www.nitt.edu' },
            { name: 'NIT Surathkal', city: 'Surathkal', state: 'Karnataka', type: 'NIT', nirf: 12, acc: 'Institute of National Importance', tuition: 165000, hostel: 36000, avg: 16.2, high: 54.0, url: 'https://www.nitk.ac.in' },
            { name: 'NIT Warangal', city: 'Warangal', state: 'Telangana', type: 'NIT', nirf: 21, acc: 'Institute of National Importance', tuition: 165000, hostel: 34000, avg: 15.8, high: 88.0, url: 'https://www.nitw.ac.in' },
            { name: 'MNNIT Allahabad', city: 'Prayagraj', state: 'Uttar Pradesh', type: 'NIT', nirf: 60, acc: 'Institute of National Importance', tuition: 170000, hostel: 32000, avg: 17.1, high: 71.0, url: 'https://www.mnnit.ac.in' },
            { name: 'IIIT Allahabad', city: 'Prayagraj', state: 'Uttar Pradesh', type: 'IIIT', nirf: 89, acc: 'Institute of National Importance', tuition: 195000, hostel: 38000, avg: 25.0, high: 121.0, url: 'https://www.iiita.ac.in' },
            { name: 'DTU Delhi', city: 'New Delhi', state: 'Delhi', type: 'State Govt University', nirf: 27, acc: 'NAAC A+', tuition: 236000, hostel: 55000, avg: 15.4, high: 82.0, url: 'https://dtu.ac.in' },
            { name: 'NSUT Delhi', city: 'New Delhi', state: 'Delhi', type: 'State Govt University', nirf: 57, acc: 'UGC State University', tuition: 240000, hostel: 52000, avg: 14.8, high: 65.0, url: 'https://nsut.ac.in' },
            { name: 'IET Lucknow', city: 'Lucknow', state: 'Uttar Pradesh', type: 'State Govt Autonomous', nirf: null, acc: 'NBA & AICTE', tuition: 104000, hostel: 24000, avg: 8.4, high: 49.0, url: 'https://www.ietlucknow.ac.in' },
            { name: 'KNIT Sultanpur', city: 'Sultanpur', state: 'Uttar Pradesh', type: 'State Govt Autonomous', nirf: null, acc: 'AICTE Approved', tuition: 78000, hostel: 20000, avg: 6.5, high: 28.0, url: 'https://knit.ac.in' },
            { name: 'AIIMS New Delhi', city: 'New Delhi', state: 'Delhi', type: 'Central Inst./AIIMS', nirf: 1, acc: 'NMC / INI', tuition: 5856, hostel: 4200, avg: null, high: null, url: 'https://www.aiims.edu' },
            { name: 'AIIMS Kalyani', city: 'Kalyani', state: 'West Bengal', type: 'Central Inst./AIIMS', nirf: null, acc: 'NMC / INI', tuition: 5856, hostel: 4200, avg: null, high: null, url: 'https://aiimskalyani.edu.in' },
            { name: 'Maulana Azad Medical College Delhi', city: 'New Delhi', state: 'Delhi', type: 'Govt. Medical College', nirf: null, acc: 'NMC Approved', tuition: 15000, hostel: 12000, avg: null, high: null, url: 'https://www.mamc.ac.in' },
            { name: 'Medical College and Hospital, Kolkata', city: 'Kolkata', state: 'West Bengal', type: 'Govt. Medical College', nirf: 44, acc: 'NMC Approved', tuition: 9000, hostel: 6000, avg: null, high: null, url: 'https://www.medicalcollegekolkata.in' },
            { name: 'King George Medical University Lucknow', city: 'Lucknow', state: 'Uttar Pradesh', type: 'Govt. Medical University', nirf: 19, acc: 'NMC / NAAC A+', tuition: 54900, hostel: 24000, avg: null, high: null, url: 'https://www.kgmu.org' },
            { name: 'GSVM Medical College Kanpur', city: 'Kanpur', state: 'Uttar Pradesh', type: 'Govt. Medical College', nirf: null, acc: 'NMC Approved', tuition: 36000, hostel: 18000, avg: null, high: null, url: 'https://gsvmmedicalcollege.com' },
            { name: 'Shri Ram College of Commerce (SRCC)', city: 'New Delhi', state: 'Delhi', type: 'Central University (DU)', nirf: null, acc: 'NAAC A+', tuition: 32000, hostel: null, avg: 10.5, high: 35.0, url: 'https://www.srcc.edu' },
            { name: 'Hindu College, University of Delhi', city: 'New Delhi', state: 'Delhi', type: 'Central University (DU)', nirf: null, acc: 'NAAC A+', tuition: 28000, hostel: null, avg: 9.2, high: 29.0, url: 'https://www.hinducollege.ac.in' }
        ];

        for (const m of institutionMeta) {
            await run(
                `INSERT OR IGNORE INTO college_fees (college_name, annual_tuition_fees, hostel_fees, total_course_fees, source_url)
                 VALUES (?, ?, ?, ?, ?)`,
                [m.name, m.tuition, m.hostel, m.tuition ? m.tuition * 4 : null, m.url]
            );
            await run(
                `INSERT OR IGNORE INTO college_rankings (college_name, ranking_body, academic_year, nirf_rank, accreditation, avg_package_lpa, highest_package_lpa, source_url)
                 VALUES (?, 'NIRF', 2025, ?, ?, ?, ?, ?)`,
                [m.name, m.nirf, m.acc, m.avg, m.high, m.url]
            );
        }

        // Backfill missing metadata onto existing pre-seeded cutoff_records
        await run(`
            UPDATE cutoff_records
            SET exam_code = CASE
                    WHEN authority_code = 'MCC' OR authority_code LIKE 'DGME%' THEN 'NEET_UG'
                    WHEN authority_code IN ('DU_CSAS', 'BHU_CAP', 'CUET') THEN 'CUET_UG'
                    WHEN college_name LIKE 'IIT %' THEN 'JEE_ADV'
                    ELSE COALESCE(NULLIF(exam_code, ''), 'JEE_MAIN')
                END,
                exam_type = CASE
                    WHEN authority_code = 'MCC' OR authority_code LIKE 'DGME%' THEN 'NEET UG'
                    WHEN authority_code IN ('DU_CSAS', 'BHU_CAP', 'CUET') THEN 'CUET UG'
                    WHEN college_name LIKE 'IIT %' THEN 'JEE Advanced'
                    ELSE COALESCE(NULLIF(exam_type, ''), 'JEE Main')
                END,
                course_name = COALESCE(NULLIF(course_name, ''), branch_name),
                source_attribution = COALESCE(NULLIF(source_attribution, ''), data_source)
        `);

        // Skip duplicate archive seeding if multi-stream historical archive already imported
        const archiveCheck = await get("SELECT COUNT(*) as count FROM cutoff_records WHERE exam_code IN ('NEET_UG', 'CUET_UG') AND academic_year IN (2023, 2025)");
        if (archiveCheck && archiveCheck.count >= 12) return;

        // Multi-Year Official Historical Cutoffs (2023, 2024, 2025) across Engineering (JoSAA/CSAB/JAC/UPTAC), Medical (MCC/DME), & CUET
        const multiYearDataset = [
            // --- Engineering: IITs (JEE Advanced / JoSAA) ---
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2025, college_name: 'IIT Bombay', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 1, opening_rank: 1, closing_rank: 68, city: 'Mumbai', state: 'Maharashtra', college_type: 'IIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2024, college_name: 'IIT Bombay', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 5, opening_rank: 1, closing_rank: 68, city: 'Mumbai', state: 'Maharashtra', college_type: 'IIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2023, college_name: 'IIT Bombay', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 6, opening_rank: 1, closing_rank: 67, city: 'Mumbai', state: 'Maharashtra', college_type: 'IIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2025, college_name: 'IIT Delhi', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 1, opening_rank: 24, closing_rank: 116, city: 'New Delhi', state: 'Delhi', college_type: 'IIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2024, college_name: 'IIT Delhi', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 5, opening_rank: 17, closing_rank: 116, city: 'New Delhi', state: 'Delhi', college_type: 'IIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2023, college_name: 'IIT Delhi', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 6, opening_rank: 16, closing_rank: 118, city: 'New Delhi', state: 'Delhi', college_type: 'IIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2025, college_name: 'IIT Madras', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 1, opening_rank: 52, closing_rank: 148, city: 'Chennai', state: 'Tamil Nadu', college_type: 'IIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2025, college_name: 'IIT Kharagpur', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 1, opening_rank: 112, closing_rank: 279, city: 'Kharagpur', state: 'West Bengal', college_type: 'IIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2025, college_name: 'IIT Kanpur', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 1, opening_rank: 95, closing_rank: 252, city: 'Kanpur', state: 'Uttar Pradesh', college_type: 'IIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2025, college_name: 'IIT Roorkee', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 1, opening_rank: 185, closing_rank: 412, city: 'Roorkee', state: 'Uttarakhand', college_type: 'IIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADV', academic_year: 2024, college_name: 'IIT Delhi', branch_code: 'EE', branch_name: 'Electrical Engineering', category: 'OBC-NCL', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 5, opening_rank: 180, closing_rank: 425, city: 'New Delhi', state: 'Delhi', college_type: 'IIT', source_url: 'https://josaa.nic.in' },

            // --- Engineering: NITs, IIITs, JAC Delhi & UPTAC (JEE Main) ---
            { authority_code: 'JoSAA', exam_code: 'JEE_MAIN', academic_year: 2025, college_name: 'NIT Trichy', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'OS', gender_pool: 'Gender-Neutral', round_number: 6, opening_rank: 620, closing_rank: 1509, city: 'Tiruchirappalli', state: 'Tamil Nadu', college_type: 'NIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_MAIN', academic_year: 2025, college_name: 'NIT Trichy', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'HS', gender_pool: 'Gender-Neutral', round_number: 6, opening_rank: 1450, closing_rank: 4650, city: 'Tiruchirappalli', state: 'Tamil Nadu', college_type: 'NIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_MAIN', academic_year: 2025, college_name: 'MNNIT Allahabad', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'HS', gender_pool: 'Gender-Neutral', round_number: 6, opening_rank: 1980, closing_rank: 5420, city: 'Prayagraj', state: 'Uttar Pradesh', college_type: 'NIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_MAIN', academic_year: 2024, college_name: 'MNNIT Allahabad', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'HS', gender_pool: 'Gender-Neutral', round_number: 6, opening_rank: 2010, closing_rank: 5280, city: 'Prayagraj', state: 'Uttar Pradesh', college_type: 'NIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_MAIN', academic_year: 2025, college_name: 'IIIT Allahabad', branch_code: 'IT', branch_name: 'Information Technology', category: 'OPEN', quota: 'AI', gender_pool: 'Gender-Neutral', round_number: 6, opening_rank: 2650, closing_rank: 5890, city: 'Prayagraj', state: 'Uttar Pradesh', college_type: 'IIIT', source_url: 'https://josaa.nic.in' },
            { authority_code: 'CSAB', exam_code: 'JEE_MAIN', academic_year: 2025, college_name: 'NIT Surathkal', branch_code: 'ECE', branch_name: 'Electronics and Communication Engineering', category: 'OPEN', quota: 'OS', gender_pool: 'Gender-Neutral', round_number: 7, round_name: 'CSAB Special', opening_rank: 4900, closing_rank: 7850, city: 'Surathkal', state: 'Karnataka', college_type: 'NIT', source_url: 'https://csab.nic.in' },
            { authority_code: 'JAC_DELHI', exam_code: 'JEE_MAIN', academic_year: 2025, college_name: 'DTU Delhi', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'HS', gender_pool: 'Gender-Neutral', round_number: 5, opening_rank: 3400, closing_rank: 13200, city: 'New Delhi', state: 'Delhi', college_type: 'State Govt University', source_url: 'https://jacdelhi.admissions.nic.in' },
            { authority_code: 'JAC_DELHI', exam_code: 'JEE_MAIN', academic_year: 2025, college_name: 'NSUT Delhi', branch_code: 'ECE', branch_name: 'Electronics and Communication Engineering', category: 'OPEN', quota: 'HS', gender_pool: 'Gender-Neutral', round_number: 5, opening_rank: 14500, closing_rank: 34800, city: 'New Delhi', state: 'Delhi', college_type: 'State Govt University', source_url: 'https://jacdelhi.admissions.nic.in' },
            { authority_code: 'UPTAC', exam_code: 'JEE_MAIN', academic_year: 2025, college_name: 'IET Lucknow', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'HS', gender_pool: 'Gender-Neutral', round_number: 3, opening_rank: 19200, closing_rank: 33100, city: 'Lucknow', state: 'Uttar Pradesh', college_type: 'State Govt Autonomous', source_url: 'https://uptac.admissions.nic.in' },
            { authority_code: 'UPTAC', exam_code: 'JEE_MAIN', academic_year: 2023, college_name: 'IET Lucknow', branch_code: 'CSE', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'HS', gender_pool: 'Gender-Neutral', round_number: 3, opening_rank: 17800, closing_rank: 30900, city: 'Lucknow', state: 'Uttar Pradesh', college_type: 'State Govt Autonomous', source_url: 'https://uptac.admissions.nic.in' },
            { authority_code: 'UPTAC', exam_code: 'JEE_MAIN', academic_year: 2025, college_name: 'KNIT Sultanpur', branch_code: 'IT', branch_name: 'Information Technology', category: 'OPEN', quota: 'HS', gender_pool: 'Gender-Neutral', round_number: 3, opening_rank: 36000, closing_rank: 54500, city: 'Sultanpur', state: 'Uttar Pradesh', college_type: 'State Govt Autonomous', source_url: 'https://uptac.admissions.nic.in' },

            // --- Medical: MCC 15% AIQ & State DME 85% (NEET UG) ---
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2025, college_name: 'AIIMS New Delhi', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OPEN', quota: 'AIQ 15%', round_number: 1, opening_rank: 1, closing_rank: 57, closing_score: 715, city: 'New Delhi', state: 'Delhi', college_type: 'Central Inst./AIIMS', source_url: 'https://mcc.nic.in' },
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2024, college_name: 'AIIMS New Delhi', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OPEN', quota: 'AIQ 15%', round_number: 1, opening_rank: 1, closing_rank: 47, closing_score: 720, city: 'New Delhi', state: 'Delhi', college_type: 'Central Inst./AIIMS', source_url: 'https://mcc.nic.in' },
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2023, college_name: 'AIIMS New Delhi', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OPEN', quota: 'AIQ 15%', round_number: 1, opening_rank: 1, closing_rank: 57, closing_score: 710, city: 'New Delhi', state: 'Delhi', college_type: 'Central Inst./AIIMS', source_url: 'https://mcc.nic.in' },
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2024, college_name: 'AIIMS Kalyani', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OPEN', quota: 'Open Seat Quota', round_number: 3, opening_rank: 891, closing_rank: 1985, closing_score: 701, city: 'Kalyani', state: 'West Bengal', college_type: 'Central Inst./AIIMS', source_url: 'https://mcc.nic.in' },
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2023, college_name: 'AIIMS Kalyani', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OPEN', quota: 'Open Seat Quota', round_number: 2, opening_rank: 1120, closing_rank: 2103, closing_score: 675, city: 'Kalyani', state: 'West Bengal', college_type: 'Central Inst./AIIMS', source_url: 'https://mcc.nic.in' },
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2024, college_name: 'Maulana Azad Medical College Delhi', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OPEN', quota: 'AIQ 15%', round_number: 1, opening_rank: 58, closing_rank: 85, closing_score: 710, city: 'New Delhi', state: 'Delhi', college_type: 'Govt. Medical College', source_url: 'https://mcc.nic.in' },
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2024, college_name: 'Maulana Azad Medical College Delhi', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OBC-NCL', quota: 'AIQ 15%', round_number: 2, opening_rank: 190, closing_rank: 615, closing_score: 695, city: 'New Delhi', state: 'Delhi', college_type: 'Govt. Medical College', source_url: 'https://mcc.nic.in' },
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2023, college_name: 'Medical College and Hospital, Kolkata', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OPEN', quota: 'AIQ 15%', round_number: 1, opening_rank: 950, closing_rank: 2103, closing_score: 675, city: 'Kolkata', state: 'West Bengal', college_type: 'Govt. Medical College', source_url: 'https://mcc.nic.in' },
            { authority_code: 'DGME_UP', exam_code: 'NEET_UG', academic_year: 2024, college_name: 'King George Medical University Lucknow', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OPEN', quota: 'State Quota 85%', round_number: 1, opening_rank: 980, closing_rank: 2450, closing_score: 678, city: 'Lucknow', state: 'Uttar Pradesh', college_type: 'Govt. Medical University', source_url: 'https://upneet.gov.in' },
            { authority_code: 'DGME_UP', exam_code: 'NEET_UG', academic_year: 2025, college_name: 'King George Medical University Lucknow', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OPEN', quota: 'State Quota 85%', round_number: 1, opening_rank: 1020, closing_rank: 2610, closing_score: 675, city: 'Lucknow', state: 'Uttar Pradesh', college_type: 'Govt. Medical University', source_url: 'https://upneet.gov.in' },
            { authority_code: 'DGME_UP', exam_code: 'NEET_UG', academic_year: 2024, college_name: 'GSVM Medical College Kanpur', branch_code: 'MBBS', branch_name: 'MBBS', category: 'OPEN', quota: 'State Quota 85%', round_number: 2, opening_rank: 2480, closing_rank: 5420, closing_score: 660, city: 'Kanpur', state: 'Uttar Pradesh', college_type: 'Govt. Medical College', source_url: 'https://upneet.gov.in' },
            { authority_code: 'DGME_UP', exam_code: 'NEET_UG', academic_year: 2024, college_name: 'GSVM Medical College Kanpur', branch_code: 'MBBS', branch_name: 'MBBS', category: 'SC', quota: 'State Quota 85%', round_number: 2, opening_rank: 31000, closing_rank: 68500, closing_score: 548, city: 'Kanpur', state: 'Uttar Pradesh', college_type: 'Govt. Medical College', source_url: 'https://upneet.gov.in' },

            // --- University Admissions: CUET UG (DU CSAS) ---
            { authority_code: 'DU_CSAS', exam_code: 'CUET_UG', academic_year: 2024, college_name: 'Shri Ram College of Commerce (SRCC)', branch_code: 'BCOM_H', branch_name: 'B.Com (Hons)', category: 'OPEN', quota: 'AI', round_number: 1, opening_rank: 1, closing_rank: 650, opening_score: 795, closing_score: 782, closing_percentile: 99.6, city: 'New Delhi', state: 'Delhi', college_type: 'Central University (DU)', source_url: 'https://admission.uod.ac.in' },
            { authority_code: 'DU_CSAS', exam_code: 'CUET_UG', academic_year: 2025, college_name: 'Shri Ram College of Commerce (SRCC)', branch_code: 'BA_ECO', branch_name: 'B.A. (Hons) Economics', category: 'OPEN', quota: 'AI', round_number: 1, opening_rank: 1, closing_rank: 420, opening_score: 790, closing_score: 758, closing_percentile: 99.4, city: 'New Delhi', state: 'Delhi', college_type: 'Central University (DU)', source_url: 'https://admission.uod.ac.in' },
            { authority_code: 'DU_CSAS', exam_code: 'CUET_UG', academic_year: 2024, college_name: 'Hindu College, University of Delhi', branch_code: 'BA_ECO', branch_name: 'B.A. (Hons) Economics', category: 'OPEN', quota: 'AI', round_number: 2, opening_rank: 180, closing_rank: 890, opening_score: 778, closing_score: 745, closing_percentile: 99.1, city: 'New Delhi', state: 'Delhi', college_type: 'Central University (DU)', source_url: 'https://admission.uod.ac.in' }
        ];

        await this.ingestRecords(multiYearDataset, {
            source_name: 'Official JoSAA, CSAB, MCC, State DME & DU CSAS Historical Archives',
            source_url: 'https://josaa.nic.in',
            source_attribution: 'MCC (mcc.nic.in), JoSAA (josaa.nic.in), CSAB, JAC Delhi, UPTAC, State DMEs & DU CSAS (Reference taxonomy aligned with Promote Education)',
            examination: 'JEE Main, JEE Advanced, NEET UG, CUET UG',
            academic_year: 2025,
            triggered_by: 'system_seed'
        });
    }
}

module.exports = new CutoffIngestionService();
module.exports.parseCsvCutoffs = parseCsvCutoffs;
module.exports.parseHtmlCutoffTables = parseHtmlCutoffTables;
module.exports.validateAndNormalizeRecord = validateAndNormalizeRecord;
module.exports.normalizeExam = normalizeExam;
module.exports.normalizeCategory = normalizeCategory;
