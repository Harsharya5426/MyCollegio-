const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const testDbPath = path.join(__dirname, 'test_rbac_auth.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { createApp, initDB } = require('../server');
const { run, get, all, getDb } = require('../src/db/sqlite');
const { provisionAdminAccount } = require('../src/services/auth_service');

let server;
let baseUrl;
let studentToken;
let studentCookieJar = '';
let studentCsrfToken = '';
let mentorUserId;
let mentorToken;
let adminToken;

test.before(async () => {
    await initDB();
    await provisionAdminAccount({
        username: 'secadmin',
        email: 'secadmin@mycollegio.in',
        fullName: 'Security Super Admin',
        password: 'AdminStrongPassword1',
        department: 'Security Ops',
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
});

test.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => getDb().close(() => resolve()));
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});

test('1. Student 10-field registration, uniqueness checks, email verification & login', async () => {
    // Missing mandatory fields rejected
    const incomplete = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: 'Incomplete Student', email: 'inc@test.in' })
    });
    assert.equal(incomplete.status, 400);

    const payload = {
        fullName: 'Ananya Verma',
        studentId: 'STU-2026-101',
        email: 'ananya.verma@ietlucknow.ac.in',
        mobileNumber: '+919811122233',
        collegeName: 'IET Lucknow',
        department: 'Computer Science',
        course: 'B.Tech',
        yearOfStudy: '2nd Year',
        password: 'StudentPassword1',
        confirmPassword: 'StudentPassword1',
        termsAccepted: true
    };

    const reg = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    assert.equal(reg.status, 201);
    const regData = await reg.json();
    assert.equal(regData.success, true);
    assert.ok(regData.devEmailOtp);

    // Duplicate email rejected (409)
    const dupEmail = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, studentId: 'STU-2026-102', mobileNumber: '+919811122234' })
    });
    assert.equal(dupEmail.status, 409);

    // Duplicate studentId rejected (409)
    const dupId = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, email: 'other@ietlucknow.ac.in', mobileNumber: '+919811122235' })
    });
    assert.equal(dupId.status, 409);

    // Cannot log in before verifying email
    const unverifiedLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            identifier: payload.email,
            password: payload.password,
            role: 'student',
            requireEmailVerified: true
        })
    });
    assert.ok([403, 404].includes(unverifiedLogin.status));

    // Verify via 6-digit email OTP
    const verRes = await fetch(`${baseUrl}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp: regData.devEmailOtp, email: payload.email })
    });
    assert.equal(verRes.status, 200);

    // Login succeeds and issues HttpOnly cookie + CSRF cookie
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            identifier: payload.email,
            password: payload.password,
            role: 'student',
            rememberMe: true,
            requireEmailVerified: true
        })
    });
    assert.equal(loginRes.status, 200);
    const setCookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [];
    const sessionC = setCookies.find(c => c.startsWith('mc_session='));
    const csrfC = setCookies.find(c => c.startsWith('mc_csrf='));
    assert.ok(sessionC && sessionC.includes('HttpOnly'), 'Session cookie must be HttpOnly');
    assert.ok(csrfC, 'CSRF cookie must be issued');
    studentCookieJar = `${sessionC.split(';')[0]}; ${csrfC.split(';')[0]}`;
    studentCsrfToken = decodeURIComponent(csrfC.split(';')[0].split('=')[1]);

    const loginData = await loginRes.json();
    studentToken = loginData.token;
    assert.equal(loginData.user.role, 'student');
});

test('2. Cookie-based CSRF enforcement on mutations and Role Portal isolation', async () => {
    // Mutating request using cookie auth WITHOUT X-CSRF-Token header -> 403
    const noCsrf = await fetch(`${baseUrl}/api/auth/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookieJar },
        body: JSON.stringify({ home_state: 'Uttar Pradesh' })
    });
    assert.equal(noCsrf.status, 403);

    // With valid X-CSRF-Token header -> 200
    const withCsrf = await fetch(`${baseUrl}/api/auth/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookieJar, 'X-CSRF-Token': studentCsrfToken },
        body: JSON.stringify({ home_state: 'Uttar Pradesh' })
    });
    assert.equal(withCsrf.status, 200);

    // Student cannot access admin routes
    const studentOnAdmin = await fetch(`${baseUrl}/api/admin/users`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(studentOnAdmin.status, 403);
});

test('3. Administrator registration disabled publicly & Admin Login requires 2FA', async () => {
    const pubAdmin = await fetch(`${baseUrl}/api/auth/register/admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'rogue@mycollegio.in', password: 'StrongPassword1' })
    });
    assert.equal(pubAdmin.status, 403);

    // Admin login step 1 via username
    const step1 = await fetch(`${baseUrl}/api/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'secadmin', password: 'AdminStrongPassword1' })
    });
    assert.equal(step1.status, 200);
    const s1Data = await step1.json();
    assert.equal(s1Data.requires2FA, true);
    assert.equal(s1Data.token, undefined);
    assert.ok(s1Data.challengeId && s1Data.dev2faOtp);

    // Wrong 2FA code rejected
    const bad2fa = await fetch(`${baseUrl}/api/auth/admin/verify-2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId: s1Data.challengeId, otp: '000000' })
    });
    assert.equal(bad2fa.status, 401);

    // Valid 2FA code issues admin session
    const good2fa = await fetch(`${baseUrl}/api/auth/admin/verify-2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId: s1Data.challengeId, otp: s1Data.dev2faOtp })
    });
    assert.equal(good2fa.status, 200);
    const g2Data = await good2fa.json();
    assert.ok(g2Data.token);
    assert.equal(g2Data.user.role, 'super_admin');
    adminToken = g2Data.token;
});

test('4. Mentor 11-field registration, uniqueness, pending approval block & Admin approval unlock', async () => {
    const mentorPayload = {
        fullName: 'Vikram Singh',
        email: 'vikram.singh@nitt.edu',
        mobileNumber: '+919822233344',
        mentorId: 'NITT-MNT-909',
        organizationName: 'NIT Trichy',
        department: 'Electronics',
        areaOfExpertise: 'JoSAA Counselling & VLSI Placements',
        yearsOfExperience: 4,
        qualification: 'M.Tech VLSI',
        password: 'MentorPassword1',
        confirmPassword: 'MentorPassword1',
        termsAccepted: true
    };

    const mReg = await fetch(`${baseUrl}/api/auth/register/mentor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mentorPayload)
    });
    assert.equal(mReg.status, 201);
    const mRegData = await mReg.json();
    assert.equal(mRegData.pendingApproval, true);

    // Duplicate Mentor ID rejected (409)
    const dupMid = await fetch(`${baseUrl}/api/auth/register/mentor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...mentorPayload, email: 'other.mentor@nitt.edu', mobileNumber: '+919822233345' })
    });
    assert.equal(dupMid.status, 409);

    // Verify mentor email
    const mVer = await fetch(`${baseUrl}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: mRegData.verificationToken })
    });
    const mVerData = await mVer.json();
    mentorUserId = mVerData.user.id;

    // Pending mentor can log in to explore the website, flagged with pendingApproval: true
    const pendingLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: mentorPayload.email, password: mentorPayload.password, role: 'mentor' })
    });
    assert.equal(pendingLogin.status, 200);
    const pData = await pendingLogin.json();
    assert.equal(pData.pendingApproval, true);
    assert.equal(pData.user.approval_status, 'pending');

    // Admin approves mentor
    const approveRes = await fetch(`${baseUrl}/api/admin/mentors/${mentorUserId}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(approveRes.status, 200);

    // Approved mentor can now sign in
    const mLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: mentorPayload.email, password: mentorPayload.password, role: 'mentor' })
    });
    assert.equal(mLogin.status, 200);
    const mLoginData = await mLogin.json();
    mentorToken = mLoginData.token;
    assert.equal(mLoginData.user.role, 'senior');

    // Mentor still cannot access Admin endpoints
    const mentorOnAdmin = await fetch(`${baseUrl}/api/admin/login-logs`, {
        headers: { Authorization: `Bearer ${mentorToken}` }
    });
    assert.equal(mentorOnAdmin.status, 403);
});

test('5. Brute-force account lockout, idle session timeout, suspension & security activity logs', async () => {
    // 5 bad password attempts lock the student account
    for (let i = 0; i < 4; i++) {
        const fail = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: 'ananya.verma@ietlucknow.ac.in', password: 'WrongPassword9' })
        });
        assert.equal(fail.status, 401);
    }
    const fifth = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ananya.verma@ietlucknow.ac.in', password: 'WrongPassword9' })
    });
    assert.equal(fifth.status, 429);

    // Even right password is blocked while locked
    const lockedAttempt = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ananya.verma@ietlucknow.ac.in', password: 'StudentPassword1' })
    });
    assert.equal(lockedAttempt.status, 429);

    // Idle session expiration check
    await run("UPDATE user_sessions SET last_activity_at = datetime('now', '-5 hours') WHERE user_id = ?", [mentorUserId]);
    const expiredSessionRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${mentorToken}` }
    });
    assert.equal(expiredSessionRes.status, 401);

    // Admin suspends student -> existing token & new login immediately blocked
    const stuRow = await get("SELECT id FROM users WHERE email = 'ananya.verma@ietlucknow.ac.in'");
    const suspRes = await fetch(`${baseUrl}/api/admin/users/${stuRow.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'suspended', reason: 'Security review' })
    });
    assert.equal(suspRes.status, 200);

    const meSuspended = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(meSuspended.status, 401);

    // Security activity logs captured events without leaking passwords/OTPs
    const logsRes = await fetch(`${baseUrl}/api/admin/login-logs`, {
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(logsRes.status, 200);
    const logsData = await logsRes.json();
    assert.ok(logsData.logs.some(l => l.event_type === 'account_locked'));
    assert.ok(logsData.logs.some(l => l.event_type === 'admin_2fa_verified'));
    assert.ok(logsData.logs.some(l => l.event_type === 'mentor_approved'));
    const rawLogsStr = JSON.stringify(logsData.logs);
    assert.equal(rawLogsStr.includes('StudentPassword1'), false);
    assert.equal(rawLogsStr.includes('AdminStrongPassword1'), false);
});
