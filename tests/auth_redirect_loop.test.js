const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');

const TEST_DB_PATH = path.join(__dirname, '..', 'test_auth_redirect_loop.db');
try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
process.env.DB_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'production'; // Simulate production env over HTTP localhost!
process.env.DATABASE_URL = '';

const config = require('../src/config/env');
delete process.env.DATABASE_URL;
const { initDB, get } = require('../src/db/sqlite');
const { createApp } = require('../server');
const otpDeliveryService = require('../src/services/otp_delivery_service');

function extractCookies(setCookieHeaders = []) {
    const map = {};
    for (const h of setCookieHeaders) {
        const [pair] = h.split(';');
        const eqIdx = pair.indexOf('=');
        if (eqIdx > 0) {
            map[pair.slice(0, eqIdx).trim()] = pair.slice(eqIdx + 1).trim();
        }
    }
    return { map, rawHeaders: setCookieHeaders };
}

function cookieHeaderFromMap(map) {
    return Object.entries(map)
        .filter(([, v]) => v !== '')
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
}

async function runTests() {
    await initDB();

    // Capture OTP sent via Brevo/otpDeliveryService without external network call
    let lastCapturedOtp = null;
    otpDeliveryService.sendEmailOtp = async ({ otp }) => {
        lastCapturedOtp = otp;
        return { status: 'sent', messageId: 'test_brevo_msg_id' };
    };

    const app = createApp();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    let passed = 0;
    async function test(name, fn) {
        try {
            await fn();
            console.log(`  PASS: ${name}`);
            passed++;
        } catch (err) {
            console.error(`  FAIL: ${name}\n   `, err);
            process.exitCode = 1;
        }
    }

    try {
        const randDigits = String(Date.now()).slice(-8);
        const studentEmail = `student_${Date.now()}@example.com`;
        const studentPhone = `+9191${randDigits}`;
        const studentPass = 'StudentPass!99';
        const mentorEmail = `mentor_${Date.now()}@example.com`;
        const mentorPhone = `+9192${randDigits}`;
        const mentorPass = 'MentorPass!99';

        await test('1. Student registration creates pending record, sends 6-digit OTP, and blocks unverified login', async () => {
            lastCapturedOtp = null;
            const regRes = await fetch(`${baseUrl}/api/auth/register/student`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fullName: 'Test Student',
                    email: studentEmail,
                    mobileNumber: studentPhone,
                    password: studentPass,
                    confirmPassword: studentPass,
                    dreamCollege: 'IIT Bombay',
                    department: 'CSE',
                    course: 'B.Tech',
                    yearOfStudy: '1st Year',
                    termsAccepted: true
                })
            });
            const regData = await regRes.json();
            assert.strictEqual(regRes.status, 201);
            assert.strictEqual(regData.success, true);
            assert.ok(/^\d{6}$/.test(lastCapturedOtp), '6-digit OTP must be sent');

            // Unverified pending account must NOT be able to log in
            const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identifier: studentEmail, password: studentPass })
            });
            assert.strictEqual(loginRes.status, 404);
        });

        await test('2. Invalid OTP is rejected without activating account', async () => {
            const badOtpRes = await fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: studentEmail, otp: '000000' })
            });
            assert.strictEqual(badOtpRes.status, 400);
            assert.strictEqual(await get('SELECT id FROM users WHERE LOWER(email) = ?', [studentEmail]), undefined);
        });

        await test('3. Student OTP verification activates account, sets HTTP-compatible cookie, and redirects to /home.html', async () => {
            const verRes = await fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: studentEmail, otp: lastCapturedOtp })
            });
            const verData = await verRes.json();
            assert.strictEqual(verRes.status, 200);
            assert.strictEqual(verData.success, true);
            assert.strictEqual(verData.activated, true);
            assert.strictEqual(verData.redirectTo, '/home.html');
            assert.ok(verData.token, 'Session token must be issued');
            assert.strictEqual(verData.user.role, 'student');
            assert.ok(verData.user.student_id, 'Unique Enrollment ID must be generated');

            const setCookies = verRes.headers.getSetCookie();
            const { map, rawHeaders } = extractCookies(setCookies);
            assert.ok(map.mc_session, 'mc_session cookie must be set');
            assert.ok(rawHeaders.every((h) => !/;\s*Secure\b/i.test(h)), 'HTTP localhost must NOT set Secure flag even in NODE_ENV=production');

            // Verify cookie-only /api/auth/me (simulating browser refresh / new tab)
            const meRes = await fetch(`${baseUrl}/api/auth/me`, {
                headers: { Cookie: cookieHeaderFromMap(map) }
            });
            const meData = await meRes.json();
            assert.strictEqual(meRes.status, 200);
            assert.strictEqual(meData.success, true);
            assert.strictEqual(meData.user.email, studentEmail);
        });

        await test('4. Student login with email & password sets non-Secure HTTP cookie, persists /me, and logout revokes session', async () => {
            const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identifier: studentEmail, password: studentPass })
            });
            const loginData = await loginRes.json();
            assert.strictEqual(loginRes.status, 200);
            assert.strictEqual(loginData.success, true);

            const { map, rawHeaders } = extractCookies(loginRes.headers.getSetCookie());
            assert.ok(map.mc_session, 'mc_session cookie must be set on login');
            assert.ok(map.mc_csrf, 'mc_csrf cookie must be set on login');
            assert.ok(rawHeaders.every((h) => !/;\s*Secure\b/i.test(h)), 'HTTP localhost login must NOT set Secure cookie');

            // Refresh /me using cookie
            const meRes = await fetch(`${baseUrl}/api/auth/me`, {
                headers: { Cookie: cookieHeaderFromMap(map) }
            });
            assert.strictEqual(meRes.status, 200);

            // Logout with CSRF header + cookie
            const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
                method: 'POST',
                headers: {
                    Cookie: cookieHeaderFromMap(map),
                    'X-CSRF-Token': decodeURIComponent(map.mc_csrf)
                }
            });
            assert.strictEqual(logoutRes.status, 200);

            // After logout, old session must return 401
            const afterMeRes = await fetch(`${baseUrl}/api/auth/me`, {
                headers: { Cookie: cookieHeaderFromMap(map) }
            });
            assert.strictEqual(afterMeRes.status, 401);
        });

        await test('5. Invalid password stays 401 and creates no session', async () => {
            const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identifier: studentEmail, password: 'WrongPassword!123' })
            });
            assert.strictEqual(badLogin.status, 401);
            assert.strictEqual(badLogin.headers.getSetCookie().length, 0);
        });

        await test('6. Mentor registration -> OTP verification -> Home redirect -> Mentor login & persistence', async () => {
            lastCapturedOtp = null;
            const regRes = await fetch(`${baseUrl}/api/auth/register/mentor`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fullName: 'Test Mentor',
                    email: mentorEmail,
                    mobileNumber: mentorPhone,
                    password: mentorPass,
                    confirmPassword: mentorPass,
                    organizationName: 'IIT Delhi',
                    department: 'CSE',
                    areaOfExpertise: 'JEE Counselling',
                    yearsOfExperience: 3,
                    qualification: 'B.Tech',
                    termsAccepted: true
                })
            });
            assert.strictEqual(regRes.status, 201);
            assert.ok(/^\d{6}$/.test(lastCapturedOtp));

            const verRes = await fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: mentorEmail, otp: lastCapturedOtp })
            });
            const verData = await verRes.json();
            assert.strictEqual(verRes.status, 200);
            assert.strictEqual(verData.activated, true);
            assert.strictEqual(verData.redirectTo, '/home.html');
            assert.strictEqual(verData.user.role, 'senior');
            assert.ok(verData.user.mentor_id, 'Unique Mentor ID must be generated');
            assert.ok(verData.token, 'Mentor session token must be issued');

            // Mentor login with email & password
            const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identifier: mentorEmail, password: mentorPass })
            });
            const loginData = await loginRes.json();
            assert.strictEqual(loginRes.status, 200);
            assert.strictEqual(loginData.user.role, 'senior');

            const { map } = extractCookies(loginRes.headers.getSetCookie());
            const meRes = await fetch(`${baseUrl}/api/auth/me`, {
                headers: { Cookie: cookieHeaderFromMap(map) }
            });
            assert.strictEqual(meRes.status, 200);
            const meData = await meRes.json();
            assert.strictEqual(meData.user.role, 'senior');
        });
    } finally {
        server.close();
        try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
    }

    console.log(`\nCompleted: ${passed} auth E2E test groups passed.`);
    process.exit(process.exitCode || 0);
}

runTests().catch((err) => {
    console.error(err);
    process.exit(1);
});
