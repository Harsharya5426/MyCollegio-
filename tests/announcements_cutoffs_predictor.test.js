const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const testDbPath = path.join(__dirname, 'test_announcements_cutoffs_predictor.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { createApp, initDB } = require('../server');
const { getDb, get, run } = require('../src/db/sqlite');
const { provisionAdminAccount } = require('../src/services/auth_service');
const announcementsService = require('../src/services/announcements_service');
const cutoffIngestionService = require('../src/services/cutoff_ingestion_service');

let server;
let baseUrl;
let studentToken;
let adminToken;

test.before(async () => {
    await initDB();
    await provisionAdminAccount({
        username: 'cutoffadmin',
        email: 'cutoffadmin@mycollegio.in',
        fullName: 'Cutoff & Announcements Admin',
        password: 'AdminStrongPassword1',
        department: 'Data & Counselling',
        superAdmin: true
    });

    const app = createApp();
    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });

    // Register & verify a student for RBAC negative tests
    const sReg = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Predictor Tester',
            email: 'predict.tester@student.in',
            mobileNumber: '+919876540001',
            dreamCollege: 'AIIMS New Delhi',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1',
            termsAccepted: true
        })
    });
    const sRegData = await sReg.json();
    await fetch(`${baseUrl}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: sRegData.verificationToken })
    });
    const sLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            identifier: 'predict.tester@student.in',
            password: 'StrongPassword1',
            role: 'student',
            requireEmailVerified: true
        })
    });
    studentToken = (await sLogin.json()).token;

    // Login as Admin via 2FA flow
    const aLogin = await fetch(`${baseUrl}/api/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'cutoffadmin', password: 'AdminStrongPassword1' })
    });
    assert.equal(aLogin.status, 200);
    const aData = await aLogin.json();
    const aVer = await fetch(`${baseUrl}/api/auth/admin/verify-2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId: aData.challengeId, otp: aData.dev2faOtp })
    });
    assert.equal(aVer.status, 200);
    adminToken = (await aVer.json()).token;
});

test.after(async () => {
    announcementsService.stopScheduler();
    if (server) await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => getDb().close(() => resolve()));
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});

// =========================================================================
// PART 1: IMPORTANT ANNOUNCEMENTS PARSERS, DEDUP, EXPIRY, API & RBAC
// =========================================================================
test('1. Announcements HTML parsers extract NTA & generic portal notices accurately', () => {
    const ntaHtml = `
      <table>
        <tr><th>S.No</th><th>Title</th><th>Date</th><th>Link</th></tr>
        <tr><td>1</td><td>Public Notice: Extension of last date for submission of online application forms for CUET (UG) 2026 Examination</td><td>2026-03-10</td><td><a href="/Download/Notice/Notice_202603101200.pdf">Read More</a></td></tr>
        <tr><td>2</td><td>Seat Allotment Schedule Round 1 for JEE Main NIT Counselling</td><td>2026-06-15</td><td><a href="https://josaa.nic.in/schedule.pdf">Read More</a></td></tr>
      </table>`;
    const ntaSource = {
        source_key: 'nta_archive',
        authority_code: 'NTA',
        source_name: 'National Testing Agency',
        base_url: 'https://nta.ac.in',
        exam_or_counselling: 'JEE Main / NEET UG / CUET UG',
        default_category: 'Entrance Examinations'
    };
    const ntaItems = announcementsService.parseNtaArchive(ntaHtml, ntaSource);
    assert.equal(ntaItems.length, 2);
    assert.equal(ntaItems[0].official_source_url, 'https://nta.ac.in/Download/Notice/Notice_202603101200.pdf');
    assert.equal(ntaItems[0].is_urgent_deadline, 1);
    assert.equal(ntaItems[0].announcement_category, 'Important Deadlines');
    assert.equal(ntaItems[1].announcement_category, 'Seat Allotment Results');

    const genericHtml = `<div><a href="/notices/neet-round-1-registration.pdf">MCC NEET UG Counselling Round 1 Registration Open Schedule 2026</a></div>`;
    const mccSource = {
        source_key: 'mcc_official',
        authority_code: 'MCC',
        source_name: 'Medical Counselling Committee',
        base_url: 'https://mcc.nic.in',
        exam_or_counselling: 'NEET UG',
        default_category: 'Medical Counselling'
    };
    const genItems = announcementsService.parseGenericOfficialLinks(genericHtml, mccSource);
    assert.equal(genItems.length, 1);
    assert.equal(genItems[0].official_source_url, 'https://mcc.nic.in/notices/neet-round-1-registration.pdf');
    assert.equal(genItems[0].announcement_category, 'Registration Open');
});

test('2. Announcements upsert deduplicates records, preserves published_date, and filters expired notices', async () => {
    const src = {
        source_key: 'josaa_test',
        authority_code: 'JOSAA_TEST',
        source_name: 'JoSAA Official Portal',
        base_url: 'https://josaa.nic.in',
        exam_or_counselling: 'JEE Main / JEE Advanced',
        default_category: 'Engineering Counselling'
    };
    const sampleItem = {
        title: 'JoSAA Round 1 Seat Allocation Result Verification Window',
        description: 'Official JoSAA Round 1 allocation notice.',
        announcement_category: 'Seat Allotment Results',
        published_date: '2026-06-18',
        deadline_date: '2099-06-30',
        official_source_url: 'https://josaa.nic.in/round-1-test',
        is_important: 1,
        is_urgent_deadline: 1
    };

    const first = await announcementsService.upsertAnnouncementsForSource(src, [sampleItem]);
    assert.equal(first.discovered, 1);

    // Same URL & unchanged content -> skipped without creating duplicates
    const second = await announcementsService.upsertAnnouncementsForSource(src, [sampleItem]);
    assert.equal(second.discovered, 0);
    assert.equal(second.updated, 0);
    assert.equal(second.duplicatesSkipped, 1);

    // Same URL & updated description -> updates checksum while preserving original published_date
    const updatedItem = { ...sampleItem, description: 'Revised reporting window until 5 PM.', published_date: '2026-06-25' };
    const third = await announcementsService.upsertAnnouncementsForSource(src, [updatedItem]);
    assert.equal(third.updated, 1);
    const saved = await get("SELECT * FROM official_announcements WHERE official_source_url = 'https://josaa.nic.in/round-1-test'");
    assert.equal(saved.published_date, '2026-06-18');
    assert.equal(saved.description, 'Revised reporting window until 5 PM.');

    // Insert an expired announcement and confirm default GET excludes it while includeExpired=true includes it
    await run(
        `INSERT INTO official_announcements (source_key, authority_code, source_name, exam_or_counselling, title, description, announcement_category, published_date, deadline_date, official_source_url, checksum, is_expired)
         VALUES ('nta_archive', 'NTA', 'NTA Archive', 'CUET UG', 'Old Expired Test Notice 2022', 'Archived 2022 notice for expiry filter check.', 'Entrance Examinations', '2022-01-01', '2022-02-01', 'https://nta.ac.in/expired-2022', 'testchecksum2022', 0)`
    );
    const activeList = await announcementsService.listAnnouncements({ search: 'Expired Test Notice 2022' });
    assert.equal(activeList.announcements.length, 0);
    const archivedList = await announcementsService.listAnnouncements({ search: 'Expired Test Notice 2022', includeExpired: true });
    assert.equal(archivedList.announcements.length, 1);
    assert.equal(archivedList.announcements[0].is_expired, 1);
});

test('3. GET /api/announcements supports category & search filters and POST /refresh enforces Admin RBAC', async () => {
    const resAll = await fetch(`${baseUrl}/api/announcements`);
    assert.equal(resAll.status, 200);
    const allJson = await resAll.json();
    assert.equal(allJson.success, true);
    assert.ok(allJson.announcements.length >= 6);
    assert.ok(allJson.lastUpdated);

    const resMed = await fetch(`${baseUrl}/api/announcements?category=${encodeURIComponent('Medical Counselling')}`);
    const medJson = await resMed.json();
    assert.ok(medJson.announcements.length >= 1);
    assert.ok(medJson.announcements.every(a => a.announcement_category === 'Medical Counselling'));

    const resSearch = await fetch(`${baseUrl}/api/announcements?search=Scholarship`);
    const searchJson = await resSearch.json();
    assert.ok(searchJson.announcements.some(a => a.authority_code === 'NSP' || /Scholarship/i.test(a.title)));

    // Unauthenticated & Student refresh requests must be rejected
    const unauthRefresh = await fetch(`${baseUrl}/api/announcements/refresh`, { method: 'POST' });
    assert.equal(unauthRefresh.status, 401);

    const studentRefresh = await fetch(`${baseUrl}/api/announcements/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(studentRefresh.status, 403);
});

// =========================================================================
// PART 2: HISTORICAL CUTOFF INGESTION, NORMALIZATION & ADMIN ENDPOINTS
// =========================================================================
test('4. Cutoff CSV/HTML parsers & ingestion service normalize records, reject invalid rows, and log imports', async () => {
    const csvSample = [
        'college_name,branch_code,branch_name,category,quota,closing_rank,round_number,city,state',
        'NIT Warangal,CSE,Computer Science & Engineering,General,OS,2150,6,Warangal,Telangana',
        'NIT Warangal,CSE,Computer Science & Engineering,General,OS,2150,6,Warangal,Telangana',
        ',CSE,Computer Science,OPEN,HS,1500,1',
        'Invalid Negative Rank College,ECE,Electronics,OPEN,HS,-50,1'
    ].join('\n');

    const parsedCsv = cutoffIngestionService.parseCsvCutoffs(csvSample);
    assert.equal(parsedCsv.length, 4);

    const ingestRes = await cutoffIngestionService.ingestRecords(parsedCsv, {
        authority_code: 'JoSAA',
        exam_code: 'JEE_MAIN',
        academic_year: 2025,
        source_name: 'Unit Test JoSAA 2025 Batch',
        source_url: 'https://josaa.nic.in',
        triggered_by: 'test_suite'
    });

    assert.equal(ingestRes.successfulRecords, 1);
    assert.equal(ingestRes.duplicateRecords, 1);
    assert.equal(ingestRes.failedRecords, 2);

    const inserted = await get("SELECT * FROM cutoff_records WHERE college_name = 'NIT Warangal' AND academic_year = 2025");
    assert.ok(inserted);
    assert.equal(inserted.category, 'OPEN');
    assert.equal(inserted.exam_code, 'JEE_MAIN');
    assert.equal(inserted.avg_package_lpa, null); // No fabricated placement data!

    const logRow = await get("SELECT * FROM cutoff_import_logs WHERE source_name = 'Unit Test JoSAA 2025 Batch' ORDER BY id DESC LIMIT 1");
    assert.ok(logRow);
    assert.equal(logRow.successful_records, 1);
    assert.equal(logRow.duplicate_records, 1);
    assert.equal(logRow.failed_records, 2);

    // Verify HTML table parser works too
    const htmlSample = `<table><tr><th>College</th><th>Branch</th><th>Category</th><th>Quota</th><th>Closing Rank</th></tr>
      <tr><td>IIIT Hyderabad Test</td><td>CSE</td><td>OPEN</td><td>AI</td><td>1450</td></tr></table>`;
    const htmlParsed = cutoffIngestionService.parseHtmlCutoffTables(htmlSample, { authority_code: 'JoSAA', academic_year: 2024 });
    assert.equal(htmlParsed.length, 1);
    assert.equal(htmlParsed[0].college_name, 'IIIT Hyderabad Test');
    assert.equal(htmlParsed[0].closing_rank, '1450');
});

test('5. Admin cutoff coverage, CSV upload, edit/verify, deduplicate, and delete APIs work cleanly', async () => {
    const covRes = await fetch(`${baseUrl}/api/admin/cutoffs/coverage`, {
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(covRes.status, 200);
    const covData = await covRes.json();
    assert.equal(covData.success, true);
    assert.ok(covData.totalRecords >= 30);
    assert.ok(covData.byExam.some(e => e.exam_code === 'NEET_UG'));
    assert.ok(covData.byExam.some(e => e.exam_code === 'CUET_UG'));
    assert.ok(covData.byYear.some(y => Number(y.academic_year) === 2023));
    assert.ok(covData.byYear.some(y => Number(y.academic_year) === 2025));

    // Upload CSV via admin endpoint
    const uploadRes = await fetch(`${baseUrl}/api/admin/cutoffs/upload`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({
            authority_code: 'UPTAC',
            academic_year: 2025,
            source_name: 'Admin UI Test Batch',
            csv_text: 'college_name,branch_code,branch_name,category,quota,closing_rank,round_number\nBIET Jhansi Test,CSE,Computer Science,OPEN,HS,41200,3'
        })
    });
    assert.equal(uploadRes.status, 200);
    const uploadJson = await uploadRes.json();
    assert.equal(uploadJson.inserted, 1);

    const row = await get("SELECT id, closing_rank FROM cutoff_records WHERE college_name = 'BIET Jhansi Test'");
    assert.ok(row);

    const putRes = await fetch(`${baseUrl}/api/admin/cutoffs/${row.id}`, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({ closing_rank: 42500, confidence_level: 'Admin Verified' })
    });
    assert.equal(putRes.status, 200);
    const updatedRow = await get('SELECT closing_rank, confidence_level FROM cutoff_records WHERE id = ?', [row.id]);
    assert.equal(updatedRow.closing_rank, 42500);
    assert.equal(updatedRow.confidence_level, 'Admin Verified');

    const delRes = await fetch(`${baseUrl}/api/admin/cutoffs/${row.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(delRes.status, 200);
});

// =========================================================================
// PART 3: UPGRADED COLLEGE PREDICTOR ISOLATION, SCORE/RANK MODES & HISTORY
// =========================================================================
test('6. College Predictor isolates exams accurately, classifies Safe/Target/Reach, and returns insufficient data notice', async () => {
    // JEE Main rank query should NOT return Medical MBBS or CUET DU colleges
    const jeeRes = await fetch(`${baseUrl}/api/predictor/advanced`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            exam: 'JEE_MAIN',
            authority: 'all',
            rank: 5000,
            category: 'OPEN',
            home_state: 'Uttar Pradesh',
            branches: ['all']
        })
    });
    assert.equal(jeeRes.status, 200);
    const jeeJson = await jeeRes.json();
    const jeeAll = [...jeeJson.results.highChances, ...jeeJson.results.moderateChances, ...jeeJson.results.lowChances];
    assert.ok(jeeAll.length >= 2);
    assert.ok(jeeAll.every(c => c.exam_code === 'JEE_MAIN'));
    assert.ok(jeeAll.some(c => c.predictionCategory === 'Safe Options' || c.predictionCategory === 'Target Options' || c.predictionCategory === 'Reach Options'));

    // NEET UG score mode query (Score 685)
    const neetRes = await fetch(`${baseUrl}/api/predictor/advanced`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            exam: 'NEET_UG',
            authority: 'all',
            score: 685,
            category: 'OPEN',
            home_state: 'Uttar Pradesh',
            branches: ['MBBS']
        })
    });
    assert.equal(neetRes.status, 200);
    const neetJson = await neetRes.json();
    const neetAll = [...neetJson.results.highChances, ...neetJson.results.moderateChances, ...neetJson.results.lowChances];
    assert.ok(neetAll.length >= 1);
    assert.ok(neetAll.every(c => c.exam_code === 'NEET_UG'));

    // CUET UG score query (Score 785 -> SRCC B.Com Hons)
    const cuetRes = await fetch(`${baseUrl}/api/predictor/advanced`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            exam: 'CUET_UG',
            authority: 'DU_CSAS',
            score: 785,
            category: 'OPEN',
            home_state: 'Delhi',
            branches: ['all']
        })
    });
    assert.equal(cuetRes.status, 200);
    const cuetJson = await cuetRes.json();
    const cuetAll = [...cuetJson.results.highChances, ...cuetJson.results.moderateChances, ...cuetJson.results.lowChances];
    assert.ok(cuetAll.some(c => /SRCC|Hindu College/i.test(c.college_name)));

    // Unmatched filters return graceful insufficient historical data message
    const emptyRes = await fetch(`${baseUrl}/api/predictor/advanced`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            exam: 'NEET_UG',
            authority: 'all',
            rank: 100,
            category: 'ST',
            preferred_state: 'Goa',
            branches: ['MBBS']
        })
    });
    assert.equal(emptyRes.status, 200);
    const emptyJson = await emptyRes.json();
    assert.equal(emptyJson.summary.totalMatches, 0);
    assert.match(emptyJson.missingDataNotice, /Insufficient historical data/i);

    // Cutoff History endpoint for AIIMS New Delhi across multiple years
    const histRes = await fetch(`${baseUrl}/api/predictor/history?college_name=${encodeURIComponent('AIIMS New Delhi')}&exam_code=NEET_UG`);
    assert.equal(histRes.status, 200);
    const histJson = await histRes.json();
    assert.equal(histJson.success, true);
    assert.ok(histJson.history.length >= 3);
    assert.ok(histJson.fees);
});

test('7. Counselling, Predictor, and Admin pages contain required UI components and branding', async () => {
    const counsellingHtml = fs.readFileSync(path.join(__dirname, '../public/counselling.html'), 'utf8');
    assert.match(counsellingHtml, /id="importantAnnouncementsSidebar"/);
    assert.match(counsellingHtml, /IMPORTANT ANNOUNCEMENTS/);
    assert.match(counsellingHtml, /Medical Counselling/);
    assert.match(counsellingHtml, /Government Scholarships/);
    assert.match(counsellingHtml, /id="annSearchInput"/);
    assert.match(counsellingHtml, /id="hubExam"/);

    const predictorHtml = fs.readFileSync(path.join(__dirname, '../public/predictor.html'), 'utf8');
    assert.match(predictorHtml, /id="predExam"/);
    assert.match(predictorHtml, /onExamSelectionChange/);
    assert.match(predictorHtml, /id="cutoffHistoryModal"/);

    const adminHtml = fs.readFileSync(path.join(__dirname, '../public/admin.html'), 'utf8');
    assert.match(adminHtml, /id="adminCutoffCoverageStrip"/);
    assert.match(adminHtml, /id="adminCutoffImportLogsBody"/);
    assert.match(adminHtml, /editAdminCutoffRow/);
});
