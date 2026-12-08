/**
 * MYCOLLEGIO - National & State-Level Admission and Counselling Initial Seed Data
 * Covers:
 * 1. 5 National Entrance Examinations (JEE Main, JEE Advanced, NEET UG, CUET UG, CUET PG)
 * 2. 3 National Centralized Counselling Bodies (JoSAA, CSAB, MCC)
 * 3. 16 State Engineering Counselling Authorities (UPTAC, CET Cell, KEA, TNEA, WBJEEB, TSCHE, APSCHE, REAP, HSTES, BCECEB, OJEE, ACPC, DTE MP, CEE Kerala, ASTU, PTU)
 * 4. 14 State Medical Counselling Authorities (85% State Quota: UP, MH, KA, TN, RJ, MP, BR, GJ, WB, TS, AP, KL, HR, PB)
 * 5. University Admission Portals (DU CSAS, BHU, JNU, Jamia, AU, AMU, AKTU, Anna Univ)
 * 6. Participating Institutions, Courses, Schedules, Notices, Seat Matrices, Documents, and Isolated Cutoffs
 */

async function seedNationalAdmissionsData(dbRun, dbGet) {
    console.log('[Seed] Initializing National & State-Level Admission and Counselling Database...');

    // 1. SEED ENTRANCE EXAMINATIONS
    const examCount = await dbGet('SELECT COUNT(*) as count FROM entrance_exams');
    if (examCount && examCount.count === 0) {
        const exams = [
            {
                exam_code: 'JEE_MAIN',
                name: 'Joint Entrance Examination (Main)',
                conducting_body: 'National Testing Agency (NTA)',
                category: 'Engineering',
                level: 'National',
                official_website: 'https://jeemain.nta.nic.in/',
                description: 'National entrance examination for admission to undergraduate engineering programs (B.Tech/B.Arch) across NITs, IIITs, and CFTIs, and qualifying examination for JEE Advanced.',
                frequency: 'Two Sessions (January & April)',
                mode: 'Computer Based Test (CBT)',
                scoring_system: 'NTA Percentile Score & Common Rank List (CRL)',
                qualifying_criteria: 'Top 2,50,000 candidates across all categories qualify for JEE Advanced.',
                participating_institutions_count: 121
            },
            {
                exam_code: 'JEE_ADVANCED',
                name: 'Joint Entrance Examination (Advanced)',
                conducting_body: 'IIT Joint Admission Board (JAB)',
                category: 'Engineering',
                level: 'National',
                official_website: 'https://jeeadv.ac.in/',
                description: 'Premier national examination conducted by rotating IITs for admission to undergraduate engineering and science programs across all 23 Indian Institutes of Technology (IITs).',
                frequency: 'Annual (May)',
                mode: 'Computer Based Test (CBT) - Paper 1 & Paper 2',
                scoring_system: 'Aggregate Marks & Category-Wise All India Ranks (AIR)',
                qualifying_criteria: 'Minimum percentage of marks in each subject and in aggregate per category.',
                participating_institutions_count: 23
            },
            {
                exam_code: 'NEET_UG',
                name: 'National Eligibility cum Entrance Test (UG)',
                conducting_body: 'National Testing Agency (NTA)',
                category: 'Medical',
                level: 'National',
                official_website: 'https://exams.nta.ac.in/NEET/',
                description: 'Single national entrance examination for admission to undergraduate medical (MBBS), dental (BDS), AYUSH, and veterinary programs across all government and private medical colleges in India.',
                frequency: 'Annual (First Sunday of May)',
                mode: 'Pen & Paper (OMR Based)',
                scoring_system: 'Total Marks (720), Percentile & All India Rank (AIR)',
                qualifying_criteria: '50th Percentile for General/EWS, 40th Percentile for OBC/SC/ST in NEET UG.',
                participating_institutions_count: 706
            },
            {
                exam_code: 'CUET_UG',
                name: 'Common University Entrance Test (UG)',
                conducting_body: 'National Testing Agency (NTA)',
                category: 'University UG',
                level: 'National',
                official_website: 'https://exams.nta.ac.in/CUET-UG/',
                description: 'Standardized national examination for admission into undergraduate programs across all Central Universities, participating State Universities, Deemed, and Private Universities.',
                frequency: 'Annual (May-June)',
                mode: 'Hybrid (Computer Based Test & OMR)',
                scoring_system: 'Normalized NTA Score & Percentile per Domain/Language/General Test',
                qualifying_criteria: 'University-specific and course-specific eligibility criteria and subject combinations.',
                participating_institutions_count: 250
            },
            {
                exam_code: 'CUET_PG',
                name: 'Common University Entrance Test (PG)',
                conducting_body: 'National Testing Agency (NTA)',
                category: 'University PG',
                level: 'National',
                official_website: 'https://exams.nta.ac.in/CUET-PG/',
                description: 'Single window opportunity for students seeking admission into Postgraduate programs (M.Tech, MCA, M.Sc, MA, MBA) across Central and participating universities.',
                frequency: 'Annual (March)',
                mode: 'Computer Based Test (CBT)',
                scoring_system: 'Total Scaled Marks & Subject-Wise Ranks',
                qualifying_criteria: 'Graduation in relevant discipline with minimum prescribed marks per university.',
                participating_institutions_count: 190
            }
        ];

        for (const ex of exams) {
            await dbRun(`
                INSERT INTO entrance_exams
                (exam_code, name, conducting_body, category, level, official_website, description, frequency, mode, scoring_system, qualifying_criteria, participating_institutions_count, is_active)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)
            `, [
                ex.exam_code, ex.name, ex.conducting_body, ex.category, ex.level,
                ex.official_website, ex.description, ex.frequency, ex.mode,
                ex.scoring_system, ex.qualifying_criteria, ex.participating_institutions_count
            ]);
        }
    }

    // 1B. SEED EXAM NOTIFICATIONS & SCHEDULES
    const examNoticesCount = await dbGet('SELECT COUNT(*) as count FROM exam_notifications');
    if (examNoticesCount && examNoticesCount.count === 0) {
        const notices = [
            {
                exam_code: 'JEE_MAIN',
                title: 'JEE (Main) 2026 Session 1 & 2 Notification & Application Dates',
                description: 'NTA invites online applications for JEE (Main) - 2026 for Paper 1 (B.E./B.Tech) and Paper 2 (B.Arch/B.Planning).',
                notice_date: '2025-11-01',
                category: 'registration',
                pdf_url: 'https://jeemain.nta.nic.in/document/jee-main-2026-notice.pdf',
                official_source_url: 'https://jeemain.nta.nic.in/',
                academic_year: 2026
            },
            {
                exam_code: 'JEE_MAIN',
                title: 'Admit Card Declaration & City Intimation Slip for Session 1',
                description: 'Candidates can download examination city advance intimation slip and admit cards using application number and date of birth.',
                notice_date: '2026-01-12',
                category: 'admit_card',
                pdf_url: 'https://jeemain.nta.nic.in/document/admit-card-session-1.pdf',
                official_source_url: 'https://jeemain.nta.nic.in/',
                academic_year: 2026
            },
            {
                exam_code: 'JEE_ADVANCED',
                title: 'JEE (Advanced) 2026 Official Information Brochure Released',
                description: 'IIT Joint Admission Board has released the syllabus, eligibility criteria, and examination schedule for JEE Advanced 2026.',
                notice_date: '2025-12-15',
                category: 'bulletin',
                pdf_url: 'https://jeeadv.ac.in/documents/brochure_2026.pdf',
                official_source_url: 'https://jeeadv.ac.in/',
                academic_year: 2026
            },
            {
                exam_code: 'NEET_UG',
                title: 'NTA NEET (UG) 2026 Public Notice and Online Registration Window',
                description: 'National Testing Agency announces schedule for National Eligibility cum Entrance Test (UG) 2026 for medical and dental admissions.',
                notice_date: '2026-02-09',
                category: 'registration',
                pdf_url: 'https://exams.nta.ac.in/NEET/document/neet-ug-2026-notice.pdf',
                official_source_url: 'https://exams.nta.ac.in/NEET/',
                academic_year: 2026
            },
            {
                exam_code: 'CUET_UG',
                title: 'CUET (UG) 2026 Decentralized University Admissions Information',
                description: 'Information bulletin on participating central universities, domain specific tests, and decentralized CSAS registration guidelines.',
                notice_date: '2026-02-27',
                category: 'bulletin',
                pdf_url: 'https://exams.nta.ac.in/CUET-UG/document/cuet-ug-2026-bulletin.pdf',
                official_source_url: 'https://exams.nta.ac.in/CUET-UG/',
                academic_year: 2026
            }
        ];

        for (const n of notices) {
            await dbRun(`
                INSERT INTO exam_notifications (exam_code, title, description, notice_date, category, pdf_url, official_source_url, academic_year, is_active)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE)
            `, [n.exam_code, n.title, n.description, n.notice_date, n.category, n.pdf_url, n.official_source_url, n.academic_year]);
        }
    }

    const examSchedCount = await dbGet('SELECT COUNT(*) as count FROM exam_schedules');
    if (examSchedCount && examSchedCount.count === 0) {
        const schedules = [
            {
                exam_code: 'JEE_MAIN',
                academic_year: 2026,
                session_name: 'Session 1',
                event_name: 'JEE Main 2026 Session 1 Registration Window',
                start_date: '2025-11-01T10:00:00Z',
                end_date: '2025-11-30T23:50:00Z',
                is_revised: 0,
                official_source_url: 'https://jeemain.nta.nic.in/'
            },
            {
                exam_code: 'JEE_MAIN',
                academic_year: 2026,
                session_name: 'Session 1',
                event_name: 'JEE Main 2026 Session 1 Computer Based Examination',
                start_date: '2026-01-22T09:00:00Z',
                end_date: '2026-01-31T18:00:00Z',
                is_revised: 0,
                official_source_url: 'https://jeemain.nta.nic.in/'
            },
            {
                exam_code: 'JEE_ADVANCED',
                academic_year: 2026,
                session_name: 'Annual',
                event_name: 'JEE Advanced 2026 Online Registration for Qualified Candidates',
                start_date: '2026-04-25T10:00:00Z',
                end_date: '2026-05-05T17:00:00Z',
                is_revised: 0,
                official_source_url: 'https://jeeadv.ac.in/'
            },
            {
                exam_code: 'NEET_UG',
                academic_year: 2026,
                session_name: 'Annual',
                event_name: 'NEET UG 2026 Pen & Paper Examination',
                start_date: '2026-05-03T14:00:00Z',
                end_date: '2026-05-03T17:20:00Z',
                is_revised: 0,
                official_source_url: 'https://exams.nta.ac.in/NEET/'
            }
        ];

        for (const s of schedules) {
            await dbRun(`
                INSERT INTO exam_schedules (exam_code, academic_year, session_name, event_name, start_date, end_date, is_revised, official_source_url)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [s.exam_code, s.academic_year, s.session_name, s.event_name, s.start_date, s.end_date, Boolean(s.is_revised), s.official_source_url]);
        }
    }

    // 2. SEED NATIONAL & STATE COUNSELLING AUTHORITIES
    const authList = [
        // National Centralized Authorities
        {
            code: 'JoSAA',
            name: 'Joint Seat Allocation Authority',
            description: 'Centralized counselling authority managing joint seat allocation for 23 IITs, 32 NITs, 26 IIITs, and 40 GFTIs based on JEE Advanced and JEE Main ranks.',
            official_website: 'https://josaa.nic.in',
            state: 'Central',
            stream: 'Engineering',
            level: 'National',
            quota_scope: 'All India Quota (100% IITs, 50% OS / 50% HS NITs)',
            exam_codes: JSON.stringify(['JEE_MAIN', 'JEE_ADVANCED']),
            participating_inst_count: 121,
            contact_helpline: '044-22578200'
        },
        {
            code: 'CSAB',
            name: 'Central Seat Allocation Board',
            description: 'Coordinates special and supernumerary rounds for vacant seats across the NIT+ System (NITs, IIITs, IIEST, GFTIs) following JoSAA completion.',
            official_website: 'https://csab.nic.in',
            state: 'Central',
            stream: 'Engineering',
            level: 'National',
            quota_scope: 'All India Quota Special Rounds',
            exam_codes: JSON.stringify(['JEE_MAIN']),
            participating_inst_count: 98,
            contact_helpline: '0471-2598370'
        },
        {
            code: 'MCC',
            name: 'Medical Counselling Committee (DGHS)',
            description: 'Conducts 15% All India Quota, 100% Deemed/Central Universities, AIIMS, JIPMER, and ESIC seats counselling for MBBS/BDS/B.Sc Nursing based on NEET UG.',
            official_website: 'https://mcc.nic.in',
            state: 'Central',
            stream: 'Medical',
            level: 'National',
            quota_scope: '15% All India Quota & 100% Central/Deemed/AIIMS/JIPMER',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 706,
            contact_helpline: '1800-102-7637'
        },

        // 16 State Engineering Counselling Authorities
        {
            code: 'UPTAC',
            name: 'Uttar Pradesh Technical Admission Counselling',
            description: 'AKTU-managed state engineering counselling for government and private colleges across Uttar Pradesh using JEE Main ranks.',
            official_website: 'https://uptac.admissions.nic.in/',
            state: 'Uttar Pradesh',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '85% State Quota & 15% All India Quota',
            exam_codes: JSON.stringify(['JEE_MAIN']),
            participating_inst_count: 245,
            contact_helpline: '1800-180-0161'
        },
        {
            code: 'MHT_CET_CELL',
            name: 'State Common Entrance Test Cell Maharashtra',
            description: 'Centralized Admission Process (CAP) for B.E./B.Tech engineering admissions across government and un-aided private colleges in Maharashtra.',
            official_website: 'https://cetcell.mahacet.org/',
            state: 'Maharashtra',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '85% Maharashtra State Quota & 15% All India Quota (JEE Main)',
            exam_codes: JSON.stringify(['MHT_CET', 'JEE_MAIN']),
            participating_inst_count: 340,
            contact_helpline: '022-22016159'
        },
        {
            code: 'KEA_KCET',
            name: 'Karnataka Examination Authority (KCET)',
            description: 'State statutory authority for undergraduate professional engineering admissions in Karnataka government, aided, and private universities.',
            official_website: 'https://cetonline.karnataka.gov.in/kea/',
            state: 'Karnataka',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '100% Karnataka Quota (Govt Seats) & SNQ Seats',
            exam_codes: JSON.stringify(['KCET', 'COMEDK']),
            participating_inst_count: 215,
            contact_helpline: '080-23460460'
        },
        {
            code: 'TNEA',
            name: 'Tamil Nadu Engineering Admissions',
            description: 'Single-window counselling conducted by Directorate of Technical Education for Anna University and affiliated engineering colleges.',
            official_website: 'https://www.tneaonline.org/',
            state: 'Tamil Nadu',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '100% Tamil Nadu State Quota (Normalized +2 Cutoff)',
            exam_codes: JSON.stringify(['CLASS_12_BOARD']),
            participating_inst_count: 440,
            contact_helpline: '044-22351014'
        },
        {
            code: 'WBJEEB',
            name: 'West Bengal Joint Entrance Examinations Board',
            description: 'Centralized e-counselling for undergraduate engineering and pharmacy admissions across Jadavpur University, Calcutta University, and state colleges.',
            official_website: 'https://wbjeeb.nic.in/',
            state: 'West Bengal',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '90% Home State & 10% JEE Main Quota',
            exam_codes: JSON.stringify(['WBJEE', 'JEE_MAIN']),
            participating_inst_count: 118,
            contact_helpline: '1800-102-3781'
        },
        {
            code: 'TSCHE',
            name: 'Telangana State Council of Higher Education (TG EAPCET)',
            description: 'Web-based counselling for B.Tech programs in JNTU Hyderabad, Osmania University, and affiliated engineering institutes in Telangana.',
            official_website: 'https://www.tsche.ac.in/',
            state: 'Telangana',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '85% Local Area Quota & 15% Unreserved Quota',
            exam_codes: JSON.stringify(['TG_EAPCET']),
            participating_inst_count: 175,
            contact_helpline: '040-23120160'
        },
        {
            code: 'APSCHE',
            name: 'Andhra Pradesh State Council of Higher Education (AP EAPCET)',
            description: 'State engineering web counselling across Andhra University, JNTUK, JNTUA, and private engineering institutions in Andhra Pradesh.',
            official_website: 'https://apsche.ap.gov.in/',
            state: 'Andhra Pradesh',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '85% Andhra Local Quota & 15% Statewide Unreserved',
            exam_codes: JSON.stringify(['AP_EAPCET']),
            participating_inst_count: 220,
            contact_helpline: '0863-2340356'
        },
        {
            code: 'REAP',
            name: 'Rajasthan Engineering Admission Process',
            description: 'DTE Rajasthan single-window admission process for RTU Kota, MBM Jodhpur, and Rajasthan engineering colleges based on JEE Main and Class 12th.',
            official_website: 'https://dte.rajasthan.gov.in/',
            state: 'Rajasthan',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '85% Rajasthan Domicile & 15% Outside Rajasthan Quota',
            exam_codes: JSON.stringify(['JEE_MAIN', 'CLASS_12_BOARD']),
            participating_inst_count: 95,
            contact_helpline: '0141-2702758'
        },
        {
            code: 'HSTES',
            name: 'Haryana State Technical Education Society',
            description: 'Online off-campus counselling for B.Tech in YMCA Faridabad, DCRUST Murthal, Kurukshetra University, and Haryana engineering institutions based on JEE Main CRL.',
            official_website: 'https://hstes.org.in/',
            state: 'Haryana',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '85% Haryana State Quota & 15% All India Quota',
            exam_codes: JSON.stringify(['JEE_MAIN']),
            participating_inst_count: 88,
            contact_helpline: '1800-180-5522'
        },
        {
            code: 'BCECEB_ENG',
            name: 'Bihar Combined Entrance Competitive Examination Board (UGEAC)',
            description: 'Under Graduate Engineering Admission Counselling (UGEAC) for 38 Government Engineering Colleges of Bihar using JEE Main percentile.',
            official_website: 'https://bceceboard.bihar.gov.in/',
            state: 'Bihar',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '100% Bihar State Resident Quota',
            exam_codes: JSON.stringify(['JEE_MAIN']),
            participating_inst_count: 38,
            contact_helpline: '0612-2220230'
        },
        {
            code: 'OJEE',
            name: 'Odisha Joint Entrance Examination Committee',
            description: 'Centralized web counselling for OUTR Bhubaneswar, VSSUT Burla, and government/private colleges of Odisha based on JEE Main & OJEE ranks.',
            official_website: 'https://ojee.nic.in/',
            state: 'Odisha',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '85% Odisha State Quota & 15% All India Quota',
            exam_codes: JSON.stringify(['JEE_MAIN', 'OJEE']),
            participating_inst_count: 82,
            contact_helpline: '0674-2382101'
        },
        {
            code: 'ACPC',
            name: 'Admission Committee for Professional Courses Gujarat',
            description: 'State centralized admissions for LD College of Engineering, VGEC, and Gujarat government and grant-in-aid colleges based on GUJCET and JEE Main.',
            official_website: 'https://acpc.gujarat.gov.in/',
            state: 'Gujarat',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '95% Gujarat State Quota & 5% All India Quota',
            exam_codes: JSON.stringify(['GUJCET', 'JEE_MAIN']),
            participating_inst_count: 135,
            contact_helpline: '079-26566000'
        },
        {
            code: 'DTE_MP',
            name: 'Directorate of Technical Education Madhya Pradesh',
            description: 'Online counselling for SGSITS Indore, IET DAVV, JEC Jabalpur, and MP state institutions conducted by MP Online based on JEE Main CRL.',
            official_website: 'https://dte.mponline.gov.in/',
            state: 'Madhya Pradesh',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '90% MP Domicile & 10% All India Quota',
            exam_codes: JSON.stringify(['JEE_MAIN']),
            participating_inst_count: 148,
            contact_helpline: '0755-6720200'
        },
        {
            code: 'CEE_KEAM',
            name: 'Commissioner for Entrance Examinations Kerala (KEAM)',
            description: 'Single-window seat allotment for College of Engineering Trivandrum (CET), GEC Thrissur, and Kerala government/aided engineering colleges.',
            official_website: 'https://cee.kerala.gov.in/',
            state: 'Kerala',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '100% Kerala State Resident Quota',
            exam_codes: JSON.stringify(['KEAM']),
            participating_inst_count: 142,
            contact_helpline: '0471-2335523'
        },
        {
            code: 'ASTU',
            name: 'Assam Science and Technology University & DTE Assam',
            description: 'Assam Common Entrance Examination (CEE) counselling for Assam Engineering College (AEC), Jorhat Engineering College (JEC), and state institutions.',
            official_website: 'https://astu.ac.in/',
            state: 'Assam',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '100% Assam State Domicile Quota',
            exam_codes: JSON.stringify(['ASSAM_CEE', 'JEE_MAIN']),
            participating_inst_count: 24,
            contact_helpline: '0361-2732002'
        },
        {
            code: 'PTU',
            name: 'I.K. Gujral Punjab Technical University (IKGPTU)',
            description: 'Centralized online counselling for PTU campuses, GNDEC Ludhiana, and engineering colleges across Punjab based on JEE Main ranks.',
            official_website: 'https://ptu.ac.in/',
            state: 'Punjab',
            stream: 'Engineering',
            level: 'State',
            quota_scope: '85% Punjab Domicile & 15% Other States Quota',
            exam_codes: JSON.stringify(['JEE_MAIN']),
            participating_inst_count: 76,
            contact_helpline: '01822-282500'
        },

        // 14 State Medical Counselling Authorities (85% State Quota NEET UG)
        {
            code: 'DGME_UP',
            name: 'Directorate of Medical Education and Training Uttar Pradesh',
            description: 'UP NEET UG State Counselling for 85% state quota MBBS/BDS seats in KGMU, RMLIMS, GSVM, and government/private medical colleges of UP.',
            official_website: 'https://upneet.gov.in/',
            state: 'Uttar Pradesh',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% UP State Quota (MBBS/BDS)',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 68,
            contact_helpline: '0522-2615438'
        },
        {
            code: 'DMER_MH',
            name: 'State CET Cell & Directorate of Medical Education Maharashtra',
            description: 'Maharashtra NEET UG Counselling for Grant Medical College, BJMC Pune, and all government/corporation/private medical colleges of Maharashtra.',
            official_website: 'https://medical2024.mahacet.org/',
            state: 'Maharashtra',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% Maharashtra State Quota',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 62,
            contact_helpline: '022-22016159'
        },
        {
            code: 'KEA_MED',
            name: 'Karnataka Examination Authority (UG NEET Medical)',
            description: 'Karnataka State Quota 85% & Institutional Quota counselling for BMCRI Bangalore, Mysore Medical College, and premier private medical colleges.',
            official_website: 'https://cetonline.karnataka.gov.in/kea/',
            state: 'Karnataka',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% Karnataka Quota & Open Private Seats',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 68,
            contact_helpline: '080-23460460'
        },
        {
            code: 'TN_MEDICAL',
            name: 'Selection Committee Directorate of Medical Education Tamil Nadu',
            description: 'Tamil Nadu State Quota counselling for Madras Medical College (MMC), Stanley Medical College, and Tamil Nadu government/self-financing colleges.',
            official_website: 'https://tnmedicalselection.net/',
            state: 'Tamil Nadu',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% Tamil Nadu State Quota & 7.5% Govt School Quota',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 52,
            contact_helpline: '044-28361674'
        },
        {
            code: 'RUHS_MED',
            name: 'Rajasthan Medical & Dental Counselling Board (RUHS)',
            description: 'Rajasthan State Quota counselling for SMS Medical College Jaipur, SNMC Jodhpur, and government/private medical colleges across Rajasthan.',
            official_website: 'https://rajugneet2024.com/',
            state: 'Rajasthan',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% Rajasthan Domicile Quota',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 36,
            contact_helpline: '0141-2795527'
        },
        {
            code: 'DME_MP',
            name: 'Department of Medical Education Madhya Pradesh',
            description: 'MP State NEET UG Counselling for MGM Indore, Gandhi Medical College Bhopal, and MP government/private medical colleges.',
            official_website: 'https://dme.mponline.gov.in/',
            state: 'Madhya Pradesh',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% MP State Domicile Quota',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 28,
            contact_helpline: '0755-2550147'
        },
        {
            code: 'BCECEB_UGMAC',
            name: 'Bihar Combined Entrance Competitive Examination Board (UGMAC)',
            description: 'Under Graduate Medical Admission Counselling (UGMAC) for PMCH Patna, NMCH, DMCH, and Bihar medical colleges.',
            official_website: 'https://bceceboard.bihar.gov.in/',
            state: 'Bihar',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% Bihar State Quota',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 22,
            contact_helpline: '0612-2220230'
        },
        {
            code: 'ACPUGMEC',
            name: 'Admission Committee for Professional UG Medical Courses Gujarat',
            description: 'Gujarat State NEET counselling for BJ Medical College Ahmedabad, Baroda Medical College, and GMERS medical colleges.',
            official_website: 'https://medadmgujarat.org/',
            state: 'Gujarat',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% Gujarat Domicile Quota',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 38,
            contact_helpline: '079-26309838'
        },
        {
            code: 'WBMCC',
            name: 'West Bengal Medical Counselling Committee',
            description: 'Department of Health & Family Welfare counselling for Medical College Kolkata, IPGMER, and West Bengal state quota medical seats.',
            official_website: 'https://wbmcc.nic.in/',
            state: 'West Bengal',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% West Bengal State Quota',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 34,
            contact_helpline: '033-23576000'
        },
        {
            code: 'KNRUHS',
            name: 'Kaloji Narayana Rao University of Health Sciences Telangana',
            description: 'Telangana State Quota and Competent Authority Quota MBBS/BDS counselling for Osmania Medical College, Gandhi Medical College, and state colleges.',
            official_website: 'https://knruhs.telangana.gov.in/',
            state: 'Telangana',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% Telangana Local Quota (Competent Authority)',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 42,
            contact_helpline: '0870-2454555'
        },
        {
            code: 'DrYSRUHS',
            name: 'Dr. YSR University of Health Sciences Andhra Pradesh',
            description: 'Andhra Pradesh State Quota medical counselling for Andhra Medical College Visakhapatnam, Guntur Medical College, and state institutions.',
            official_website: 'https://drysr.uhsap.in/',
            state: 'Andhra Pradesh',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% Andhra Pradesh Local Area Quota',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 35,
            contact_helpline: '0866-2451278'
        },
        {
            code: 'CEE_MED_KL',
            name: 'Commissioner for Entrance Examinations Kerala (Medical)',
            description: 'Kerala State Quota 85% counselling for Government Medical College Thiruvananthapuram, Kozhikode, and Kerala private medical institutions.',
            official_website: 'https://cee.kerala.gov.in/',
            state: 'Kerala',
            stream: 'Medical',
            level: 'State',
            quota_scope: '100% Kerala State Resident Quota (85% State Quota)',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 32,
            contact_helpline: '0471-2335523'
        },
        {
            code: 'DMER_HR',
            name: 'Directorate of Medical Education and Research Haryana',
            description: 'Haryana State Quota counselling for PGIMS Rohtak, BPS Khanpur Kalan, and government/private medical colleges across Haryana.',
            official_website: 'https://dmer.haryana.gov.in/',
            state: 'Haryana',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% Haryana Domicile Quota',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 14,
            contact_helpline: '0172-2584593'
        },
        {
            code: 'BFUHS',
            name: 'Baba Farid University of Health Sciences Punjab',
            description: 'Punjab State NEET UG Counselling for Government Medical College Patiala, Amritsar, and private medical/dental colleges in Punjab.',
            official_website: 'https://bfuhs.ac.in/',
            state: 'Punjab',
            stream: 'Medical',
            level: 'State',
            quota_scope: '85% Punjab Resident Quota',
            exam_codes: JSON.stringify(['NEET_UG']),
            participating_inst_count: 18,
            contact_helpline: '01639-256232'
        }
    ];

    for (const a of authList) {
        await dbRun(`
            INSERT INTO counselling_authorities (code, name, description, official_website, state, stream, level, quota_scope, exam_codes, participating_inst_count, contact_helpline, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, true)
            ON CONFLICT(code) DO UPDATE SET
                state = excluded.state,
                stream = excluded.stream,
                level = excluded.level,
                quota_scope = excluded.quota_scope,
                exam_codes = excluded.exam_codes,
                participating_inst_count = excluded.participating_inst_count,
                contact_helpline = excluded.contact_helpline
        `, [
            a.code, a.name, a.description, a.official_website, a.state,
            a.stream, a.level, a.quota_scope, a.exam_codes, a.participating_inst_count, a.contact_helpline
        ]);
    }

    // 3. SEED UNIVERSITY ADMISSIONS REGISTRY (CUET & TOP UNIVERSITIES)
    const univCount = await dbGet('SELECT COUNT(*) as count FROM university_admissions');
    if (univCount && univCount.count === 0) {
        const universities = [
            {
                university_code: 'DU',
                university_name: 'University of Delhi',
                state: 'Delhi',
                university_type: 'Central University',
                official_website: 'https://www.du.ac.in/',
                admission_portal_url: 'https://ugadmission.uod.ac.in/',
                cuet_mode: 'CUET UG',
                courses_offered_json: JSON.stringify(['B.A. (Hons)', 'B.Sc. (Hons)', 'B.Com. (Hons)', 'B.Tech IT & Mathematical Innovation', 'BMS', 'BBA FIA']),
                cuet_subject_requirements_json: JSON.stringify({
                    'B.Sc. (Hons) Computer Science': 'Any one language from List A + Mathematics + Any two subjects from List B',
                    'B.Com. (Hons)': 'Any one language from List A + Mathematics/Accountancy + Any two subjects from List B',
                    'B.A. (Hons) Economics': 'Any one language from List A + Mathematics + Any two subjects from List B'
                }),
                eligibility_criteria: 'Passed Class 12 with valid CUET score matching program-specific domain combination.',
                application_deadline: '2026-07-20T23:59:59Z',
                merit_list_status: 'CSAS Phase 2 Choice Preference Active',
                counselling_mode: 'Decentralized Common Seat Allocation System (CSAS)',
                fee_structure_summary: '₹14,000 - ₹35,000 per annum depending on constituent college.'
            },
            {
                university_code: 'BHU',
                university_name: 'Banaras Hindu University',
                state: 'Uttar Pradesh',
                university_type: 'Central University',
                official_website: 'https://www.bhu.ac.in/',
                admission_portal_url: 'https://bhuonline.in/',
                cuet_mode: 'CUET UG',
                courses_offered_json: JSON.stringify(['B.A. Arts', 'B.A. Social Sciences', 'B.Sc. Maths Group', 'B.Sc. Bio Group', 'B.Com.', 'B.Sc. Agriculture']),
                cuet_subject_requirements_json: JSON.stringify({
                    'B.Sc. (Hons) Maths': 'Section IA (Language) + Section II (Physics, Chemistry, Mathematics)',
                    'B.Sc. (Hons) Agriculture': 'Physics + Chemistry + (Maths/Biology/Agriculture)'
                }),
                eligibility_criteria: '50% marks in 10+2 with relevant science/arts subjects and CUET qualifying percentile.',
                application_deadline: '2026-07-25T23:59:59Z',
                merit_list_status: 'Registration Open on BHU Samarth Portal',
                counselling_mode: 'Decentralized BHU Samarth Counselling Portal',
                fee_structure_summary: '₹4,500 - ₹12,000 per year; residential hostels available.'
            },
            {
                university_code: 'JNU',
                university_name: 'Jawaharlal Nehru University',
                state: 'Delhi',
                university_type: 'Central University',
                official_website: 'https://www.jnu.ac.in/',
                admission_portal_url: 'https://www.jnu.ac.in/admissions',
                cuet_mode: 'CUET UG',
                courses_offered_json: JSON.stringify(['B.A. (Hons) Foreign Languages (German, French, Spanish, Japanese, Korean, Arabic, Persian, Russian)', 'Certificate of Proficiency', 'Dual Degree B.Tech/M.Tech (via JoSAA)']),
                cuet_subject_requirements_json: JSON.stringify({
                    'B.A. (Hons) Foreign Languages': 'Section IA (English Test) + Section III (General Test)'
                }),
                eligibility_criteria: 'Senior School Certificate (10+2) with minimum 45% marks and valid CUET score.',
                application_deadline: '2026-07-15T23:59:59Z',
                merit_list_status: 'First Allotment List Announced',
                counselling_mode: 'JNU Admission E-Portal',
                fee_structure_summary: '₹300 - ₹1,200 per annum (heavily subsidized national research university).'
            },
            {
                university_code: 'JMI',
                university_name: 'Jamia Millia Islamia',
                state: 'Delhi',
                university_type: 'Central University',
                official_website: 'https://jmi.ac.in/',
                admission_portal_url: 'https://jmicoe.in/',
                cuet_mode: 'CUET UG',
                courses_offered_json: JSON.stringify(['B.A. (Hons) History', 'B.Sc. Biotechnology', 'B.A. (Hons) Economics', 'B.Voc Solar Energy', 'B.Tech (via JEE Main)']),
                cuet_subject_requirements_json: JSON.stringify({
                    'B.Sc. Biotechnology': 'Biology/Biotechnology/Biochemistry domain in CUET UG',
                    'B.A. (Hons) History': 'History domain subject in CUET UG'
                }),
                eligibility_criteria: '10+2 with 50% aggregate in required subjects plus registration on JMI admission portal.',
                application_deadline: '2026-07-10T23:59:59Z',
                merit_list_status: 'Round 2 Document Verification Ongoing',
                counselling_mode: 'Controller of Examinations Portal (jmicoe.in)',
                fee_structure_summary: '₹7,200 - ₹18,000 per annum.'
            },
            {
                university_code: 'AU',
                university_name: 'University of Allahabad',
                state: 'Uttar Pradesh',
                university_type: 'Central University',
                official_website: 'https://allduniv.ac.in/',
                admission_portal_url: 'https://aupravesh2026.cbtexam.in/',
                cuet_mode: 'CUET UG',
                courses_offered_json: JSON.stringify(['B.A.', 'B.Sc. Maths', 'B.Sc. Bio', 'B.Com.', 'B.A. LL.B. (Hons)', 'B.Tech']),
                cuet_subject_requirements_json: JSON.stringify({
                    'B.A. LL.B. (Hons)': 'Language (Hindi/English) + Legal Studies + General Test',
                    'B.Com.': 'Language + Commerce/Accountancy + General Test'
                }),
                eligibility_criteria: 'Intermediate (10+2) examination passed with relevant domain scores.',
                application_deadline: '2026-07-28T23:59:59Z',
                merit_list_status: 'Cutoff Marks Declared for Phase 1',
                counselling_mode: 'AU Pravesh Online Counselling Desk',
                fee_structure_summary: '₹4,000 - ₹15,000 per year.'
            },
            {
                university_code: 'AMU',
                university_name: 'Aligarh Muslim University',
                state: 'Uttar Pradesh',
                university_type: 'Central University',
                official_website: 'https://www.amu.ac.in/',
                admission_portal_url: 'https://amucontrollerexams.com/',
                cuet_mode: 'CUET UG',
                courses_offered_json: JSON.stringify(['B.Voc.', 'B.A. (Hons) Hindi/Sanskrit/Persian', 'B.Sc. (Hons) Community Science', 'B.Tech (via AMUEEE)']),
                cuet_subject_requirements_json: JSON.stringify({
                    'B.A. (Hons) Language Programs': 'English Language Test + General Test in CUET UG'
                }),
                eligibility_criteria: 'Senior Secondary School Certificate with 50% marks in aggregate.',
                application_deadline: '2026-07-18T23:59:59Z',
                merit_list_status: 'Counselling Schedule Published',
                counselling_mode: 'AMU Controller of Examinations Web Portal',
                fee_structure_summary: '₹8,000 - ₹22,000 per year.'
            },
            {
                university_code: 'AKTU',
                university_name: 'Dr. A.P.J. Abdul Kalam Technical University',
                state: 'Uttar Pradesh',
                university_type: 'State University',
                official_website: 'https://aktu.ac.in/',
                admission_portal_url: 'https://uptac.admissions.nic.in/',
                cuet_mode: 'CUET UG',
                courses_offered_json: JSON.stringify(['BCA', 'BBA', 'B.Pharm', 'B.Arch', 'B.Tech (via JEE Main UPTAC)']),
                cuet_subject_requirements_json: JSON.stringify({
                    'BCA': 'Section IA (English/Hindi) + Mathematics + General Test',
                    'B.Pharm': 'Physics + Chemistry + (Biology/Mathematics)'
                }),
                eligibility_criteria: '45% marks in 10+2 (40% for reserved category) with CUET domain scores.',
                application_deadline: '2026-07-30T23:59:59Z',
                merit_list_status: 'Choice Filling Open via UPTAC',
                counselling_mode: 'Centralized UPTAC Admission Portal',
                fee_structure_summary: '₹55,000 - ₹1,20,000 per annum depending on college.'
            },
            {
                university_code: 'ANNA_UNIV',
                university_name: 'Anna University Chennai',
                state: 'Tamil Nadu',
                university_type: 'State University',
                official_website: 'https://www.annauniv.edu/',
                admission_portal_url: 'https://www.tneaonline.org/',
                cuet_mode: 'Own Entrance / Direct',
                courses_offered_json: JSON.stringify(['B.E. Computer Science', 'B.Tech Artificial Intelligence', 'B.E. Mechanical', 'B.Tech Chemical', 'M.Tech']),
                cuet_subject_requirements_json: JSON.stringify({
                    'B.E. Programs': 'Maths, Physics, Chemistry aggregate normalized to 200 marks scale'
                }),
                eligibility_criteria: 'Tamil Nadu +2 Board aggregate with community reservation criteria.',
                application_deadline: '2026-06-25T23:59:59Z',
                merit_list_status: 'Rank List Published on TNEA Portal',
                counselling_mode: 'TNEA Single Window Online Counselling',
                fee_structure_summary: '₹35,000 - ₹50,000 per year at CEG and MIT campuses.'
            }
        ];

        for (const u of universities) {
            await dbRun(`
                INSERT INTO university_admissions
                (university_code, university_name, state, university_type, official_website, admission_portal_url, cuet_mode, courses_offered_json, cuet_subject_requirements_json, eligibility_criteria, application_deadline, merit_list_status, counselling_mode, fee_structure_summary)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                u.university_code, u.university_name, u.state, u.university_type,
                u.official_website, u.admission_portal_url, u.cuet_mode,
                u.courses_offered_json, u.cuet_subject_requirements_json,
                u.eligibility_criteria, u.application_deadline, u.merit_list_status,
                u.counselling_mode, u.fee_structure_summary
            ]);
        }
    }

    // 4. SEED COUNSELLING PROCESSES
    const procCount = await dbGet('SELECT COUNT(*) as count FROM counselling_processes');
    if (procCount && procCount.count === 0) {
        const processes = [
            {
                authority_code: 'JoSAA',
                process_code: 'JOSAA_ENG_2026',
                title: 'Joint Seat Allocation Process 2026 for IITs & NIT+ System',
                stream: 'Engineering',
                quota_type: 'All India Quota & Home State Quota',
                exam_codes: JSON.stringify(['JEE_MAIN', 'JEE_ADVANCED']),
                rounds_count: 6,
                choice_filling_rules: 'Candidates can fill unlimited choices of institutes and academic programs. Single lock applies. Mock allocations declared in two phases.',
                seat_allotment_rules: 'Merit-based allotment considering category rank, gender pool, choice preference order, and state of eligibility.',
                reporting_rules: 'Mandatory online document upload, seat acceptance fee payment, and response to query by verifying officer.',
                stray_vacancy_rules: 'No stray vacancy round for IITs. Vacant NIT+ seats transferred to CSAB special rounds.',
                official_portal_url: 'https://josaa.nic.in',
                academic_year: 2026
            },
            {
                authority_code: 'CSAB',
                process_code: 'CSAB_SPECIAL_2026',
                title: 'CSAB 2026 Special Rounds for NITs, IIITs & GFTIs',
                stream: 'Engineering',
                quota_type: 'All India Quota Special Vacancy',
                exam_codes: JSON.stringify(['JEE_MAIN']),
                rounds_count: 2,
                choice_filling_rules: 'Fresh registration and choice filling required. JoSAA retained seats can be surrendered or carried forward.',
                seat_allotment_rules: 'Pure CRL/Category merit across remaining vacant seats post JoSAA round 6.',
                reporting_rules: 'Direct physical reporting at allotted institute with institute balance fee.',
                stray_vacancy_rules: 'Supernumerary rounds for UTs of J&K, Ladakh, and North-Eastern States.',
                official_portal_url: 'https://csab.nic.in',
                academic_year: 2026
            },
            {
                authority_code: 'MCC',
                process_code: 'MCC_AIQ_MBBS_2026',
                title: 'MCC 15% All India Quota & 100% Deemed/Central MBBS/BDS Counselling',
                stream: 'Medical',
                quota_type: '15% All India Quota & 100% Central/Deemed',
                exam_codes: JSON.stringify(['NEET_UG']),
                rounds_count: 4,
                choice_filling_rules: 'Free exit available only in Round 1. Security deposit forfeited if seat allotted in Round 2 and not joined.',
                seat_allotment_rules: 'All India Rank (AIR) based computer allocation. No reservation crossover without rule compliance.',
                reporting_rules: 'Physical verification with original certificates and bond execution at allotted medical college.',
                stray_vacancy_rules: 'Online Stray Vacancy Round conducted without fresh registration. Seat blocking strictly prohibited.',
                official_portal_url: 'https://mcc.nic.in',
                academic_year: 2026
            },
            {
                authority_code: 'UPTAC',
                process_code: 'UPTAC_BTECH_2026',
                title: 'UPTAC Uttar Pradesh State B.Tech Counselling 2026',
                stream: 'Engineering',
                quota_type: '85% State Quota & 15% All India Quota',
                exam_codes: JSON.stringify(['JEE_MAIN']),
                rounds_count: 6,
                choice_filling_rules: 'One-time registration. Choice modification allowed in subsequent rounds for unallotted candidates.',
                seat_allotment_rules: 'UP State Rank generated from JEE Main NTA score. Strict vertical & horizontal reservation enforcement.',
                reporting_rules: 'Seat confirmation fee payment (₹20,000 for General/OBC, ₹12,000 for SC/ST) and reporting.',
                stray_vacancy_rules: 'Internal sliding round followed by Special Spot Round for vacant seats.',
                official_portal_url: 'https://uptac.admissions.nic.in/',
                academic_year: 2026
            },
            {
                authority_code: 'DGME_UP',
                process_code: 'UP_NEET_STATE_2026',
                title: 'UP NEET UG 85% State Medical Quota Counselling 2026',
                stream: 'Medical',
                quota_type: '85% State Quota (MBBS/BDS)',
                exam_codes: JSON.stringify(['NEET_UG']),
                rounds_count: 3,
                choice_filling_rules: 'Security money mandatory (₹30,000 for Govt, ₹2,00,000 for Private Medical, ₹1,00,000 for Private Dental).',
                seat_allotment_rules: 'UP State Merit Rank list declared by DGME Lucknow based on NEET UG All India Score.',
                reporting_rules: 'Nodal Centre document verification followed by admission formalities at college.',
                stray_vacancy_rules: 'Mop-up and Offline Stray Vacancy Round with strict eligibility screening.',
                official_portal_url: 'https://upneet.gov.in/',
                academic_year: 2026
            }
        ];

        for (const p of processes) {
            await dbRun(`
                INSERT INTO counselling_processes
                (authority_code, process_code, title, stream, quota_type, exam_codes, rounds_count, choice_filling_rules, seat_allotment_rules, reporting_rules, stray_vacancy_rules, official_portal_url, academic_year, is_active)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)
            `, [
                p.authority_code, p.process_code, p.title, p.stream, p.quota_type,
                p.exam_codes, p.rounds_count, p.choice_filling_rules, p.seat_allotment_rules,
                p.reporting_rules, p.stray_vacancy_rules, p.official_portal_url, p.academic_year
            ]);
        }
    }

    // 5. SEED ADMISSION COURSES
    const courseCount = await dbGet('SELECT COUNT(*) as count FROM admission_courses');
    if (courseCount && courseCount.count === 0) {
        const courses = [
            { stream: 'Engineering', course_code: 'BTECH_CSE', course_name: 'B.Tech in Computer Science & Engineering', duration_years: 4, degree_type: 'Undergraduate', eligibility_summary: '10+2 with Physics, Mathematics and Chemistry/CS with min 75% for NITs/IITs, 45% for state.' },
            { stream: 'Engineering', course_code: 'BTECH_AI_DS', course_name: 'B.Tech in Artificial Intelligence & Data Science', duration_years: 4, degree_type: 'Undergraduate', eligibility_summary: '10+2 PCM with valid JEE Main or State CET rank.' },
            { stream: 'Engineering', course_code: 'BTECH_ECE', course_name: 'B.Tech in Electronics & Communication Engineering', duration_years: 4, degree_type: 'Undergraduate', eligibility_summary: '10+2 PCM with valid national or state engineering entrance rank.' },
            { stream: 'Engineering', course_code: 'BTECH_MECH', course_name: 'B.Tech in Mechanical Engineering', duration_years: 4, degree_type: 'Undergraduate', eligibility_summary: '10+2 with PCM subjects.' },
            { stream: 'Engineering', course_code: 'BTECH_CIVIL', course_name: 'B.Tech in Civil Engineering', duration_years: 4, degree_type: 'Undergraduate', eligibility_summary: '10+2 with PCM subjects.' },
            { stream: 'Medical', course_code: 'MBBS', course_name: 'Bachelor of Medicine & Bachelor of Surgery (MBBS)', duration_years: 5.5, degree_type: 'Undergraduate', eligibility_summary: '10+2 with Physics, Chemistry, Biology/Biotechnology & English (min 50% for Gen, 40% for Reserved) + NEET UG qualification.' },
            { stream: 'Medical', course_code: 'BDS', course_name: 'Bachelor of Dental Surgery (BDS)', duration_years: 5, degree_type: 'Undergraduate', eligibility_summary: '10+2 PCB + NEET UG qualifying percentile.' },
            { stream: 'University', course_code: 'BA_HONS_POL', course_name: 'B.A. (Hons) in Political Science', duration_years: 3, degree_type: 'Undergraduate', eligibility_summary: '10+2 in any stream + CUET UG domain test requirements.' },
            { stream: 'University', course_code: 'BSC_HONS_CS', course_name: 'B.Sc. (Hons) in Computer Science', duration_years: 3, degree_type: 'Undergraduate', eligibility_summary: '10+2 with Mathematics + CUET UG Section IA and domain test score.' },
            { stream: 'University', course_code: 'BCOM_HONS', course_name: 'Bachelor of Commerce (Honours)', duration_years: 3, degree_type: 'Undergraduate', eligibility_summary: '10+2 with Accountancy or Mathematics + CUET score.' }
        ];

        for (const c of courses) {
            await dbRun(`
                INSERT INTO admission_courses (stream, course_code, course_name, duration_years, degree_type, eligibility_summary)
                VALUES (?, ?, ?, ?, ?, ?)
            `, [c.stream, c.course_code, c.course_name, c.duration_years, c.degree_type, c.eligibility_summary]);
        }
    }

    // 6. SEED PARTICIPATING INSTITUTIONS
    const instCount = await dbGet('SELECT COUNT(*) as count FROM participating_institutions');
    if (instCount && instCount.count === 0) {
        const institutions = [
            { authority_code: 'JoSAA', institution_name: 'Indian Institute of Technology Bombay', institution_type: 'IIT', state: 'Maharashtra', city: 'Mumbai', official_website: 'https://www.iitb.ac.in/', intake_capacity: 1356, nirf_rank: 3 },
            { authority_code: 'JoSAA', institution_name: 'Indian Institute of Technology Delhi', institution_type: 'IIT', state: 'Delhi', city: 'New Delhi', official_website: 'https://home.iitd.ac.in/', intake_capacity: 1209, nirf_rank: 2 },
            { authority_code: 'JoSAA', institution_name: 'National Institute of Technology Tiruchirappalli', institution_type: 'NIT', state: 'Tamil Nadu', city: 'Tiruchirappalli', official_website: 'https://www.nitt.edu/', intake_capacity: 1100, nirf_rank: 9 },
            { authority_code: 'JoSAA', institution_name: 'National Institute of Technology Karnataka Surathkal', institution_type: 'NIT', state: 'Karnataka', city: 'Surathkal', official_website: 'https://www.nitk.ac.in/', intake_capacity: 1045, nirf_rank: 12 },
            { authority_code: 'JoSAA', institution_name: 'Indian Institute of Information Technology Allahabad', institution_type: 'IIIT', state: 'Uttar Pradesh', city: 'Prayagraj', official_website: 'https://www.iiita.ac.in/', intake_capacity: 432, nirf_rank: 89 },
            { authority_code: 'MCC', institution_name: 'All India Institute of Medical Sciences New Delhi', institution_type: 'Govt Medical College', state: 'Delhi', city: 'New Delhi', official_website: 'https://www.aiims.edu/', intake_capacity: 125, nirf_rank: 1 },
            { authority_code: 'MCC', institution_name: 'Maulana Azad Medical College (MAMC)', institution_type: 'Govt Medical College', state: 'Delhi', city: 'New Delhi', official_website: 'https://mamc.ac.in/', intake_capacity: 250, nirf_rank: 32 },
            { authority_code: 'DGME_UP', institution_name: 'King George Medical University (KGMU)', institution_type: 'Govt Medical College', state: 'Uttar Pradesh', city: 'Lucknow', official_website: 'https://www.kgmu.org/', intake_capacity: 250, nirf_rank: 12 },
            { authority_code: 'UPTAC', institution_name: 'Institute of Engineering and Technology (IET) Lucknow', institution_type: 'State Govt Autonomous', state: 'Uttar Pradesh', city: 'Lucknow', official_website: 'https://ietlucknow.ac.in/', intake_capacity: 650, nirf_rank: 151 },
            { authority_code: 'MHT_CET_CELL', institution_name: 'College of Engineering Pune (COEP Tech Univ)', institution_type: 'State Govt Autonomous', state: 'Maharashtra', city: 'Pune', official_website: 'https://www.coep.org.in/', intake_capacity: 880, nirf_rank: 73 },
            { authority_code: 'KEA_KCET', institution_name: 'R.V. College of Engineering (RVCE)', institution_type: 'State Govt Autonomous', state: 'Karnataka', city: 'Bengaluru', official_website: 'https://rvce.edu.in/', intake_capacity: 1200, nirf_rank: 96 }
        ];

        for (const ins of institutions) {
            await dbRun(`
                INSERT INTO participating_institutions (authority_code, institution_name, institution_type, state, city, official_website, intake_capacity, nirf_rank)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [ins.authority_code, ins.institution_name, ins.institution_type, ins.state, ins.city, ins.official_website, ins.intake_capacity, ins.nirf_rank]);
        }
    }

    // 7. SEED HISTORICAL CUTOFFS WITH STRICT ISOLATION (NO MIXING AIQ AND STATE QUOTA)
    const cutCount = await dbGet('SELECT COUNT(*) as count FROM counselling_cutoffs');
    if (cutCount && cutCount.count === 0) {
        const cutoffs = [
            // JoSAA All India Quota Engineering Cutoffs (CRL Ranks)
            { authority_code: 'JoSAA', exam_code: 'JEE_ADVANCED', academic_year: 2026, round_number: 1, institution_name: 'IIT Bombay', course_name: 'Computer Science and Engineering', quota: 'AI', category: 'OPEN', opening_rank: 1, closing_rank: 66, seat_pool: 'Gender-Neutral', official_source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_ADVANCED', academic_year: 2026, round_number: 1, institution_name: 'IIT Delhi', course_name: 'Computer Science and Engineering', quota: 'AI', category: 'OPEN', opening_rank: 35, closing_rank: 115, seat_pool: 'Gender-Neutral', official_source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_MAIN', academic_year: 2026, round_number: 1, institution_name: 'NIT Trichy', course_name: 'Computer Science and Engineering', quota: 'OS', category: 'OPEN', opening_rank: 1240, closing_rank: 4120, seat_pool: 'Gender-Neutral', official_source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_MAIN', academic_year: 2026, round_number: 1, institution_name: 'NIT Trichy', course_name: 'Computer Science and Engineering', quota: 'HS', category: 'OPEN', opening_rank: 2100, closing_rank: 7850, seat_pool: 'Gender-Neutral', official_source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', exam_code: 'JEE_MAIN', academic_year: 2026, round_number: 1, institution_name: 'IIIT Allahabad', course_name: 'Information Technology', quota: 'AI', category: 'OPEN', opening_rank: 3100, closing_rank: 5890, seat_pool: 'Gender-Neutral', official_source_url: 'https://josaa.nic.in' },

            // MCC 15% All India Quota Medical Cutoffs (AIR Ranks)
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2026, round_number: 1, institution_name: 'AIIMS New Delhi', course_name: 'MBBS', quota: 'AIQ 15%', category: 'OPEN', opening_rank: 1, closing_rank: 57, seat_pool: 'Gender-Neutral', official_source_url: 'https://mcc.nic.in' },
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2026, round_number: 1, institution_name: 'Maulana Azad Medical College Delhi', course_name: 'MBBS', quota: 'AIQ 15%', category: 'OPEN', opening_rank: 58, closing_rank: 85, seat_pool: 'Gender-Neutral', official_source_url: 'https://mcc.nic.in' },
            { authority_code: 'MCC', exam_code: 'NEET_UG', academic_year: 2026, round_number: 2, institution_name: 'VMMC & Safdarjung Hospital Delhi', course_name: 'MBBS', quota: 'AIQ 15%', category: 'OPEN', opening_rank: 88, closing_rank: 113, seat_pool: 'Gender-Neutral', official_source_url: 'https://mcc.nic.in' },

            // State Quota Isolated Medical Cutoffs (85% State Quota - UP DGME)
            { authority_code: 'DGME_UP', exam_code: 'NEET_UG', academic_year: 2026, round_number: 1, institution_name: 'King George Medical University Lucknow', course_name: 'MBBS', quota: 'State Quota 85%', category: 'OPEN', opening_rank: 980, closing_rank: 2150, seat_pool: 'Gender-Neutral', official_source_url: 'https://upneet.gov.in' },
            { authority_code: 'DGME_UP', exam_code: 'NEET_UG', academic_year: 2026, round_number: 1, institution_name: 'GSVM Medical College Kanpur', course_name: 'MBBS', quota: 'State Quota 85%', category: 'OPEN', opening_rank: 2180, closing_rank: 4890, seat_pool: 'Gender-Neutral', official_source_url: 'https://upneet.gov.in' },

            // State Quota Isolated Engineering Cutoffs (85% State Quota - UPTAC)
            { authority_code: 'UPTAC', exam_code: 'JEE_MAIN', academic_year: 2026, round_number: 1, institution_name: 'IET Lucknow', course_name: 'Computer Science and Engineering', quota: 'Home State (UP)', category: 'OPEN', opening_rank: 18500, closing_rank: 32400, seat_pool: 'Gender-Neutral', official_source_url: 'https://uptac.admissions.nic.in' },
            { authority_code: 'UPTAC', exam_code: 'JEE_MAIN', academic_year: 2026, round_number: 1, institution_name: 'KNIT Sultanpur', course_name: 'Computer Science and Engineering', quota: 'Home State (UP)', category: 'OPEN', opening_rank: 32500, closing_rank: 49800, seat_pool: 'Gender-Neutral', official_source_url: 'https://uptac.admissions.nic.in' }
        ];

        for (const c of cutoffs) {
            await dbRun(`
                INSERT INTO counselling_cutoffs (authority_code, exam_code, academic_year, round_number, institution_name, course_name, quota, category, opening_rank, closing_rank, seat_pool, official_source_url)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [c.authority_code, c.exam_code, c.academic_year, c.round_number, c.institution_name, c.course_name, c.quota, c.category, c.opening_rank, c.closing_rank, c.seat_pool, c.official_source_url]);
        }
    }

    // 8. SEED OFFICIAL DOWNLOADABLE DOCUMENTS
    const docCount = await dbGet('SELECT COUNT(*) as count FROM official_documents');
    if (docCount && docCount.count === 0) {
        const crypto = require('crypto');
        const hashDoc = (url) => crypto.createHash('sha256').update(url).digest('hex');
        const documents = [
            { entity_type: 'exam_bulletin', entity_code: 'JEE_MAIN', title: 'JEE (Main) 2026 Official Information Bulletin', academic_year: 2026, original_document_url: 'https://jeemain.nta.nic.in/document/jee-main-2026-information-bulletin.pdf', checksum: hashDoc('https://jeemain.nta.nic.in/document/jee-main-2026-information-bulletin.pdf'), file_size_bytes: 4892011, published_date: '2025-11-01' },
            { entity_type: 'exam_bulletin', entity_code: 'JEE_ADVANCED', title: 'JEE (Advanced) 2026 Official Information Brochure', academic_year: 2026, original_document_url: 'https://jeeadv.ac.in/documents/brochure_2026.pdf', checksum: hashDoc('https://jeeadv.ac.in/documents/brochure_2026.pdf'), file_size_bytes: 3512800, published_date: '2025-12-15' },
            { entity_type: 'exam_bulletin', entity_code: 'NEET_UG', title: 'NEET (UG) 2026 Information Bulletin & Syllabus', academic_year: 2026, original_document_url: 'https://exams.nta.ac.in/NEET/document/neet-ug-2026-bulletin.pdf', checksum: hashDoc('https://exams.nta.ac.in/NEET/document/neet-ug-2026-bulletin.pdf'), file_size_bytes: 6124500, published_date: '2026-02-09' },
            { entity_type: 'counselling_rules', entity_code: 'JoSAA', title: 'JoSAA 2026 Joint Seat Allocation Business Rules', academic_year: 2026, original_document_url: 'https://josaa.nic.in/document/josaa-2026-business-rules.pdf', checksum: hashDoc('https://josaa.nic.in/document/josaa-2026-business-rules.pdf'), file_size_bytes: 2194000, published_date: '2026-06-01' },
            { entity_type: 'counselling_rules', entity_code: 'MCC', title: 'MCC 15% All India Quota MBBS Information Bulletin 2026', academic_year: 2026, original_document_url: 'https://mcc.nic.in/document/mcc-ug-counselling-scheme-2026.pdf', checksum: hashDoc('https://mcc.nic.in/document/mcc-ug-counselling-scheme-2026.pdf'), file_size_bytes: 1845000, published_date: '2026-06-20' },
            { entity_type: 'counselling_rules', entity_code: 'UPTAC', title: 'UPTAC 2026 State Engineering Admission Information Brochure', academic_year: 2026, original_document_url: 'https://uptac.admissions.nic.in/document/uptac-btech-brochure-2026.pdf', checksum: hashDoc('https://uptac.admissions.nic.in/document/uptac-btech-brochure-2026.pdf'), file_size_bytes: 3105000, published_date: '2026-07-01' }
        ];

        for (const d of documents) {
            await dbRun(`
                INSERT INTO official_documents (entity_type, entity_code, title, academic_year, original_document_url, checksum, file_size_bytes, published_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [d.entity_type, d.entity_code, d.title, d.academic_year, d.original_document_url, d.checksum, d.file_size_bytes, d.published_date]);
        }
    }

    console.log('[Seed] National & State-Level Admission and Counselling Database successfully seeded.');
}

module.exports = { seedNationalAdmissionsData };
