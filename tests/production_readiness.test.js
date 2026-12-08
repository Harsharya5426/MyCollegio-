const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const testDbPath = path.join(__dirname, 'test_prod_ready.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { createApp, initDB } = require('../server');
const { run, get, getDb } = require('../src/db/sqlite');
const { signToken } = require('../src/middleware/auth');
const config = require('../src/config/env');
const opportunityDiscoveryService = require('../src/services/opportunity_discovery_service');

let server;
let baseUrl;
let studentToken;
let student2Token;
let adminToken;
let savedConvId;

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

    const adm = await get("SELECT id, role FROM users WHERE role = 'admin' LIMIT 1");
    adminToken = signToken({ userId: adm.id, role: 'admin', exp: Date.now() + 86400_000 });
});

test.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => getDb().close(() => resolve()));
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});

test('1. Config enforces 12-hour sync interval by default', () => {
    assert.equal(config.syncIntervalHours, 12);
});

test('2. Production Email/Password Auth lifecycle (Register, Verify Email, Login, Stateful Logout, Password Reset)', async () => {
    // Weak password rejected
    const badReg = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Weak User', email: 'weak@mycollegio.in', password: '123' })
    });
    assert.equal(badReg.status, 400);

    // Register valid student (ignores any injected role: 'admin')
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: 'Prod Student One',
            email: 'prodstudent1@mycollegio.in',
            password: 'StrongPassword1',
            role: 'admin'
        })
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.equal(regData.success, true);
    assert.equal(regData.user.role, 'student');
    assert.equal(regData.user.password_hash, undefined);
    assert.ok(regData.verificationToken);

    // Verify email
    const verRes = await fetch(`${baseUrl}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: regData.verificationToken })
    });
    const verData = await verRes.json();
    assert.equal(verData.success, true);
    assert.equal(verData.user.email_verified, 1);

    // Login
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'prodstudent1@mycollegio.in', password: 'StrongPassword1' })
    });
    const loginData = await loginRes.json();
    assert.equal(loginData.success, true);
    assert.ok(loginData.token);
    studentToken = loginData.token;

    // Logout revokes session server-side
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(meAfterLogout.status, 401);

    // Forgot & Reset Password
    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'prodstudent1@mycollegio.in' })
    });
    const forgotData = await forgotRes.json();
    assert.ok(forgotData.resetToken);

    const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: forgotData.resetToken, newPassword: 'NewStrongPassword2' })
    });
    assert.equal(resetRes.status, 200);

    // Fresh login with updated password
    const login2Res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'prodstudent1@mycollegio.in', password: 'NewStrongPassword2' })
    });
    const login2Data = await login2Res.json();
    assert.equal(login2Data.success, true);
    studentToken = login2Data.token;

    // Register 2nd student for IDOR checks
    const reg2Res = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Prod Student Two', email: 'prodstudent2@mycollegio.in', password: 'StrongPassword2' })
    });
    student2Token = (await reg2Res.json()).token;
});

test('3. Privilege escalation blocked across OTP, Google, and Admin endpoints', async () => {
    // Unregistered Google login cannot auto-create an account
    const unregGoogle = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'hacker@mycollegio.in', name: 'Hacker', role: 'admin' })
    });
    assert.equal(unregGoogle.status, 404);

    // Even for registered users, Google login cannot escalate role to admin
    const hReg = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Hacker User', email: 'hacker@mycollegio.in', password: 'StrongPassword1', role: 'admin' })
    });
    const hData = await hReg.json();
    await fetch(`${baseUrl}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: hData.verificationToken })
    });

    const gRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'hacker@mycollegio.in', name: 'Hacker', role: 'student' })
    });
    const gData = await gRes.json();
    assert.equal(gRes.status, 200);
    assert.equal(gData.user.role, 'student');

    // Empty admin passcode rejected on role-upgrade
    const upRes = await fetch(`${baseUrl}/api/auth/role-upgrade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ role: 'admin', passcode: '' })
    });
    assert.equal(upRes.status, 403);

    // Unauthenticated request to /api/admin/monitoring returns 401
    const unauthAdmin = await fetch(`${baseUrl}/api/admin/monitoring`);
    assert.equal(unauthAdmin.status, 401);

    // Student request to /api/admin/monitoring returns 403
    const studentAdmin = await fetch(`${baseUrl}/api/admin/monitoring`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(studentAdmin.status, 403);
});

test('4. Competitions auto-expire, exclude expired from active feed, sort nearest deadline, and support autocomplete', async () => {
    const pastIso = new Date(Date.now() - 48 * 3600_000).toISOString();
    const soonIso = new Date(Date.now() + 2 * 24 * 3600_000).toISOString();
    const laterIso = new Date(Date.now() + 15 * 24 * 3600_000).toISOString();

    await run(
        `INSERT INTO opportunities (id, title, organiser, source_platform, original_registration_url, opportunity_type, registration_status, is_active, registration_deadline, mode, is_free, prize_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['opp_test_expired', 'Expired Test Hack', 'OrgA', 'Unstop', 'https://unstop.com/expired', 'Hackathon', 'Open', 1, pastIso, 'Online', 1, 50000]
    );
    await run(
        `INSERT INTO opportunities (id, title, organiser, source_platform, original_registration_url, opportunity_type, registration_status, is_active, registration_deadline, mode, is_free, prize_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['opp_test_soon', 'Alpha Robotics Soon Hack', 'OrgB', 'Brabble', 'https://brabble.ai/soon', 'Hackathon', 'Open', 1, soonIso, 'Online', 1, 100000]
    );
    await run(
        `INSERT INTO opportunities (id, title, organiser, source_platform, original_registration_url, opportunity_type, registration_status, is_active, registration_deadline, mode, is_free, prize_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['opp_test_later', 'Beta Coding Later Contest', 'OrgC', 'Unstop', 'https://unstop.com/later', 'Coding Competition', 'Open', 1, laterIso, 'Offline', 0, 20000]
    );

    const refresh = await opportunityDiscoveryService.refreshDeadlineStatuses();
    assert.ok(refresh.expiredCount >= 1);

    const expiredRow = await get("SELECT registration_status, is_active FROM opportunities WHERE id = 'opp_test_expired'");
    assert.equal(expiredRow.registration_status, 'Expired');
    assert.equal(expiredRow.is_active, 0);

    const feedRes = await fetch(`${baseUrl}/api/opportunities?sort=deadline&limit=50`);
    const feedData = await feedRes.json();
    assert.equal(feedData.success, true);
    const ids = feedData.opportunities.map(o => o.id);
    assert.equal(ids.includes('opp_test_expired'), false);
    assert.ok(ids.includes('opp_test_soon'));
    assert.ok(ids.indexOf('opp_test_soon') < ids.indexOf('opp_test_later'));

    // Autocomplete suggestions
    const sugRes = await fetch(`${baseUrl}/api/opportunities/suggestions?q=Alpha%20Robotics`);
    const sugData = await sugRes.json();
    assert.equal(sugData.success, true);
    assert.ok(sugData.suggestions.some(s => s.id === 'opp_test_soon'));
});

test('5. Predictor returns Safe/Moderate/Ambitious tiers, validates percentile, and handles empty matches honestly', async () => {
    const badPerc = await fetch(`${baseUrl}/api/predictor/advanced`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rank: 25000, percentile: 140 })
    });
    assert.equal(badPerc.status, 400);

    const predRes = await fetch(`${baseUrl}/api/predictor/advanced`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exam: 'JEE Main', rank: 25000, category: 'OPEN', home_state: 'Uttar Pradesh', academic_year: 2024 })
    });
    const predData = await predRes.json();
    assert.equal(predData.success, true);
    assert.ok(Array.isArray(predData.results.safe));
    assert.ok(Array.isArray(predData.results.moderate));
    assert.ok(Array.isArray(predData.results.ambitious));
    assert.ok(predData.results.safe.length > 0);
    assert.ok(predData.results.safe[0].source_url);
    assert.ok(predData.results.safe[0].yearTrend);

    const noneRes = await fetch(`${baseUrl}/api/predictor/advanced`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rank: 1000, preferred_college: 'NonExistentCollegeXYZ999' })
    });
    const noneData = await noneRes.json();
    assert.equal(noneData.summary.totalMatches, 0);
    assert.ok(noneData.missingDataNotice);
});

test('6. Persistent AI conversations saved to DB with IDOR enforcement and Admin Monitoring works', async () => {
    const chatRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ prompt: 'Explain JoSAA Freeze vs Float', createConversation: true })
    });
    const chatData = await chatRes.json();
    assert.equal(chatData.success, true);
    assert.ok(chatData.conversationId);
    savedConvId = chatData.conversationId;

    // Owner retrieves persisted thread
    const convRes = await fetch(`${baseUrl}/api/ai/conversations/${savedConvId}`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(convRes.status, 200);
    const convData = await convRes.json();
    assert.equal(convData.messages.length, 2);

    // Other student blocked (IDOR prevention)
    const idorRes = await fetch(`${baseUrl}/api/ai/conversations/${savedConvId}`, {
        headers: { Authorization: `Bearer ${student2Token}` }
    });
    assert.equal(idorRes.status, 403);

    // Admin monitoring & system health endpoints
    const monRes = await fetch(`${baseUrl}/api/admin/monitoring`, {
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(monRes.status, 200);
    const monData = await monRes.json();
    assert.ok(monData.monitoring.registeredUsers >= 2);
    assert.ok(monData.monitoring.aiConversations >= 1);

    const healthRes = await fetch(`${baseUrl}/api/admin/system-health`, {
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(healthRes.status, 200);
    const healthData = await healthRes.json();
    assert.equal(healthData.health.syncIntervalHours, 12);
});

test('7. Zero pseudo-data credentials or sample placeholder video URLs remain', () => {
    const indexHtml = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
    assert.equal(indexHtml.includes('openPseudoCredentialsModal'), false);
    assert.equal(indexHtml.includes('pseudoModal'), false);

    const dataServiceJs = fs.readFileSync(path.join(__dirname, '../src/services/data_service.js'), 'utf8');
    assert.equal(dataServiceJs.includes('youtube.com/watch?v=sample1'), false);
    assert.equal(dataServiceJs.includes('youtube.com/embed/sample1'), false);
});
