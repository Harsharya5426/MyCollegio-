const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const testDbPath = path.join(__dirname, 'test_hackathons_cache_12h.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';
process.env.CRON_SECRET = 'test-cron-secret-12h';

const { createApp, initDB } = require('../server');
const { getDb, all, get, run } = require('../src/db/sqlite');
const { provisionAdminAccount } = require('../src/services/auth_service');
const hackathonsCacheService = require('../src/services/hackathons_cache_service');

let server;
let baseUrl;
let studentToken;
let adminToken;

test.before(async () => {
    await initDB();
    await provisionAdminAccount({
        username: 'cacheadmin',
        email: 'cacheadmin@mycollegio.in',
        fullName: 'Cache Monitor Admin',
        password: 'AdminStrongPassword1',
        department: 'Platform Ops',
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

    // Student account for RBAC negative tests
    const sReg = await fetch(`${baseUrl}/api/auth/register/student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Cache Test Student',
            email: 'cache.student@student.in',
            mobileNumber: '+919876541111',
            dreamCollege: 'IIT Bombay',
            password: 'StrongPassword1',
            confirmPassword: 'StrongPassword1',
            termsAccepted: true
        })
    });
    const sRegJson = await sReg.json();
    await fetch(`${baseUrl}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: sRegJson.verificationToken })
    });
    const sLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            identifier: 'cache.student@student.in',
            password: 'StrongPassword1',
            role: 'student',
            requireEmailVerified: true
        })
    });
    studentToken = (await sLogin.json()).token;

    const aLogin = await fetch(`${baseUrl}/api/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'cacheadmin', password: 'AdminStrongPassword1' })
    });
    const aData = await aLogin.json();
    const aVer = await fetch(`${baseUrl}/api/auth/admin/verify-2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId: aData.challengeId, otp: aData.dev2faOtp })
    });
    adminToken = (await aVer.json()).token;
});

test.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => getDb().close(() => resolve()));
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
});

test('1. Database contains hackathons_competitions_cache & independent provider_sync_state tables', async () => {
    const cacheCols = (await all('PRAGMA table_info(hackathons_competitions_cache)')).map(c => c.name);
    for (const col of [
        'id', 'source_api_name', 'original_api_record_id', 'name', 'description',
        'registration_link', 'event_website', 'registration_deadline', 'organization_name',
        'prize_information', 'raw_response_json', 'first_fetched_at', 'last_updated_at',
        'data_expiry_time', 'is_active'
    ]) {
        assert.ok(cacheCols.includes(col), `Missing column ${col} in hackathons_competitions_cache`);
    }

    const states = await all('SELECT * FROM provider_sync_state ORDER BY provider_key ASC');
    assert.equal(states.length, 2);
    assert.deepEqual(states.map(s => s.provider_key), ['apish', 'brabble']);
});

test('2. Empty cache fetches once, stores complete raw API payload, and reloads/multi-user reads make ZERO API calls', async () => {
    let brabbleCalls = 0;
    let apishCalls = 0;

    const mockBrabble = async () => {
        brabbleCalls++;
        return {
            success: true,
            requestCount: 1,
            refreshedAt: new Date().toISOString(),
            items: [{
                id: 'brbl_cache_001',
                title: 'Cached Brabble National AI Summit 2026',
                description: 'Initial Brabble hackathon record stored in persistent cache.',
                organiser: 'Brabble AI Lab',
                type: 'HACKATHON',
                url: 'https://brabble.ai/hackathons/cached-ai-2026',
                source: 'Brabble',
                status: 'open',
                deadline: '2099-12-20T18:00:00.000Z',
                prize: { label: '₹2,00,000', inr: 200000 },
                eligibility: ['All College Students'],
                mode: 'Online',
                city: 'Bengaluru',
                tags: ['AI', 'ML']
            }]
        };
    };

    const mockApish = async () => {
        apishCalls++;
        return {
            success: true,
            requestCount: 1,
            items: [{
                id: 998877,
                title: 'Cached API.sh Coding League 2026',
                organisation: { name: 'CodeMasters India' },
                type: 'competitions',
                url: 'https://unstop.com/competitions/cached-apish-998877',
                registration_end: '2099-11-30 23:59:59',
                prizes: '₹1,50,000',
                paid: 0,
                region: 'online',
                skills: ['DSA', 'C++']
            }]
        };
    };

    // Initial empty sync for both providers
    const r1 = await hackathonsCacheService.syncProvider('brabble', { triggeredBy: 'initial_test', force: false, customFetcher: mockBrabble });
    const r2 = await hackathonsCacheService.syncProvider('apish', { triggeredBy: 'initial_test', force: false, customFetcher: mockApish });
    assert.equal(r1.status, 'success');
    assert.equal(r2.status, 'success');
    assert.equal(brabbleCalls, 1);
    assert.equal(apishCalls, 1);

    // Verify complete raw JSON stored in hackathons_competitions_cache
    const rawCacheRow = await get("SELECT * FROM hackathons_competitions_cache WHERE source_api_name = 'brabble' AND original_api_record_id = 'brbl_cache_001'");
    assert.ok(rawCacheRow);
    const parsedRaw = JSON.parse(rawCacheRow.raw_response_json);
    assert.equal(parsedRaw.title, 'Cached Brabble National AI Summit 2026');

    // Multiple page reloads & concurrent API visitors must trigger ZERO additional API calls
    const [req1, req2, req3, req4] = await Promise.all([
        fetch(`${baseUrl}/api/opportunities?search=Cached`),
        fetch(`${baseUrl}/api/opportunities?page=1&limit=10`),
        fetch(`${baseUrl}/api/hackathons?search=Cached`),
        fetch(`${baseUrl}/api/opportunities/stats`)
    ]);
    assert.equal(req1.status, 200);
    assert.equal(req2.status, 200);
    assert.equal(req3.status, 200);
    assert.equal(req4.status, 200);
    const oppPayload = await req1.json();
    assert.ok(oppPayload.opportunities.some(o => o.title.includes('Cached Brabble National AI Summit 2026')));
    assert.equal(oppPayload.cacheMeta.servedFromCache, true);

    // Simulated restart / scheduled check before 12 hours must trigger ZERO API calls
    const dueCheck = await hackathonsCacheService.syncProvider('brabble', { triggeredBy: 'restart_check', force: false, customFetcher: mockBrabble });
    assert.equal(dueCheck.status, 'skipped_fresh');
    assert.equal(brabbleCalls, 1, 'Brabble should STILL have only 1 request within 12h window');
    assert.equal(apishCalls, 1, 'API.sh should STILL have only 1 request within 12h window');
});

test('3. Concurrent lock prevents duplicate simultaneous syncs and preserves cache after 12h expiry & partial failure', async () => {
    // Backdate Brabble timestamp by 13 hours UTC -> due for refresh; keep API.sh fresh (< 1h old)
    const past13h = new Date(Date.now() - 13 * 60 * 60 * 1000).toISOString();
    const past1h = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();
    await run(
        'UPDATE provider_sync_state SET last_successful_sync_at = ?, next_eligible_sync_at = ? WHERE provider_key = ?',
        [past13h, new Date(Date.now() - 60 * 60 * 1000).toISOString(), 'brabble']
    );

    let concurrentFetches = 0;
    const slowBrabble = async () => {
        concurrentFetches++;
        await new Promise(r => setTimeout(r, 80));
        return {
            success: true,
            requestCount: 1,
            refreshedAt: new Date().toISOString(),
            items: [{
                id: 'brbl_cache_001',
                title: 'Cached Brabble National AI Summit 2026',
                description: 'Updated after 12h elapsed!',
                organiser: 'Brabble AI Lab',
                type: 'HACKATHON',
                url: 'https://brabble.ai/hackathons/cached-ai-2026',
                deadline: '2099-12-20T18:00:00.000Z'
            }]
        };
    };

    // Trigger 2 simultaneous sync attempts for Brabble -> DB lock ensures only ONE calls upstream!
    const [syncA, syncB] = await Promise.all([
        hackathonsCacheService.syncProvider('brabble', { triggeredBy: 'worker_1', force: false, customFetcher: slowBrabble }),
        hackathonsCacheService.syncProvider('brabble', { triggeredBy: 'worker_2', force: false, customFetcher: slowBrabble })
    ]);
    assert.equal(concurrentFetches, 1, 'DB lock must ensure only 1 concurrent upstream fetch');
    assert.ok([syncA.status, syncB.status].includes('success'));
    assert.ok([syncA.status, syncB.status].includes('in_progress'));

    // Verify duplicate record was NOT created (1 row updated cleanly)
    const dupCount = await get("SELECT COUNT(*) as c FROM hackathons_competitions_cache WHERE source_api_name = 'brabble' AND original_api_record_id = 'brbl_cache_001'");
    assert.equal(dupCount.c, 1);

    // Backdate ONLY API.sh to make it due, then simulate API.sh 500 error -> cached records & timestamp must survive!
    await run(
        'UPDATE provider_sync_state SET last_successful_sync_at = ?, next_eligible_sync_at = ? WHERE provider_key = ?',
        [past1h, new Date(Date.now() - 1000).toISOString(), 'apish']
    );
    const failApish = async () => ({ success: false, items: [], error: 'HTTP 500 Internal Upstream Failure', requestCount: 1 });
    const failRes = await hackathonsCacheService.syncProvider('apish', { triggeredBy: 'failure_test', force: false, customFetcher: failApish });
    assert.equal(failRes.status, 'failed');
    assert.equal(failRes.cachePreserved, true);

    const apishRowAfterFail = await get("SELECT * FROM hackathons_competitions_cache WHERE source_api_name = 'apish' AND original_api_record_id = '998877'");
    assert.ok(apishRowAfterFail, 'Cached API.sh record must remain intact after failed sync');
    const apishStateAfterFail = await get("SELECT * FROM provider_sync_state WHERE provider_key = 'apish'");
    assert.equal(apishStateAfterFail.last_successful_sync_at, past1h, 'Failed sync must NEVER reset last_successful_sync_at');
    assert.ok(apishStateAfterFail.failed_attempts >= 1);
});

test('4. Admin Monitoring API, RBAC Manual Sync, Cron endpoint & secret-exposure guards work properly', async () => {
    // Student cannot read admin sync monitoring or trigger manual sync
    const stuMon = await fetch(`${baseUrl}/api/admin/sync/providers`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(stuMon.status, 403);

    const unauthRefresh = await fetch(`${baseUrl}/api/opportunities/refresh`, { method: 'POST' });
    assert.equal(unauthRefresh.status, 401);

    const stuRefresh = await fetch(`${baseUrl}/api/opportunities/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(stuRefresh.status, 403);

    // Cron endpoint requires CRON_SECRET
    const badCron = await fetch(`${baseUrl}/api/cron/sync-opportunities`);
    assert.equal(badCron.status, 401);

    const goodCron = await fetch(`${baseUrl}/api/cron/sync-opportunities`, {
        headers: { 'x-cron-secret': 'test-cron-secret-12h' }
    });
    assert.equal(goodCron.status, 200);
    const cronJson = await goodCron.json();
    assert.equal(cronJson.success, true);

    // Admin can inspect independent Brabble.ai & API.sh metrics
    const adminMon = await fetch(`${baseUrl}/api/admin/sync/providers`, {
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminMon.status, 200);
    const monJson = await adminMon.json();
    assert.equal(monJson.success, true);
    assert.equal(monJson.refreshIntervalHours, 12);
    assert.equal(monJson.providers.length, 2);

    // Frontend files must never contain API keys
    const hackHtml = fs.readFileSync(path.join(__dirname, '../public/hackathons.html'), 'utf8');
    assert.ok(!hackHtml.includes('BRABBLE_API_KEY') && !hackHtml.includes('APISH_API_KEY'));
    const adminHtml = fs.readFileSync(path.join(__dirname, '../public/admin.html'), 'utf8');
    assert.match(adminHtml, /adminProvidersCacheGrid/);
    assert.match(adminHtml, /triggerManualProviderSync/);
});
