const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const TEST_DB_PATH = path.join(__dirname, '..', 'test_national_counselling.db');
try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
process.env.SQLITE_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'test';
delete process.env.DATABASE_URL;

const { run, get, all, initDB, getDb } = require('../src/db/sqlite');
const { createApp } = require('../server');
const admissionService = require('../src/services/admission_counselling_service');
const aiService = require('../src/services/ai_service');

let BASE_URL = '';
let server = null;

function fetchJson(path) {
    return new Promise((resolve, reject) => {
        http.get(`${BASE_URL}${path}`, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve({ status: res.statusCode, body: JSON.parse(data) });
                } catch (e) {
                    reject(new Error(`Failed to parse JSON from ${path}: ${data}`));
                }
            });
        }).on('error', reject);
    });
}

test('National & State-Level Admission & Counselling Data Integration Test Suite', async (t) => {

    await t.test('1. Database Tables & Schema Validation', async () => {
        await initDB();
        const app = createApp();
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        BASE_URL = `http://127.0.0.1:${server.address().port}`;
        const tables = await all("SELECT name FROM sqlite_master WHERE type='table'");
        const tableNames = tables.map(t => t.name);

        const requiredTables = [
            'entrance_exams',
            'exam_notifications',
            'exam_schedules',
            'counselling_authorities',
            'counselling_processes',
            'participating_institutions',
            'admission_courses',
            'counselling_cutoffs',
            'university_admissions',
            'official_documents'
        ];

        for (const tbl of requiredTables) {
            assert.ok(tableNames.includes(tbl), `Table "${tbl}" must exist in database`);
        }

        // Check counselling_authorities columns
        const authCols = (await all('PRAGMA table_info(counselling_authorities)')).map(c => c.name);
        assert.ok(authCols.includes('state'), 'counselling_authorities must have state');
        assert.ok(authCols.includes('stream'), 'counselling_authorities must have stream');
        assert.ok(authCols.includes('quota_scope'), 'counselling_authorities must have quota_scope');
        assert.ok(authCols.includes('exam_codes'), 'counselling_authorities must have exam_codes');
    });

    await t.test('2. National Entrance Examinations Registry (5 National Exams)', async () => {
        const exams = await admissionService.getExams();
        assert.ok(exams.length >= 5, 'Should have at least 5 National Entrance Exams registered');

        const codes = exams.map(e => e.exam_code);
        assert.ok(codes.includes('JEE_MAIN'), 'JEE Main must be registered');
        assert.ok(codes.includes('JEE_ADVANCED'), 'JEE Advanced must be registered');
        assert.ok(codes.includes('NEET_UG'), 'NEET UG must be registered');
        assert.ok(codes.includes('CUET_UG'), 'CUET UG must be registered');
        assert.ok(codes.includes('CUET_PG'), 'CUET PG must be registered');

        // Verify JEE Main details
        const jeeMain = await admissionService.getExamDetails('JEE_MAIN');
        assert.equal(jeeMain.exam_code, 'JEE_MAIN');
        assert.ok(jeeMain.conducting_body.includes('NTA'));
        assert.ok(jeeMain.official_website.includes('jeemain.nta.nic.in'));
        assert.ok(jeeMain.notifications.length > 0, 'JEE Main must have official circulars');
        assert.ok(jeeMain.schedules.length > 0, 'JEE Main must have session schedules');

        // Verify JEE Advanced distinction
        const jeeAdv = await admissionService.getExamDetails('JEE_ADVANCED');
        assert.equal(jeeAdv.exam_code, 'JEE_ADVANCED');
        assert.ok(jeeAdv.official_website.includes('jeeadv.ac.in'));

        // Verify NEET UG details
        const neet = await admissionService.getExamDetails('NEET_UG');
        assert.equal(neet.exam_code, 'NEET_UG');
        assert.ok(neet.official_website.includes('exams.nta.ac.in/NEET'));

        // Verify CUET UG decentralized distinction
        const cuetUg = await admissionService.getExamDetails('CUET_UG');
        assert.equal(cuetUg.exam_code, 'CUET_UG');
        assert.ok(cuetUg.description.toLowerCase().includes('central universities') || cuetUg.description.toLowerCase().includes('decentralized'));
    });

    await t.test('3. Authority Coverage: National, 16 State Engineering & 14 State Medical Authorities', async () => {
        const allAuths = await admissionService.getAuthorities();
        assert.ok(allAuths.length >= 33, `Expected at least 33 authorities, found ${allAuths.length}`);

        const authCodes = allAuths.map(a => a.code);

        // National
        assert.ok(authCodes.includes('JoSAA'), 'JoSAA must be present');
        assert.ok(authCodes.includes('CSAB'), 'CSAB must be present');
        assert.ok(authCodes.includes('MCC'), 'MCC must be present');

        // 16 State Engineering
        const requiredStateEng = [
            'UPTAC', 'MHT_CET_CELL', 'KEA_KCET', 'TNEA', 'WBJEEB', 'TSCHE', 'APSCHE',
            'REAP', 'HSTES', 'BCECEB_ENG', 'OJEE', 'ACPC', 'DTE_MP', 'CEE_KEAM', 'ASTU', 'PTU'
        ];
        for (const code of requiredStateEng) {
            assert.ok(authCodes.includes(code), `State Engineering Authority "${code}" must be present`);
        }

        // 14 State Medical
        const requiredStateMed = [
            'DGME_UP', 'DMER_MH', 'KEA_MED', 'TN_MEDICAL', 'RUHS_MED', 'DME_MP',
            'BCECEB_UGMAC', 'ACPUGMEC', 'WBMCC', 'KNRUHS', 'DrYSRUHS', 'CEE_MED_KL', 'DMER_HR', 'BFUHS'
        ];
        for (const code of requiredStateMed) {
            assert.ok(authCodes.includes(code), `State Medical Authority "${code}" must be present`);
        }

        // Check stream filter
        const engAuths = await admissionService.getAuthorities({ stream: 'Engineering' });
        assert.ok(engAuths.length >= 18, 'Engineering authorities count check');
        assert.ok(engAuths.every(a => a.stream === 'Engineering'));

        const medAuths = await admissionService.getAuthorities({ stream: 'Medical' });
        assert.ok(medAuths.length >= 15, 'Medical authorities count check');
        assert.ok(medAuths.every(a => a.stream === 'Medical'));
    });

    await t.test('4. Strict Data Isolation: MCC (15% AIQ) vs State Domicile Quota (85%)', async () => {
        // Query cutoffs for Medical stream from API
        const cutoffsRes = await fetchJson('/api/admissions/cutoffs?exam_code=NEET_UG');
        assert.equal(cutoffsRes.status, 200);
        assert.ok(cutoffsRes.body.cutoffs.length > 0, 'Medical cutoffs must be present');
        assert.ok(cutoffsRes.body.dataIsolationNotice, 'Must return data isolation notice');

        // Verify MCC is strictly 15% AIQ
        const mccCutoffs = cutoffsRes.body.cutoffs.filter(c => c.authority_code === 'MCC');
        assert.ok(mccCutoffs.length > 0, 'MCC cutoffs exist');
        for (const c of mccCutoffs) {
            assert.ok(
                c.quota.toUpperCase().includes('AIQ') || c.quota.toUpperCase().includes('ALL INDIA'),
                `MCC cutoff ${c.id} must be flagged as AIQ (found: ${c.quota})`
            );
        }

        // Verify State Medical cutoffs are strictly State Domicile
        const stateMedCutoffs = cutoffsRes.body.cutoffs.filter(c => c.authority_code === 'DGME_UP');
        assert.ok(stateMedCutoffs.length > 0, 'State medical cutoffs exist');
        for (const c of stateMedCutoffs) {
            assert.ok(
                c.quota.toUpperCase().includes('STATE'),
                `State medical cutoff ${c.id} must be State Quota (found: ${c.quota})`
            );
        }

        // Direct Service Query Isolation
        const cutoffs = await admissionService.getCutoffs({ authority_code: 'MCC' });
        assert.ok(cutoffs.length > 0);
        assert.ok(cutoffs.every(c => c.authority_code === 'MCC' && c.quota.toUpperCase().includes('AIQ')));
    });

    await t.test('5. Decentralized CUET University Admissions Registry', async () => {
        const univs = await admissionService.getUniversities();
        assert.ok(univs.length >= 8, 'Expected at least 8 prominent universities');

        const univCodes = univs.map(u => u.university_code);
        assert.ok(univCodes.includes('DU'), 'Delhi University must be registered');
        assert.ok(univCodes.includes('BHU'), 'BHU must be registered');
        assert.ok(univCodes.includes('JNU'), 'JNU must be registered');
        assert.ok(univCodes.includes('JMI'), 'Jamia Millia Islamia must be registered');
        assert.ok(univCodes.includes('AU'), 'Allahabad University must be registered');
        assert.ok(univCodes.includes('AKTU'), 'AKTU must be registered');

        // Check Delhi University CSAS direct portal
        const du = await admissionService.getUniversityDetails('DU');
        assert.equal(du.university_code, 'DU');
        assert.ok(du.admission_portal_url.includes('ugadmission.uod.ac.in'));
        assert.ok(Object.keys(du.cuetSubjectRequirements).length > 0, 'DU must specify CUET subject requirements');

        // Check BHU Samarth portal
        const bhu = await admissionService.getUniversityDetails('BHU');
        assert.ok(bhu.admission_portal_url.includes('bhuonline.in'));
    });

    await t.test('6. Round-by-Round Schedules & Revision Detection', async () => {
        const schedules = await admissionService.getSchedules();
        assert.ok(schedules.length > 0, 'Round schedules must exist');

        // Test revision flag
        const revised = schedules.filter(s => s.is_revised === 1);
        assert.ok(revised.length > 0, 'Should have verified revised timeline entries');
        for (const r of revised) {
            assert.ok(r.revision_notes, 'Revised events must include revision notes explaining changes');
        }

        // Test filter by authority
        const josaaSchedules = await admissionService.getSchedules({ authority_code: 'JoSAA' });
        assert.ok(josaaSchedules.length > 0);
        assert.ok(josaaSchedules.every(s => s.authority_code === 'JoSAA'));
    });

    await t.test('7. Official Documents & Information Bulletins', async () => {
        const docs = await admissionService.getOfficialDocuments();
        assert.ok(docs.length >= 6, 'Must have official bulletins and syllabi');

        const jeeDoc = docs.find(d => d.entity_code === 'JEE_MAIN');
        assert.ok(jeeDoc, 'JEE Main Information Bulletin must exist');
        assert.ok(jeeDoc.original_document_url.endsWith('.pdf'));

        const josaaDoc = docs.find(d => d.entity_code === 'JoSAA');
        assert.ok(josaaDoc, 'JoSAA Business Rules document must exist');
    });

    await t.test('8. Multi-Stage Visual Admission Pipeline Guidance', async () => {
        const guidance = admissionService.getStageGuidance();
        assert.ok(guidance.pipelineStages, 'Must return pipelineStages array');
        assert.equal(guidance.pipelineStages.length, 6, 'Must delineate the 6 distinct admission pipeline stages');

        const stageNumbers = guidance.pipelineStages.map(g => g.stageNumber);
        assert.deepEqual(stageNumbers, [1, 2, 3, 4, 5, 6]);

        // Stage 1: Entrance Exam Stage
        assert.ok(guidance.pipelineStages[0].title.includes('Entrance Examination'));
        // Stage 5: Seat Allotment
        assert.ok(guidance.pipelineStages[4].title.includes('Seat Allotment'));
        assert.ok(guidance.pipelineStages[4].purpose.includes('Freeze') || guidance.pipelineStages[4].purpose.includes('Float'));
    });

    await t.test('9. Counselling AI Advice & Conceptual Distinctions', async () => {
        // Test JEE Main vs JoSAA clarification
        const josaaPromptRes = await aiService.askUnifiedAssistant({
            prompt: 'What is the difference between JEE Main exam and JoSAA counselling?',
            domainHint: 'counselling'
        });
        assert.ok(josaaPromptRes.answer.includes('JEE Main') && josaaPromptRes.answer.includes('JoSAA'));
        assert.ok(josaaPromptRes.answer.includes('seat allocation') || josaaPromptRes.answer.includes('NTA'));

        // Test NEET UG vs MCC vs State Medical Quota
        const neetPromptRes = await aiService.askUnifiedAssistant({
            prompt: 'Can you explain MCC counselling vs UP DGME state quota for NEET UG?',
            domainHint: 'counselling'
        });
        assert.ok(neetPromptRes.answer.includes('15%') && neetPromptRes.answer.includes('85%'));
        assert.ok(neetPromptRes.answer.includes('MCC') && neetPromptRes.answer.includes('All India Quota'));

        // Test CUET Decentralized Process
        const cuetPromptRes = await aiService.askUnifiedAssistant({
            prompt: 'How do I get admission into Delhi University and BHU through CUET UG?',
            domainHint: 'counselling'
        });
        assert.ok(cuetPromptRes.answer.includes('CSAS') || cuetPromptRes.answer.includes('Samarth') || cuetPromptRes.answer.includes('independent'));
    });

    await t.test('10. REST API Endpoints End-to-End Verification', async () => {
        // 1. Overview
        const overview = await fetchJson('/api/admissions/overview');
        assert.equal(overview.status, 200);
        assert.ok(overview.body.success);
        assert.ok(overview.body.stats.totalExams >= 5);
        assert.ok(overview.body.stats.engineeringAuthorities >= 16);
        assert.ok(overview.body.stats.medicalAuthorities >= 14);

        // 2. Exams
        const exams = await fetchJson('/api/admissions/exams');
        assert.equal(exams.status, 200);
        assert.ok(exams.body.exams.length >= 5);

        // 3. Authorities with filter
        const engAuth = await fetchJson('/api/admissions/authorities?stream=Engineering');
        assert.equal(engAuth.status, 200);
        assert.ok(engAuth.body.authorities.length >= 18);

        const medAuth = await fetchJson('/api/admissions/authorities?stream=Medical');
        assert.equal(medAuth.status, 200);
        assert.ok(medAuth.body.authorities.length >= 15);

        // 4. Cutoffs with data isolation check
        const cutoffs = await fetchJson('/api/admissions/cutoffs?exam_code=NEET_UG');
        assert.equal(cutoffs.status, 200);
        assert.ok(cutoffs.body.dataIsolationNotice.includes('All India Quota'));

        // 5. Universities
        const univs = await fetchJson('/api/admissions/universities');
        assert.equal(univs.status, 200);
        assert.ok(univs.body.universities.length >= 8);

        // 6. Round Schedules
        const scheds = await fetchJson('/api/admissions/schedules');
        assert.equal(scheds.status, 200);
        assert.ok(scheds.body.schedules.length > 0);

        // 7. Documents
        const docs = await fetchJson('/api/admissions/documents');
        assert.equal(docs.status, 200);
        assert.ok(docs.body.documents.length >= 6);

        // 8. Guidance
        const guidance = await fetchJson('/api/admissions/guidance');
        assert.equal(guidance.status, 200);
        assert.equal(guidance.body.guidance.pipelineStages.length, 6);
    });

    t.after(async () => {
        if (server) await new Promise((resolve) => server.close(resolve));
        const db = getDb();
        if (db && typeof db.close === 'function') {
            await new Promise((resolve) => db.close(() => resolve()));
        }
        try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
    });

});
