const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const testDbPath = path.join(__dirname, 'test_security_routes.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { createApp, initDB } = require('../server');
const { run, get, getDb } = require('../src/db/sqlite');
const { provisionAdminAccount, issueSessionToken } = require('../src/services/auth_service');

let server;
let baseUrl;
let student1Token;
let student2Token;
let mentor1Token;
let mentor2Token;
let adminToken;
let senior1Id;
let booking1Id;
let reportingReqId;

test.before(async () => {
    await initDB();

    const admin = await provisionAdminAccount({
        username: 'secroutesadmin',
        email: 'secroutesadmin@mycollegio.in',
        fullName: 'Security Routes Admin',
        password: 'AdminStrongPassword1',
        department: 'Security Ops',
        superAdmin: true
    });
    adminToken = (await issueSessionToken({ id: admin.id, role: 'super_admin' }, { ipAddress: '127.0.0.1', userAgent: 'sec-test' })).token;

    const s1 = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Student Alpha', 'alpha.sec@test.in', 'student', 'active', 'approved', 1)`
    );
    student1Token = (await issueSessionToken({ id: s1.lastID, role: 'student' }, { ipAddress: '127.0.0.1', userAgent: 'sec-test' })).token;

    const s2 = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Student Beta', 'beta.sec@test.in', 'student', 'active', 'approved', 1)`
    );
    student2Token = (await issueSessionToken({ id: s2.lastID, role: 'student' }, { ipAddress: '127.0.0.1', userAgent: 'sec-test' })).token;

    const m1 = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Mentor One', 'mentor1.sec@test.in', 'senior', 'active', 'approved', 1)`
    );
    mentor1Token = (await issueSessionToken({ id: m1.lastID, role: 'senior' }, { ipAddress: '127.0.0.1', userAgent: 'sec-test' })).token;

    const m2 = await run(
        `INSERT INTO users (name, email, role, status, approval_status, email_verified)
         VALUES ('Mentor Two', 'mentor2.sec@test.in', 'senior', 'active', 'approved', 1)`
    );
    mentor2Token = (await issueSessionToken({ id: m2.lastID, role: 'senior' }, { ipAddress: '127.0.0.1', userAgent: 'sec-test' })).token;

    const sr = await run(
        `INSERT INTO seniors (name, email, phone, college_name, branch, year_of_study, is_verified, status)
         VALUES ('Mentor One', 'mentor1.sec@test.in', '+919999900001', 'IIT Delhi', 'CSE', '4th Year', 1, 'active')`
    );
    senior1Id = sr.lastID;

    const bk = await run(
        `INSERT INTO senior_bookings (booking_code, senior_id, student_name, student_email, student_phone, topics_to_discuss, session_date, session_time, status)
         VALUES ('BK-SEC-001', ?, 'Student Alpha', 'alpha.sec@test.in', '+919999900002', 'Branch and college guidance', '2026-12-20', '10:00', 'confirmed')`,
        [senior1Id]
    );
    booking1Id = bk.lastID;

    const rep = await run(
        `INSERT INTO reporting_assistance_requests (student_name, student_email, student_phone, allotted_college, allotted_branch, expected_reporting_date, status)
         VALUES ('Student Alpha', 'alpha.sec@test.in', '+919999900002', 'IIT Delhi', 'Computer Science', '2026-12-22', 'pending')`
    );
    reportingReqId = rep.lastID;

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

test('1. POST /api/subscriptions/unlock requires auth and ignores spoofed student_email', async () => {
    const unauth = await fetch(`${baseUrl}/api/subscriptions/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ student_email: 'victim@test.in', plan_name: 'Senior Insider' })
    });
    assert.equal(unauth.status, 401);

    const authRes = await fetch(`${baseUrl}/api/subscriptions/unlock`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${student1Token}`
        },
        body: JSON.stringify({ student_email: 'beta.sec@test.in', plan_name: 'Senior Insider', amount: 499 })
    });
    assert.equal(authRes.status, 200);

    const victimSub = await get(`SELECT id FROM subscriptions WHERE student_email = 'beta.sec@test.in'`);
    assert.equal(victimSub, undefined);
    const ownSub = await get(`SELECT id FROM subscriptions WHERE student_email = 'alpha.sec@test.in'`);
    assert.ok(ownSub);
});

test('2. POST /api/counselling/reporting-assistance/:id/assign enforces Admin RBAC & validates ID', async () => {
    const unauth = await fetch(`${baseUrl}/api/counselling/reporting-assistance/${reportingReqId}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assigned_senior_name: 'Hijacked' })
    });
    assert.equal(unauth.status, 401);

    const studentAttempt = await fetch(`${baseUrl}/api/counselling/reporting-assistance/${reportingReqId}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({ assigned_senior_name: 'Hijacked' })
    });
    assert.equal(studentAttempt.status, 403);

    const badId = await fetch(`${baseUrl}/api/counselling/reporting-assistance/notanumber/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ assigned_senior_name: 'Mentor One' })
    });
    assert.equal(badId.status, 400);

    const adminOk = await fetch(`${baseUrl}/api/counselling/reporting-assistance/${reportingReqId}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ assigned_senior_id: senior1Id, assigned_senior_name: 'Mentor One', status: 'assigned' })
    });
    assert.equal(adminOk.status, 200);
});

test('3. POST /api/counselling/feedback requires auth and binds student_email to session user', async () => {
    const unauth = await fetch(`${baseUrl}/api/counselling/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: 5, feedback_text: 'Spam' })
    });
    assert.equal(unauth.status, 401);

    const ok = await fetch(`${baseUrl}/api/counselling/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({ student_email: 'beta.sec@test.in', rating: 5, feedback_text: 'Helpful session!' })
    });
    assert.equal(ok.status, 200);
    const saved = await get(`SELECT student_email FROM counsellor_feedback ORDER BY id DESC LIMIT 1`);
    assert.equal(saved.student_email, 'alpha.sec@test.in');
});

test('4. GET /api/bookings/senior/:id enforces auth and mentor ownership', async () => {
    const unauth = await fetch(`${baseUrl}/api/bookings/senior/${senior1Id}`);
    assert.equal(unauth.status, 401);

    const studentForbidden = await fetch(`${baseUrl}/api/bookings/senior/${senior1Id}`, {
        headers: { Authorization: `Bearer ${student1Token}` }
    });
    assert.equal(studentForbidden.status, 403);

    const otherMentorForbidden = await fetch(`${baseUrl}/api/bookings/senior/${senior1Id}`, {
        headers: { Authorization: `Bearer ${mentor2Token}` }
    });
    assert.equal(otherMentorForbidden.status, 403);

    const ownerOk = await fetch(`${baseUrl}/api/bookings/senior/${senior1Id}`, {
        headers: { Authorization: `Bearer ${mentor1Token}` }
    });
    assert.equal(ownerOk.status, 200);
    const ownerData = await ownerOk.json();
    assert.equal(ownerData.bookings.length, 1);

    const adminOk = await fetch(`${baseUrl}/api/bookings/senior/${senior1Id}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminOk.status, 200);
});

test('5. POST /api/bookings/:id/status enforces participant ownership and role restrictions', async () => {
    const unauth = await fetch(`${baseUrl}/api/bookings/${booking1Id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled' })
    });
    assert.equal(unauth.status, 401);

    const otherStudent = await fetch(`${baseUrl}/api/bookings/${booking1Id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student2Token}` },
        body: JSON.stringify({ status: 'cancelled' })
    });
    assert.equal(otherStudent.status, 403);

    // Student cannot self-mark completed or alter zoom_join_url
    const studentComplete = await fetch(`${baseUrl}/api/bookings/${booking1Id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({ status: 'completed' })
    });
    assert.equal(studentComplete.status, 403);

    // Assigned mentor can mark completed
    const mentorComplete = await fetch(`${baseUrl}/api/bookings/${booking1Id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mentor1Token}` },
        body: JSON.stringify({ status: 'completed' })
    });
    assert.equal(mentorComplete.status, 200);
});

test('6. POST /api/bookings/:id/feedback enforces auth and booking student ownership', async () => {
    const unauth = await fetch(`${baseUrl}/api/bookings/${booking1Id}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: 5, feedback_text: 'Unauth' })
    });
    assert.equal(unauth.status, 401);

    const otherStudent = await fetch(`${baseUrl}/api/bookings/${booking1Id}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student2Token}` },
        body: JSON.stringify({ rating: 1, feedback_text: 'Review bomb' })
    });
    assert.equal(otherStudent.status, 403);

    const ownerOk = await fetch(`${baseUrl}/api/bookings/${booking1Id}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({ rating: 5, feedback_text: 'Great guidance!' })
    });
    assert.equal(ownerOk.status, 200);
});

test('7. vercel.json includes /feedback rewrite and index.html reset password form is accessible', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
    const fbRewrite = vercel.rewrites.find((r) => r.source === '/feedback');
    assert.ok(fbRewrite);
    assert.equal(fbRewrite.destination, '/feedback.html');

    const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
    assert.match(indexHtml, /<form id="resetCompleteFields"[^>]*>/);
    assert.match(indexHtml, /id="resetNewPassword"[^>]*autocomplete="new-password"/);
    assert.match(indexHtml, /id="loginEmail"[^>]*autocomplete="username"/);
});
