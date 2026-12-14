const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const testDbPath = path.join(__dirname, 'test_shared_otp_csrf.db');
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { initDB, get, all } = require('../src/db/sqlite');
const { createApp } = require('../server');
const otpDeliveryService = require('../src/services/otp_delivery_service');

let server;
let baseUrl;

test.before(async () => {
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
    await initDB();
    const app = createApp();
    await new Promise(resolve => {
        server = app.listen(0, () => {
            baseUrl = `http://127.0.0.1:${server.address().port}`;
            resolve();
        });
    });
});

test.after(async () => {
    otpDeliveryService.setDeliveryAdaptersForTest(null);
    if (server) await new Promise(resolve => server.close(resolve));
    if (fs.existsSync(testDbPath)) {
        try { fs.unlinkSync(testDbPath); } catch (_) {}
    }
});

test('1. Registration without accepting Terms & Conditions is rejected by backend', async () => {
    const noTerms = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'No Terms Student',
            email: 'noterms@example.in',
            mobileNumber: '9876543299',
            dreamCollege: 'IIT Delhi',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1',
            termsAccepted: false
        })
    });
    assert.equal(noTerms.status, 400);

    const missingTerms = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Missing Terms Student',
            email: 'missingterms@example.in',
            mobileNumber: '9876543298',
            dreamCollege: 'IIT Delhi',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1'
        })
    });
    assert.equal(missingTerms.status, 400);
});

test('2. Temporary Registration + Brevo Email-Only OTP: no permanent user before OTP; permanent account + Enrollment ID created only after verification; concurrent verification safe', async () => {
    let capturedEmail = null;
    otpDeliveryService.setDeliveryAdaptersForTest({
        sendEmail: async (payload) => {
            capturedEmail = payload;
            return { channel: 'email', provider: 'brevo', status: 'accepted', messageId: 'brevo_msg_1' };
        }
    });

    const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`);
    const { csrfToken } = await csrfRes.json();

    const regRes = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Cookie': `mc_csrf=${csrfToken}`,
            'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
            fullName: 'Aarav Sharma',
            email: 'aarav.temp@example.in',
            mobileNumber: '9876543210',
            dreamCollege: 'IIT Delhi',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1',
            termsAccepted: true
        })
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.equal(regData.success, true);
    assert.ok(regData.pendingRegistrationId);

    // BEFORE OTP verification: MUST NOT exist in users or student_profiles!
    const preUser = await get('SELECT * FROM users WHERE LOWER(email) = ?', ['aarav.temp@example.in']);
    assert.equal(preUser, undefined, 'Permanent user must NOT be created before email OTP verification');
    const prePending = await get('SELECT * FROM pending_registrations WHERE LOWER(email) = ?', ['aarav.temp@example.in']);
    assert.ok(prePending && prePending.terms_accepted === 1);

    // Pending registration cannot log in yet
    const preLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'aarav.temp@example.in', password: 'StrongPassword1' })
    });
    assert.equal(preLogin.status, 404);

    assert.ok(capturedEmail && /^\d{6}$/.test(capturedEmail.otp));
    assert.equal(capturedEmail.expiresMinutes, 5);

    // Concurrent verification: only ONE permanent account may be created
    const [r1, r2] = await Promise.all([
        fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'aarav.temp@example.in', otp: capturedEmail.otp })
        }),
        fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'aarav.temp@example.in', otp: capturedEmail.otp })
        })
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.equal(statuses[0], 200);
    assert.ok([404, 409].includes(statuses[1]), 'Second concurrent verification must be rejected');

    const permanentUsers = await all('SELECT * FROM users WHERE LOWER(email) = ?', ['aarav.temp@example.in']);
    assert.equal(permanentUsers.length, 1);
    assert.ok(permanentUsers[0].student_id.startsWith('MC-STU-'));
    assert.equal(permanentUsers[0].email_verified, 1);
    assert.equal(permanentUsers[0].terms_accepted, 1);
});

test('3. Mentor Temporary Registration: no mentor row before OTP, Mentor ID generated only after Email OTP verification', async () => {
    let capturedEmail = null;
    otpDeliveryService.setDeliveryAdaptersForTest({
        sendEmail: async (payload) => {
            capturedEmail = payload;
            return { channel: 'email', provider: 'brevo', status: 'accepted', messageId: 'brevo_m_1' };
        }
    });

    const mReg = await fetch(`${baseUrl}/api/auth/register/mentor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Dr. Kavita Mentor',
            email: 'kavita.mentor@example.in',
            mobileNumber: '9876543215',
            organizationName: 'IIT Kanpur',
            department: 'CSE',
            areaOfExpertise: 'JoSAA Counselling',
            yearsOfExperience: 5,
            qualification: 'M.Tech CSE',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1',
            termsAccepted: true
        })
    });
    assert.equal(mReg.status, 201);

    assert.equal(await get('SELECT id FROM users WHERE LOWER(email) = ?', ['kavita.mentor@example.in']), undefined);
    assert.equal(await get('SELECT id FROM mentor_profiles WHERE LOWER(email) = ?', ['kavita.mentor@example.in']), undefined);

    const ver = await fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'kavita.mentor@example.in', otp: capturedEmail.otp })
    });
    assert.equal(ver.status, 200);
    const verData = await ver.json();
    assert.equal(verData.activated, true);
    assert.equal(verData.pendingApproval, true);
    assert.equal(verData.redirectTo, '/mentor-pending.html');
    assert.ok(verData.user.mentor_id.startsWith('MC-MNT-'));
});

test('4. Brevo failure is recorded on pending_registrations and wrong OTP locks after 5 attempts', async () => {
    otpDeliveryService.setDeliveryAdaptersForTest({
        sendEmail: async () => ({ channel: 'email', provider: 'brevo', status: 'failed', errorCode: 'unauthorized', error: 'Invalid Brevo API key' })
    });

    const regRes = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Priya Verma',
            email: 'priya.brevo.fail@example.in',
            mobileNumber: '9876543211',
            dreamCollege: 'NIT Trichy',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1',
            termsAccepted: true
        })
    });
    assert.equal(regRes.status, 201);
    const row = await get(`SELECT email_delivery_status FROM pending_registrations WHERE email = ?`, ['priya.brevo.fail@example.in']);
    assert.equal(row.email_delivery_status, 'failed');

    for (let i = 0; i < 5; i++) {
        const bad = await fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'priya.brevo.fail@example.in', otp: '000000' })
        });
        assert.equal(bad.status, 400);
    }
    const locked = await fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'priya.brevo.fail@example.in', otp: '123456' })
    });
    assert.equal(locked.status, 429);
});
