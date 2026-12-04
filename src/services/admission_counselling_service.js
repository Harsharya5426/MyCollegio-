/**
 * MYCOLLEGIO - Admission & Counselling Data Service
 * Comprehensive query, synchronization, and educational pipeline across:
 * - National Entrance Exams (JEE Main, JEE Adv, NEET UG, CUET UG, CUET PG)
 * - National Centralized Counselling Authorities (JoSAA, CSAB, MCC)
 * - 16 State Engineering Counselling Bodies
 * - 14 State Medical Counselling Bodies
 * - University Admission Portals (DU, BHU, JNU, Jamia, AU, etc.)
 */

const { all, get, run } = require('../db/sqlite');

class AdmissionCounsellingService {

    /**
     * 1. GET AGGREGATED ADMISSIONS OVERVIEW METRICS
     */
    async getOverviewStats() {
        const [
            examsCount,
            authCount,
            engAuthCount,
            medAuthCount,
            univCount,
            noticesCount,
            schedulesCount,
            cutoffsCount
        ] = await Promise.all([
            get('SELECT COUNT(*) as count FROM entrance_exams WHERE CAST(is_active AS INTEGER) = 1'),
            get('SELECT COUNT(*) as count FROM counselling_authorities WHERE CAST(is_active AS INTEGER) = 1'),
            get("SELECT COUNT(*) as count FROM counselling_authorities WHERE stream = 'Engineering' AND CAST(is_active AS INTEGER) = 1"),
            get("SELECT COUNT(*) as count FROM counselling_authorities WHERE stream = 'Medical' AND CAST(is_active AS INTEGER) = 1"),
            get('SELECT COUNT(*) as count FROM university_admissions'),
            get('SELECT COUNT(*) as count FROM counselling_notifications'),
            get('SELECT COUNT(*) as count FROM counselling_schedules'),
            get('SELECT COUNT(*) as count FROM counselling_cutoffs')
        ]);

        return {
            totalExams: examsCount?.count || 0,
            totalAuthorities: authCount?.count || 0,
            engineeringAuthorities: engAuthCount?.count || 0,
            medicalAuthorities: medAuthCount?.count || 0,
            participatingUniversities: univCount?.count || 0,
            activeNotices: noticesCount?.count || 0,
            liveSchedules: schedulesCount?.count || 0,
            verifiedCutoffs: cutoffsCount?.count || 0
        };
    }

    /**
     * 2. ENTRANCE EXAMINATIONS
     */
    async getExams(filters = {}) {
        let sql = 'SELECT * FROM entrance_exams WHERE CAST(is_active AS INTEGER) = 1';
        const params = [];

        if (filters.category && filters.category !== 'all') {
            sql += ' AND LOWER(category) = LOWER(?)';
            params.push(filters.category);
        }
        if (filters.level && filters.level !== 'all') {
            sql += ' AND LOWER(level) = LOWER(?)';
            params.push(filters.level);
        }
        if (filters.search) {
            sql += ' AND (name LIKE ? OR exam_code LIKE ? OR conducting_body LIKE ?)';
            const term = `%${filters.search}%`;
            params.push(term, term, term);
        }

        sql += ' ORDER BY id ASC';
        return await all(sql, params);
    }

    async getExamDetails(examCode) {
        const exam = await get('SELECT * FROM entrance_exams WHERE exam_code = ?', [examCode.toUpperCase()]);
        if (!exam) return null;

        const [notifications, schedules, resultsInfo, linkedProcesses, documents] = await Promise.all([
            all('SELECT * FROM exam_notifications WHERE exam_code = ? ORDER BY notice_date DESC LIMIT 10', [exam.exam_code]),
            all('SELECT * FROM exam_schedules WHERE exam_code = ? ORDER BY start_date ASC', [exam.exam_code]),
            all('SELECT * FROM exam_results_information WHERE exam_code = ? ORDER BY academic_year DESC', [exam.exam_code]),
            all(`SELECT cp.*, ca.name as authority_name, ca.official_website as authority_website 
                 FROM counselling_processes cp
                 JOIN counselling_authorities ca ON cp.authority_code = ca.code
                 WHERE cp.exam_codes LIKE ?`, [`%${exam.exam_code}%`]),
            all('SELECT * FROM official_documents WHERE entity_code = ? ORDER BY academic_year DESC', [exam.exam_code])
        ]);

        return {
            ...exam,
            notifications,
            schedules,
            resultsInfo,
            linkedProcesses,
            documents
        };
    }

    /**
     * 3. COUNSELLING AUTHORITIES (National + State Engineering & Medical)
     */
    async getAuthorities(filters = {}) {
        let sql = 'SELECT * FROM counselling_authorities WHERE CAST(is_active AS INTEGER) = 1';
        const params = [];

        if (filters.stream && filters.stream !== 'all') {
            sql += ' AND LOWER(stream) = LOWER(?)';
            params.push(filters.stream);
        }
        if (filters.state && filters.state !== 'all') {
            sql += ' AND (LOWER(state) = LOWER(?) OR LOWER(state) = "central")';
            params.push(filters.state);
        }
        if (filters.level && filters.level !== 'all') {
            sql += ' AND LOWER(level) = LOWER(?)';
            params.push(filters.level);
        }
        if (filters.exam_code) {
            sql += ' AND exam_codes LIKE ?';
            params.push(`%${filters.exam_code.toUpperCase()}%`);
        }
        if (filters.search) {
            sql += ' AND (name LIKE ? OR code LIKE ? OR state LIKE ?)';
            const term = `%${filters.search}%`;
            params.push(term, term, term);
        }

        sql += ' ORDER BY level ASC, state ASC, name ASC';
        return await all(sql, params);
    }

    async getAuthorityDetails(code) {
        const authority = await get('SELECT * FROM counselling_authorities WHERE code = ?', [code.toUpperCase()]);
        if (!authority) return null;

        let examCodes = [];
        try { examCodes = JSON.parse(authority.exam_codes || '[]'); } catch (_) {}

        const [processes, institutions, notices, schedules, cutoffs, documents] = await Promise.all([
            all('SELECT * FROM counselling_processes WHERE authority_code = ?', [authority.code]),
            all('SELECT * FROM participating_institutions WHERE authority_code = ? ORDER BY nirf_rank ASC, institution_name ASC', [authority.code]),
            all('SELECT * FROM counselling_notifications WHERE authority_code = ? ORDER BY notice_date DESC LIMIT 10', [authority.code]),
            all('SELECT * FROM counselling_schedules WHERE authority_code = ? ORDER BY round_number ASC, start_time ASC', [authority.code]),
            all('SELECT * FROM counselling_cutoffs WHERE authority_code = ? ORDER BY round_number ASC, closing_rank ASC LIMIT 20', [authority.code]),
            all('SELECT * FROM official_documents WHERE entity_code = ? ORDER BY academic_year DESC', [authority.code])
        ]);

        return {
            ...authority,
            examCodes,
            processes,
            institutions,
            notices,
            schedules,
            cutoffs,
            documents
        };
    }

    /**
     * 4. COUNSELLING PROCESSES
     */
    async getCounsellingProcesses(filters = {}) {
        let sql = `
            SELECT cp.*, ca.name as authority_name, ca.official_website, ca.state as authority_state
            FROM counselling_processes cp
            JOIN counselling_authorities ca ON cp.authority_code = ca.code
            WHERE CAST(cp.is_active AS INTEGER) = 1
        `;
        const params = [];

        if (filters.stream && filters.stream !== 'all') {
            sql += ' AND LOWER(cp.stream) = LOWER(?)';
            params.push(filters.stream);
        }
        if (filters.authority_code) {
            sql += ' AND UPPER(cp.authority_code) = UPPER(?)';
            params.push(filters.authority_code);
        }
        if (filters.quota_type) {
            sql += ' AND cp.quota_type LIKE ?';
            params.push(`%${filters.quota_type}%`);
        }

        sql += ' ORDER BY cp.stream ASC, cp.authority_code ASC';
        return await all(sql, params);
    }

    /**
     * 5. ROUND SCHEDULES WITH REVISION DETECTION
     */
    async getSchedules(filters = {}) {
        let sql = `
            SELECT cs.*, ca.name as authority_name, ca.stream, ca.state as authority_state, ca.level
            FROM counselling_schedules cs
            LEFT JOIN counselling_authorities ca ON cs.authority_code = ca.code
            WHERE 1=1
        `;
        const params = [];

        if (filters.authority_code && filters.authority_code !== 'all') {
            sql += ' AND UPPER(cs.authority_code) = UPPER(?)';
            params.push(filters.authority_code);
        }
        if (filters.stream && filters.stream !== 'all') {
            sql += ' AND LOWER(ca.stream) = LOWER(?)';
            params.push(filters.stream);
        }
        if (filters.state && filters.state !== 'all') {
            sql += ' AND (LOWER(ca.state) = LOWER(?) OR LOWER(ca.state) = "central")';
            params.push(filters.state);
        }
        if (filters.round_number) {
            sql += ' AND cs.round_number = ?';
            params.push(Number(filters.round_number));
        }
        if (filters.is_revised !== undefined) {
            sql += ' AND cs.is_revised = ?';
            params.push(Number(filters.is_revised));
        }

        sql += ' ORDER BY cs.is_revised DESC, cs.start_time ASC';
        return await all(sql, params);
    }

    /**
     * 6. OFFICIAL NOTICES, CIRCULARS & RULEBOOKS
     */
    async getNotices(filters = {}) {
        let sql = `
            SELECT cn.*, ca.name as authority_name, ca.stream, ca.state as authority_state
            FROM counselling_notifications cn
            LEFT JOIN counselling_authorities ca ON cn.authority_code = ca.code
            WHERE cn.verification_status = 'verified'
        `;
        const params = [];

        if (filters.authority_code && filters.authority_code !== 'all') {
            sql += ' AND UPPER(cn.authority_code) = UPPER(?)';
            params.push(filters.authority_code);
        }
        if (filters.stream && filters.stream !== 'all') {
            sql += ' AND LOWER(ca.stream) = LOWER(?)';
            params.push(filters.stream);
        }
        if (filters.category && filters.category !== 'all') {
            sql += ' AND cn.category = ?';
            params.push(filters.category);
        }
        if (filters.academic_year) {
            sql += ' AND cn.academic_year = ?';
            params.push(Number(filters.academic_year));
        }

        sql += ' ORDER BY cn.is_revised_schedule DESC, cn.notice_date DESC LIMIT ?';
        params.push(Number(filters.limit || 50));
        return await all(sql, params);
    }

    /**
     * 7. HISTORICAL CUTOFFS - STRICT ISOLATION BY QUOTA & AUTHORITY
     * Note: NEVER combines 15% All India Quota and 85% State Quota!
     */
    async getCutoffs(filters = {}) {
        let sql = `
            SELECT cc.*, ca.name as authority_name, ca.stream, ca.state as authority_state
            FROM counselling_cutoffs cc
            LEFT JOIN counselling_authorities ca ON cc.authority_code = ca.code
            WHERE 1=1
        `;
        const params = [];

        if (filters.authority_code && filters.authority_code !== 'all') {
            sql += ' AND UPPER(cc.authority_code) = UPPER(?)';
            params.push(filters.authority_code);
        }
        if (filters.exam_code && filters.exam_code !== 'all') {
            sql += ' AND UPPER(cc.exam_code) = UPPER(?)';
            params.push(filters.exam_code);
        }
        if (filters.academic_year) {
            sql += ' AND cc.academic_year = ?';
            params.push(Number(filters.academic_year));
        }
        if (filters.round_number) {
            sql += ' AND cc.round_number = ?';
            params.push(Number(filters.round_number));
        }
        if (filters.quota && filters.quota !== 'all') {
            sql += ' AND cc.quota = ?';
            params.push(filters.quota);
        }
        if (filters.category && filters.category !== 'all') {
            sql += ' AND cc.category = ?';
            params.push(filters.category);
        }
        if (filters.institution_name) {
            sql += ' AND cc.institution_name LIKE ?';
            params.push(`%${filters.institution_name}%`);
        }
        if (filters.course_name) {
            sql += ' AND cc.course_name LIKE ?';
            params.push(`%${filters.course_name}%`);
        }

        sql += ' ORDER BY cc.round_number ASC, cc.closing_rank ASC LIMIT ?';
        params.push(Number(filters.limit || 100));

        return await all(sql, params);
    }

    /**
     * 8. UNIVERSITY ADMISSIONS (CUET & INDEPENDENT PORTALS)
     */
    async getUniversities(filters = {}) {
        let sql = 'SELECT * FROM university_admissions WHERE 1=1';
        const params = [];

        if (filters.state && filters.state !== 'all') {
            sql += ' AND LOWER(state) = LOWER(?)';
            params.push(filters.state);
        }
        if (filters.university_type && filters.university_type !== 'all') {
            sql += ' AND LOWER(university_type) = LOWER(?)';
            params.push(filters.university_type);
        }
        if (filters.cuet_mode && filters.cuet_mode !== 'all') {
            sql += ' AND cuet_mode LIKE ?';
            params.push(`%${filters.cuet_mode}%`);
        }
        if (filters.search) {
            sql += ' AND (university_name LIKE ? OR university_code LIKE ?)';
            const term = `%${filters.search}%`;
            params.push(term, term);
        }

        sql += ' ORDER BY university_type ASC, university_name ASC';
        const rows = await all(sql, params);

        return rows.map(r => {
            let courses = [];
            let cuetReqs = {};
            try { courses = JSON.parse(r.courses_offered_json || '[]'); } catch (_) {}
            try { cuetReqs = JSON.parse(r.cuet_subject_requirements_json || '{}'); } catch (_) {}
            return {
                ...r,
                courses,
                cuetSubjectRequirements: cuetReqs
            };
        });
    }

    async getUniversityDetails(universityCode) {
        const u = await get('SELECT * FROM university_admissions WHERE university_code = ?', [universityCode.toUpperCase()]);
        if (!u) return null;

        let courses = [];
        let cuetReqs = {};
        try { courses = JSON.parse(u.courses_offered_json || '[]'); } catch (_) {}
        try { cuetReqs = JSON.parse(u.cuet_subject_requirements_json || '{}'); } catch (_) {}

        return {
            ...u,
            courses,
            cuetSubjectRequirements: cuetReqs
        };
    }

    /**
     * 9. OFFICIAL DOWNLOADABLE DOCUMENTS
     */
    async getOfficialDocuments(filters = {}) {
        let sql = 'SELECT * FROM official_documents WHERE 1=1';
        const params = [];

        if (filters.entity_code) {
            sql += ' AND UPPER(entity_code) = UPPER(?)';
            params.push(filters.entity_code);
        }
        if (filters.entity_type) {
            sql += ' AND entity_type = ?';
            params.push(filters.entity_type);
        }
        if (filters.academic_year) {
            sql += ' AND academic_year = ?';
            params.push(Number(filters.academic_year));
        }

        sql += ' ORDER BY published_date DESC, academic_year DESC';
        return await all(sql, params);
    }

    /**
     * 10. ADMISSION STAGE GUIDANCE (Educational distinctions)
     */
    getStageGuidance() {
        return {
            pipelineStages: [
                {
                    stageNumber: 1,
                    title: 'Entrance Examination Stage',
                    conductingBody: 'National Testing Agency (NTA) / State Entrance Board',
                    purpose: 'Application form submission, admit card release, examination attendance, answer key challenge, and final score/rank declaration.',
                    criticalNote: 'Securing an admit card or appearing in an exam does not guarantee counselling eligibility or college seat allocation.'
                },
                {
                    stageNumber: 2,
                    title: 'Score & Qualification Stage',
                    conductingBody: 'Conducting Body Examination Cell',
                    purpose: 'Percentile score normalization, Common Rank List (CRL), category ranks, and qualifying cutoffs (e.g. JEE Main score qualifying for JEE Advanced).',
                    criticalNote: 'Qualifying in JEE Main means eligibility to register for JEE Advanced or participate in JoSAA/CSAB. Qualifying in NEET UG gives eligibility for MCC and State Quota registration.'
                },
                {
                    stageNumber: 3,
                    title: 'Counselling Registration & Fee Payment',
                    conductingBody: 'Independent Counselling Authorities (JoSAA, CSAB, MCC, State Bodies, University Portals)',
                    purpose: 'Separate registration on the dedicated authority portal. Uploading 10th/12th marksheets, category certificates, state domicile proofs, and paying counselling fee.',
                    criticalNote: 'Registration must be done independently on EACH authority portal (e.g. JoSAA for NITs, UPTAC for UP, MCC for AIQ medical, UP NEET for UP medical).'
                },
                {
                    stageNumber: 4,
                    title: 'Choice Filling & Mock Allotments',
                    conductingBody: 'Counselling Portal Algorithm',
                    purpose: 'Entering college and branch preferences in prioritized order. Mock allotment rounds guide candidate choices before final locking.',
                    criticalNote: 'Always lock choices before the official deadline. Unlocked choices may auto-lock or be discarded depending on authority rules.'
                },
                {
                    stageNumber: 5,
                    title: 'Round-by-Round Seat Allotment',
                    conductingBody: 'Counselling Authority Allocation Engine',
                    purpose: 'System evaluates candidate rank, choices, reservation quota, and seat capacity. Candidates choose Freeze, Float, or Slide options.',
                    criticalNote: 'If a seat is allotted, paying the Seat Acceptance Fee (SAF) online within the given window is mandatory to retain the seat.'
                },
                {
                    stageNumber: 6,
                    title: 'Physical Reporting & Document Verification',
                    conductingBody: 'Allotted Institution Admission Desk',
                    purpose: 'In-person verification of original certificates, medical fitness certificates, anti-ragging affidavits, and balance college fee payment.',
                    criticalNote: 'Failure to physically report at the allotted campus before the deadline leads to permanent seat cancellation.'
                }
            ],
            criticalDistinctions: [
                {
                    comparison: 'JEE Main vs JoSAA',
                    rule: 'JEE Main is conducted by NTA to declare marks and ranks. JoSAA is an independent seat allocation authority that uses those ranks for 121 central institutes.'
                },
                {
                    comparison: 'JEE Advanced vs IIT Seat Allocation',
                    rule: 'JEE Advanced qualifies students for IITs. However, seat allocation is executed via JoSAA counselling choices.'
                },
                {
                    comparison: 'NEET UG vs MCC vs State Medical Quota',
                    rule: 'NEET UG provides the raw score and All India Rank. MCC counsels ONLY 15% All India Quota and Central/Deemed universities. 85% State Quota seats require registration on the respective state medical authority (e.g. UP DGME, KEA, DMER Maharashtra).'
                },
                {
                    comparison: 'CUET UG vs Central Universities',
                    rule: 'CUET UG is a standardized test. There is NO single central counselling. Candidates must independently register on DU CSAS, BHU Samarth, JNU, etc.'
                }
            ]
        };
    }
}

module.exports = new AdmissionCounsellingService();
