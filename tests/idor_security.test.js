const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const testDbPath = path.join(__dirname, 'test_idor_security.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { createApp, initDB } = require('../server');
const { run, get, getDb } = require('../src/db/sqlite');
const { provisionAdminAccount, issueSessionToken } = require('../src/services/auth_service');

let server;
let baseUrl;
let studentAToken;
let studentBToken;
let counsellor1Token;
let counsellor2Token;
let adminToken;
let oppId;
let hackId;
let notifBId;
let caseAId;

test.before(async () => {
    await initDB();

    const admin = await provisionAdminAccount({
        username: 'idoradmin',
        email: 'idoradmin@mycollegio.in',
        fullName: 'IDOR Admin',
        password: 'AdminStrongPassword1',
        department: 'Security Ops',
        superAdmin: true
    });
    adminToken = (await issueSessionToken({ id: admin.id, role: 'super_admin' }, { ipAddress: '127.0.0.1', userAgent: 'idor-test' })).token;

    const sA = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Student A', 'student.a.idor@test.in', 'student', 'active', 'approved', 1)`
    );
    studentAToken = (await issueSessionToken({ id: sA.lastID, role: 'student' }, { ipAddress: '127.0.0.1', userAgent: 'idor-test' })).token;

    const sB = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Student B', 'student.b.idor@test.in', 'student', 'active', 'approved', 1)`
    );
    studentBToken = (await issueSessionToken({ id: sB.lastID, role: 'student' }, { ipAddress: '127.0.0.1', userAgent: 'idor-test' })).token;

    const c1 = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Counsellor One', 'counsellor1.idor@test.in', 'counsellor', 'active', 'approved', 1)`
    );
    counsellor1Token = (await issueSessionToken({ id: c1.lastID, role: 'counsellor' }, { ipAddress: '127.0.0.1', userAgent: 'idor-test' })).token;

    const c2 = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Counsellor Two', 'counsellor2.idor@test.in', 'counsellor', 'active', 'approved', 1)`
    );
    counsellor2Token = (await issueSessionToken({ id: c2.lastID, role: 'counsellor' }, { ipAddress: '127.0.0.1', userAgent: 'idor-test' })).token;

    const existingOpp = await get('SELECT id FROM opportunities LIMIT 1');
    if (existingOpp) {
        oppId = existingOpp.id;
    } else {
        oppId = 'opp-idor-1';
        await run(
            `INSERT INTO opportunities (id, title, organizer, opportunity_type, source_platform, original_registration_url, registration_deadline, is_active)
             VALUES (?, 'IDOR Test Hack', 'TestOrg', 'Hackathon', 'Manual', 'https://example.com/hack', '2026-12-31', 1)`,
            [oppId]
        );
    }

    const existingHack = await get('SELECT id FROM hackathons LIMIT 1');
    if (existingHack) {
        hackId = existingHack.id;
    } else {
        const h = await run(
            `INSERT INTO hackathons (title, organizer, category, registration_deadline, registration_url, status, verification_status)
             VALUES ('Saved Hack 1', 'TestOrg', 'College Hackathons', '2026-12-31', 'https://example.com/h1', 'Open', 'verified')`
        );
        hackId = h.lastID;
    }

    const nB = await run(
        `INSERT INTO notifications (user_email, category, title, message, is_read)
         VALUES ('student.b.idor@test.in', 'alert', 'Private Alert', 'For Student B only', 0)`
    );
    notifBId = nB.lastID;

    await run(
        `INSERT INTO choice_filling_requests (id, student_name, student_email, student_phone, exam, rank, category, home_state)
         VALUES (1, 'Student A', 'student.a.idor@test.in', '9999999999', 'JEE Main', 12000, 'OPEN', 'Uttar Pradesh')`
    );

    const cs = await run(
        `INSERT INTO choice_filling_cases (id, student_name, student_email, student_phone, exam, rank, home_state, assigned_counsellor_email, status)
         VALUES (1, 'Student A', 'student.a.idor@test.in', '9999999999', 'JEE Main', 12000, 'Uttar Pradesh', 'counsellor1.idor@test.in', 'reviewing')`
    );
    caseAId = cs.lastID;

    const rec = await run(
        `INSERT INTO choice_filling_recommendations (case_id, counsellor_summary, ambitious_count, realistic_count, safe_count, version)
         VALUES (?, 'Summary', 1, 1, 1, 1)`,
        [caseAId]
    );
    await run(
        `INSERT INTO choice_filling_colleges (recommendation_id, priority_order, college_name, branch_name, category_tier, why_recommended)
         VALUES (?, 1, 'IIT Kanpur', 'CSE', 'Ambitious', 'Top CSE placement track record')`,
        [rec.lastID]
    );

    const app = createApp();
    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });
});

test.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => getDb().close(() => resolve()));
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});

test('1. Unauthenticated requests return 401 for all private operations', async () => {
    const checks = [
        ['POST', `/api/opportunities/${oppId}/save`, {}],
        ['DELETE', `/api/opportunities/${oppId}/save`, null],
        ['GET', '/api/opportunities/student/saved', null],
        ['GET', '/api/notifications', null],
        ['POST', `/api/notifications/${notifBId}/read`, {}],
        ['GET', '/api/notifications/preferences', null],
        ['PUT', '/api/notifications/preferences', { email_enabled: 0 }],
        ['GET', '/api/hackathons/saved', null],
        ['POST', '/api/hackathons/save', { hackathon_id: hackId }],
        ['POST', '/api/choice-filling/cases', { rank: 5000, home_state: 'Delhi' }],
        ['GET', `/api/choice-filling/cases/${caseAId}`, null],
        ['GET', `/api/choice-filling/cases/${caseAId}/export?format=json`, null],
        ['POST', `/api/choice-filling/cases/${caseAId}/messages`, { message: 'hi' }]
    ];

    for (const [method, urlPath, body] of checks) {
        const res = await fetch(`${baseUrl}${urlPath}`, {
            method,
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined
        });
        assert.equal(res.status, 401, `Expected 401 for ${method} ${urlPath}, got ${res.status}`);
    }
});

test('2-3. Notifications & preferences enforce strict user ownership (403 on cross-user access)', async () => {
    const readOtherList = await fetch(`${baseUrl}/api/notifications?email=student.b.idor@test.in`, {
        headers: { Authorization: `Bearer ${studentAToken}` }
    });
    assert.equal(readOtherList.status, 403);

    const markOtherRead = await fetch(`${baseUrl}/api/notifications/${notifBId}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentAToken}` }
    });
    assert.equal(markOtherRead.status, 403);

    const readOtherPrefs = await fetch(`${baseUrl}/api/notifications/preferences?email=student.b.idor@test.in`, {
        headers: { Authorization: `Bearer ${studentAToken}` }
    });
    assert.equal(readOtherPrefs.status, 403);

    const updateOtherPrefs = await fetch(`${baseUrl}/api/notifications/preferences`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentAToken}` },
        body: JSON.stringify({ email: 'student.b.idor@test.in', email_enabled: 0 })
    });
    assert.equal(updateOtherPrefs.status, 403);

    // Owner Student B can read & mark own notification read
    const ownerList = await fetch(`${baseUrl}/api/notifications`, {
        headers: { Authorization: `Bearer ${studentBToken}` }
    });
    assert.equal(ownerList.status, 200);
    const ownerData = await ownerList.json();
    assert.equal(ownerData.notifications.length, 1);

    const ownerRead = await fetch(`${baseUrl}/api/notifications/${notifBId}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentBToken}` }
    });
    assert.equal(ownerRead.status, 200);
});

test('4-5. Opportunities saved endpoints enforce session identity & reject cross-student requests', async () => {
    const saveForOther = await fetch(`${baseUrl}/api/opportunities/${oppId}/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentAToken}` },
        body: JSON.stringify({ student_email: 'student.b.idor@test.in' })
    });
    assert.equal(saveForOther.status, 403);

    const listOther = await fetch(`${baseUrl}/api/opportunities/student/saved?email=student.b.idor@test.in`, {
        headers: { Authorization: `Bearer ${studentAToken}` }
    });
    assert.equal(listOther.status, 403);

    const deleteOther = await fetch(`${baseUrl}/api/opportunities/${oppId}/save?student_email=student.b.idor@test.in`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${studentAToken}` }
    });
    assert.equal(deleteOther.status, 403);

    // Legitimate Student A save, list, delete
    const saveOwn = await fetch(`${baseUrl}/api/opportunities/${oppId}/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentAToken}` },
        body: JSON.stringify({})
    });
    assert.equal(saveOwn.status, 200);

    const listOwn = await fetch(`${baseUrl}/api/opportunities/student/saved`, {
        headers: { Authorization: `Bearer ${studentAToken}` }
    });
    assert.equal(listOwn.status, 200);
    const listOwnData = await listOwn.json();
    assert.equal(listOwnData.saved.length, 1);

    const delOwn = await fetch(`${baseUrl}/api/opportunities/${oppId}/save`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${studentAToken}` }
    });
    assert.equal(delOwn.status, 200);
});

test('6 & 13. Saved hackathons enforce ownership while public submission stays moderated', async () => {
    const saveOther = await fetch(`${baseUrl}/api/hackathons/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentAToken}` },
        body: JSON.stringify({ student_email: 'student.b.idor@test.in', hackathon_id: hackId })
    });
    assert.equal(saveOther.status, 403);

    const listOther = await fetch(`${baseUrl}/api/hackathons/saved?email=student.b.idor@test.in`, {
        headers: { Authorization: `Bearer ${studentAToken}` }
    });
    assert.equal(listOther.status, 403);

    const saveOwn = await fetch(`${baseUrl}/api/hackathons/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentAToken}` },
        body: JSON.stringify({ hackathon_id: hackId })
    });
    assert.equal(saveOwn.status, 200);

    // Public hackathon submission still works and forces pending_review
    const pubSub = await fetch(`${baseUrl}/api/hackathons/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            title: 'Community Campus Hack',
            organizer: 'Student Club',
            registration_deadline: '2026-12-30',
            registration_url: 'https://example.com/community-hack'
        })
    });
    assert.equal(pubSub.status, 200);
    const pubData = await pubSub.json();
    const row = await get('SELECT verification_status, is_featured FROM hackathons WHERE id = ?', [pubData.id]);
    assert.equal(row.verification_status, 'pending_review');
    assert.equal(row.is_featured, 0);
});

test('7-12. Choice-filling cases enforce student, assigned-counsellor, and admin isolation', async () => {
    // Student B cannot view, export, or message Student A's case
    const readOther = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}`, {
        headers: { Authorization: `Bearer ${studentBToken}` }
    });
    assert.equal(readOther.status, 403);

    const exportOther = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}/export?format=json`, {
        headers: { Authorization: `Bearer ${studentBToken}` }
    });
    assert.equal(exportOther.status, 403);

    const msgOther = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentBToken}` },
        body: JSON.stringify({ message: 'Snooping' })
    });
    assert.equal(msgOther.status, 403);

    // Unassigned Counsellor 2 cannot access caseAId
    const c2Read = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}`, {
        headers: { Authorization: `Bearer ${counsellor2Token}` }
    });
    assert.equal(c2Read.status, 403);

    // Student B and Counsellor 2 cannot create recommendations
    const recStudent = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}/recommendations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentBToken}` },
        body: JSON.stringify({ choices: [{ college_name: 'X', branch_name: 'Y', category_tier: 'Safe' }] })
    });
    assert.equal(recStudent.status, 403);

    const recC2 = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}/recommendations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${counsellor2Token}` },
        body: JSON.stringify({ choices: [{ college_name: 'X', branch_name: 'Y', category_tier: 'Safe' }] })
    });
    assert.equal(recC2.status, 403);

    // Legitimate Student A, assigned Counsellor 1, and Admin retain access
    const studentRead = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}`, {
        headers: { Authorization: `Bearer ${studentAToken}` }
    });
    assert.equal(studentRead.status, 200);

    const studentExport = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}/export?format=csv`, {
        headers: { Authorization: `Bearer ${studentAToken}` }
    });
    assert.equal(studentExport.status, 200);

    const studentMsg = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentAToken}` },
        body: JSON.stringify({ message: 'Please prioritize CSE' })
    });
    assert.equal(studentMsg.status, 200);

    const c1Read = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}`, {
        headers: { Authorization: `Bearer ${counsellor1Token}` }
    });
    assert.equal(c1Read.status, 200);

    const adminRead = await fetch(`${baseUrl}/api/choice-filling/cases/${caseAId}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminRead.status, 200);
});
