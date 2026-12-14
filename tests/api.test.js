const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Use an isolated test database so we don't mutate the dev database
const testDbPath = path.join(__dirname, 'test_mycollegio.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { createApp, initDB } = require('../server');

let server;
let baseUrl;
let studentToken;
let adminToken;

test.before(async () => {
    await initDB();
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
    if (server) {
        await new Promise((resolve) => server.close(resolve));
    }
    // Allow SQLite handle to release on Windows
    const { getDb } = require('../src/db/sqlite');
    await new Promise((resolve) => getDb().close(() => resolve()));
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});

test('1. Health check returns ok', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
});

test('2. Email-only OTP verification (mobile OTP removed), profile update, and RBAC enforcement', async () => {
    // Removed mobile SMS OTP endpoint must return 404
    const removedMobileOtp = await fetch(`${baseUrl}/api/auth/otp/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '+919999888877' })
    });
    assert.equal(removedMobileOtp.status, 404);

    // Register student first
    const regRes = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Test Student',
            email: 'teststudent_otp@mycollegio.in',
            mobileNumber: '+919999888877',
            dreamCollege: 'IIT Delhi',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1',
            termsAccepted: true
        })
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    const verifyRes = await fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'teststudent_otp@mycollegio.in', otp: regData.otpChallenge.devSharedOtp })
    });
    const verifyData = await verifyRes.json();
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyData.success, true);
    assert.equal(verifyData.activated, true);
    assert.ok(verifyData.token);
    assert.equal(verifyData.user.role, 'student');
    studentToken = verifyData.token;

    // Progressive profile completion
    const profRes = await fetch(`${baseUrl}/api/auth/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ email: 'teststudent@mycollegio.in', home_state: 'Uttar Pradesh', exam: 'JEE Main', rank: 42000 })
    });
    const profData = await profRes.json();
    assert.equal(profData.success, true);
    assert.ok(profData.user.profile_completion > 25);

    // RBAC: student cannot access admin role endpoint
    const rbacRes = await fetch(`${baseUrl}/api/admin/users/1/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ role: 'admin' })
    });
    assert.equal(rbacRes.status, 403);

    // Admin demo login
    const adminRes = await fetch(`${baseUrl}/api/auth/demo-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@mycollegio.in' })
    });
    const adminData = await adminRes.json();
    assert.equal(adminData.success, true);
    assert.equal(adminData.user.role, 'admin');
    adminToken = adminData.token;
});

test('3. Unified AI Assistant auto-detects Counselling vs Hackathon and logs feedback', async () => {
    const cRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ prompt: 'At 45000 rank in UPTAC which college can I get?' })
    });
    const cData = await cRes.json();
    assert.equal(cData.success, true);
    assert.equal(cData.detectedDomain, 'counselling');
    assert.ok(cData.disclaimer.includes('not an admission'));

    const hRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ prompt: 'Tell me about Smart India Hackathon SIH team rules' })
    });
    const hData = await hRes.json();
    assert.equal(hData.success, true);
    assert.equal(hData.detectedDomain, 'hackathon');

    const fRes = await fetch(`${baseUrl}/api/ai/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ interactionId: hData.interactionId, rating: 'helpful' })
    });
    assert.equal((await fRes.json()).success, true);
});

test('4. College Predictor and Double-Booking Concurrency Protection', async () => {
    const predRes = await fetch(`${baseUrl}/api/predictor/advanced`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exam: 'JEE Main', rank: 45000, category: 'OPEN', home_state: 'Uttar Pradesh' })
    });
    const predData = await predRes.json();
    assert.equal(predData.success, true);
    assert.ok(predData.summary.totalMatches > 0);

    const payload = {
        senior_id: 1,
        student_name: 'Test Student',
        student_email: 'teststudent@mycollegio.in',
        student_phone: '+919999888877',
        topics_to_discuss: 'Choice filling',
        session_date: '2026-12-10',
        session_time: '05:00 PM'
    };

    const b1 = await fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    assert.equal(b1.status, 200);

    const b2 = await fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    assert.equal(b2.status, 409);
});

test('5. Documents upload, download, and deletion isolation', async () => {
    const samplePdf = Buffer.from('%PDF-1.4 test document').toString('base64');
    const upRes = await fetch(`${baseUrl}/api/documents/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({
            docType: 'scorecard',
            originalName: 'jee_scorecard.pdf',
            mimeType: 'application/pdf',
            base64Data: samplePdf
        })
    });
    const upData = await upRes.json();
    assert.equal(upData.success, true);

    const dlRes = await fetch(`${baseUrl}/api/documents/${upData.id}/download`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(dlRes.status, 200);

    const delRes = await fetch(`${baseUrl}/api/documents/${upData.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal((await delRes.json()).success, true);
});

test('6. Payments idempotency, coupons, notifications, search, and hackathon moderation', async () => {
    const couponRes = await fetch(`${baseUrl}/api/coupons/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'WELCOME20', amount: 500, itemType: 'premium_videos' })
    });
    const couponData = await couponRes.json();
    assert.equal(couponData.valid, true);
    assert.equal(couponData.finalAmount, 400);

    const ord1 = await fetch(`${baseUrl}/api/payments/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({
            student_email: 'teststudent@mycollegio.in',
            item_type: 'premium_videos',
            amount: 500,
            coupon_code: 'WELCOME20',
            idempotency_key: 'idem-key-123'
        })
    });
    const ordData1 = await ord1.json();
    assert.equal(ordData1.order.net_amount, 400);

    const ord2 = await fetch(`${baseUrl}/api/payments/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({
            student_email: 'teststudent@mycollegio.in',
            item_type: 'premium_videos',
            amount: 500,
            idempotency_key: 'idem-key-123'
        })
    });
    const ordData2 = await ord2.json();
    assert.equal(ordData2.idempotent, true);
    assert.equal(ordData2.order.order_id, ordData1.order.order_id);

    const verRes = await fetch(`${baseUrl}/api/payments/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ order_id: ordData1.order.order_id })
    });
    const verData = await verRes.json();
    assert.equal(verData.payment.status, 'paid');

    // Notification created for payment
    const notifRes = await fetch(`${baseUrl}/api/notifications`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    const notifData = await notifRes.json();
    assert.ok(notifData.notifications.length >= 1);

    // Global Search
    const searchRes = await fetch(`${baseUrl}/api/search?q=Lucknow`);
    const searchData = await searchRes.json();
    assert.ok(searchData.results.colleges.length > 0);

    // Hackathon submission -> moderation
    const subRes = await fetch(`${baseUrl}/api/hackathons/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            title: 'Campus Hack 2026',
            organizer: 'IET Tech Club',
            registration_deadline: '2026-12-25',
            registration_url: 'https://example.com/hack'
        })
    });
    const subData = await subRes.json();
    assert.equal(subData.success, true);

    const modRes = await fetch(`${baseUrl}/api/admin/hackathons/${subData.id}/moderate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ verification_status: 'verified' })
    });
    assert.equal((await modRes.json()).success, true);
});
