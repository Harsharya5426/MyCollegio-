const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const testDbPath = path.join(__dirname, 'test_feedback.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { createApp, initDB } = require('../server');
const { run, getDb } = require('../src/db/sqlite');
const { provisionAdminAccount, issueSessionToken } = require('../src/services/auth_service');

let server;
let baseUrl;
let student1Token;
let student2Token;
let mentorToken;
let adminToken;
let studentFeedbackId;
let mentorFeedbackId;

test.before(async () => {
    await initDB();

    const admin = await provisionAdminAccount({
        username: 'fbadmin',
        email: 'fbadmin@mycollegio.in',
        fullName: 'Feedback Admin',
        password: 'AdminStrongPassword1',
        department: 'Platform Ops',
        superAdmin: true
    });
    adminToken = (await issueSessionToken({ id: admin.id, role: 'super_admin' }, { ipAddress: '127.0.0.1', userAgent: 'feedback-test' })).token;

    const s1 = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Student One', 'student1.fb@test.in', 'student', 'active', 'approved', 1)`
    );
    student1Token = (await issueSessionToken({ id: s1.lastID, role: 'student' }, { ipAddress: '127.0.0.1', userAgent: 'feedback-test' })).token;

    const s2 = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Student Two', 'student2.fb@test.in', 'student', 'active', 'approved', 1)`
    );
    student2Token = (await issueSessionToken({ id: s2.lastID, role: 'student' }, { ipAddress: '127.0.0.1', userAgent: 'feedback-test' })).token;

    const m1 = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Mentor One', 'mentor1.fb@test.in', 'senior', 'active', 'approved', 1)`
    );
    mentorToken = (await issueSessionToken({ id: m1.lastID, role: 'senior' }, { ipAddress: '127.0.0.1', userAgent: 'feedback-test' })).token;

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

test('1. Unauthenticated requests to feedback APIs return 401', async () => {
    const postRes = await fetch(`${baseUrl}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            category: 'general',
            rating: 5,
            subject: 'Unauth test',
            description: 'Should be rejected with 401.'
        })
    });
    assert.equal(postRes.status, 401);

    const mineRes = await fetch(`${baseUrl}/api/feedback/mine`);
    assert.equal(mineRes.status, 401);

    const adminRes = await fetch(`${baseUrl}/api/feedback/admin`);
    assert.equal(adminRes.status, 401);
});

test('2. Student can submit valid feedback and server ignores spoofed role/user_id', async () => {
    const res = await fetch(`${baseUrl}/api/feedback`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${student1Token}`
        },
        body: JSON.stringify({
            user_role: 'senior',
            user_id: 9999,
            category: 'feature_request',
            rating: 5,
            subject: 'Add dark mode toggle on predictor',
            description: 'The college predictor works well, and a dark mode toggle would help at night.',
            suggestions: 'Add a toggle in the top navbar.',
            pageOrFeature: 'College Predictor'
        })
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.feedback.user_role, 'student');
    assert.equal(data.feedback.status, 'new');
    assert.equal(data.feedback.rating, 5);
    studentFeedbackId = data.feedback.id;
});

test('3. Duplicate feedback submission within 5 minutes is rejected with 409', async () => {
    const res = await fetch(`${baseUrl}/api/feedback`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${student1Token}`
        },
        body: JSON.stringify({
            category: 'feature_request',
            rating: 5,
            subject: 'Add dark mode toggle on predictor',
            description: 'The college predictor works well, and a dark mode toggle would help at night.'
        })
    });
    assert.equal(res.status, 409);
});

test('4. Validation rejects missing fields, out-of-range ratings, and oversized text', async () => {
    const badRatingLow = await fetch(`${baseUrl}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({
            category: 'general',
            rating: 0,
            subject: 'Low rating',
            description: 'Rating zero should fail validation.'
        })
    });
    assert.equal(badRatingLow.status, 400);

    const badRatingHigh = await fetch(`${baseUrl}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({
            category: 'general',
            rating: 6,
            subject: 'High rating',
            description: 'Rating six should fail validation.'
        })
    });
    assert.equal(badRatingHigh.status, 400);

    const oversized = await fetch(`${baseUrl}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({
            category: 'bug_report',
            rating: 2,
            subject: 'Oversized description',
            description: 'a'.repeat(2001)
        })
    });
    assert.equal(oversized.status, 400);

    const missingSubject = await fetch(`${baseUrl}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({
            category: 'bug_report',
            rating: 3,
            description: 'Missing subject should return 400.'
        })
    });
    assert.equal(missingSubject.status, 400);
});

test('5. Mentor can submit valid feedback and receives user_role=senior', async () => {
    const res = await fetch(`${baseUrl}/api/feedback`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mentorToken}`
        },
        body: JSON.stringify({
            category: 'ux',
            rating: 4,
            subject: 'Mentor availability calendar spacing',
            description: 'Slot selection works nicely on desktop, could use slightly larger tap targets on mobile.',
            pageOrFeature: 'Mentor Dashboard'
        })
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.feedback.user_role, 'senior');
    mentorFeedbackId = data.feedback.id;
});

test('6. Cross-user isolation on GET /api/feedback/mine', async () => {
    const s1Mine = await fetch(`${baseUrl}/api/feedback/mine`, {
        headers: { Authorization: `Bearer ${student1Token}` }
    });
    assert.equal(s1Mine.status, 200);
    const s1Data = await s1Mine.json();
    assert.equal(s1Data.feedback.length, 1);
    assert.equal(s1Data.feedback[0].id, studentFeedbackId);

    const s2Mine = await fetch(`${baseUrl}/api/feedback/mine`, {
        headers: { Authorization: `Bearer ${student2Token}` }
    });
    assert.equal(s2Mine.status, 200);
    const s2Data = await s2Mine.json();
    assert.equal(s2Data.feedback.length, 0);
});

test('7. Non-admin users receive 403 on admin feedback endpoints', async () => {
    const studentGet = await fetch(`${baseUrl}/api/feedback/admin`, {
        headers: { Authorization: `Bearer ${student1Token}` }
    });
    assert.equal(studentGet.status, 403);

    const mentorPatch = await fetch(`${baseUrl}/api/feedback/admin/${studentFeedbackId}`, {
        method: 'PATCH',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mentorToken}`
        },
        body: JSON.stringify({ status: 'resolved' })
    });
    assert.equal(mentorPatch.status, 403);
});

test('8. Admin can filter feedback and update status & admin_response', async () => {
    const filterMentor = await fetch(`${baseUrl}/api/feedback/admin?role=senior&rating=4`, {
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(filterMentor.status, 200);
    const filteredData = await filterMentor.json();
    assert.equal(filteredData.feedback.length, 1);
    assert.equal(filteredData.feedback[0].id, mentorFeedbackId);

    const searchStudent = await fetch(`${baseUrl}/api/feedback/admin?search=dark+mode`, {
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(searchStudent.status, 200);
    const searchData = await searchStudent.json();
    assert.equal(searchData.feedback.length, 1);
    assert.equal(searchData.feedback[0].id, studentFeedbackId);

    const patchRes = await fetch(`${baseUrl}/api/feedback/admin/${studentFeedbackId}`, {
        method: 'PATCH',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({
            status: 'resolved',
            adminResponse: 'Dark mode toggle has been added to our upcoming UI sprint.'
        })
    });
    assert.equal(patchRes.status, 200);
    const patchData = await patchRes.json();
    assert.equal(patchData.feedback.status, 'resolved');
    assert.match(patchData.feedback.admin_response, /upcoming UI sprint/);

    // Student sees admin response in /api/feedback/mine
    const mineRes = await fetch(`${baseUrl}/api/feedback/mine`, {
        headers: { Authorization: `Bearer ${student1Token}` }
    });
    const mineData = await mineRes.json();
    assert.equal(mineData.feedback[0].status, 'resolved');
    assert.match(mineData.feedback[0].admin_response, /upcoming UI sprint/);
});

test('9. Footer includes Share Feedback link and /feedback serves feedback.html', async () => {
    const footerJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'footer.js'), 'utf8');
    assert.match(footerJs, /href="\/feedback"/);
    assert.match(footerJs, /Share Feedback/);

    const pageRes = await fetch(`${baseUrl}/feedback`);
    assert.equal(pageRes.status, 200);
    const html = await pageRes.text();
    assert.match(html, /Share Platform Feedback/);
});
