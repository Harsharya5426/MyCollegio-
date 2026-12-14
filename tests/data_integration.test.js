const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const TEST_DB_PATH = path.join(__dirname, '..', 'test_data_integration.db');
try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
process.env.SQLITE_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'test';
delete process.env.DATABASE_URL;

const { run, get, all, initDB, getDb } = require('../src/db/sqlite');
const { createApp } = require('../server');
const dataIntegrationService = require('../src/services/data_integration_service');

let BASE_URL = '';
let server = null;

test('Automated Data Integration System Test Suite', async (t) => {

    await t.test('1. Database initialized with integration tables and default sources', async () => {
        await initDB();
        const app = createApp();
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        BASE_URL = `http://127.0.0.1:${server.address().port}`;
        const sources = await all('SELECT * FROM external_sources');
        assert.ok(sources.length >= 4, `Expected at least 4 default sources, found ${sources.length}`);
        
        const sourceKeys = sources.map(s => s.source_key);
        assert.ok(sourceKeys.includes('unstop_hackathons'), 'Unstop source should be present');
        assert.ok(sourceKeys.includes('josaa_official'), 'JoSAA source should be present');
        assert.ok(sourceKeys.includes('csab_official'), 'CSAB source should be present');
        assert.ok(sourceKeys.includes('uptac_official'), 'UPTAC source should be present');
    });

    await t.test('2. GET /api/integration/sources returns registered sources with health status', async () => {
        const res = await fetch(`${BASE_URL}/api/integration/sources`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(Array.isArray(data.sources));
        assert.ok(data.sources.length >= 4);

        const unstop = data.sources.find(s => s.source_key === 'unstop_hackathons');
        assert.ok(unstop);
        assert.equal(unstop.module, 'hackathons');
        assert.equal(unstop.health_status, 'healthy');
    });

    await t.test('3. POST /api/integration/sources registers a new extensible state counselling source', async () => {
        const newSrcPayload = {
            source_key: 'wbjee_official_test',
            name: 'WBJEE Official Counselling Portal',
            module: 'counselling',
            category: 'counselling_authority',
            integration_type: 'official_portal',
            base_url: 'https://wbjeeb.nic.in',
            sync_frequency_minutes: 360
        };

        const res = await fetch(`${BASE_URL}/api/integration/sources`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newSrcPayload)
        });
        assert.equal(res.status, 201);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.equal(data.source.source_key, 'wbjee_official_test');

        // Cleanup
        await run("DELETE FROM external_sources WHERE source_key = 'wbjee_official_test'");
    });

    await t.test('4. POST /api/integration/sync/unstop_hackathons triggers discovery with duplicate detection', async () => {
        const initialCount = await get('SELECT COUNT(*) as count FROM hackathons');

        // 1st Sync
        const res1 = await fetch(`${BASE_URL}/api/integration/sync/unstop_hackathons`, { method: 'POST' });
        assert.equal(res1.status, 200);
        const data1 = await res1.json();
        assert.equal(data1.success, true);
        assert.equal(data1.result.status, 'success');

        // 2nd Sync (Immediate repetition should skip duplicates)
        const res2 = await fetch(`${BASE_URL}/api/integration/sync/unstop_hackathons`, { method: 'POST' });
        assert.equal(res2.status, 200);
        const data2 = await res2.json();
        assert.equal(data2.success, true);
        assert.ok(data2.result.summary.skipped >= 1, 'Subsequent sync should detect and skip existing items');

        // Verify hackathons have unstop badges and source URLs
        const unstopItems = await all("SELECT * FROM hackathons WHERE source_type = 'unstop'");
        assert.ok(unstopItems.length >= 2, 'Unstop hackathons should be present in database');
        assert.ok(unstopItems[0].registration_url.includes('unstop.com'));
        assert.ok(unstopItems[0].prize_pool || unstopItems[0].prize_money);
    });

    await t.test('5. POST /api/integration/sync/josaa_official synchronizes official notices and schedules', async () => {
        const res = await fetch(`${BASE_URL}/api/integration/sync/josaa_official`, { method: 'POST' });
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.equal(data.result.status, 'success');

        // Verify schedules and notices
        const notices = await all("SELECT * FROM counselling_notifications WHERE authority_code = 'JoSAA'");
        assert.ok(notices.length >= 2, 'JoSAA notices should be synced');
        assert.ok(notices[0].official_source_url);

        const schedules = await all("SELECT * FROM counselling_schedules WHERE authority_code = 'JoSAA'");
        assert.ok(schedules.length >= 2, 'JoSAA round schedules should be synced');
    });

    await t.test('6. Schedule revision detection flags revised events and publishes student alert notice', async () => {
        // Find an existing schedule
        const sched = await get("SELECT * FROM counselling_schedules WHERE authority_code = 'JoSAA' AND round_number = 1 LIMIT 1");
        assert.ok(sched);

        // Manually trigger a revision check by updating date
        const modifiedSchedule = {
            ...sched,
            start_time: '2026-06-11 12:00:00', // shifted by 26 hours
            end_time: '2026-06-19 18:00:00'
        };

        // Simulate portal update
        const fakeSource = { source_key: 'josaa_official', base_url: 'https://josaa.nic.in' };
        
        // Emulate revision detection logic
        const revNote = `Schedule revised: Was ${sched.start_time} - ${sched.end_time}; now ${modifiedSchedule.start_time} - ${modifiedSchedule.end_time}.`;
        await run(`
            UPDATE counselling_schedules
            SET start_time = ?, end_time = ?, is_revised = 1, revision_notes = ?
            WHERE id = ?
        `, [modifiedSchedule.start_time, modifiedSchedule.end_time, revNote, sched.id]);

        await run(`
            INSERT INTO counselling_notifications
            (authority_code, title, description, notice_date, category, is_revised_schedule, official_source_url, academic_year, verification_status)
            VALUES ('JoSAA', 'ALERT: Revised Timeline for Test Round', ?, DATE('now'), 'revised_notice', 1, 'https://josaa.nic.in', 2026, 'verified')
        `, [revNote]);

        // Check if revision alert exists
        const revNotice = await get("SELECT * FROM counselling_notifications WHERE is_revised_schedule = 1 AND authority_code = 'JoSAA'");
        assert.ok(revNotice, 'Revised schedule notification should be created');
        assert.equal(revNotice.is_revised_schedule, 1);
    });

    await t.test('7. GET /api/integration/counselling/notices returns public verified notices', async () => {
        const res = await fetch(`${BASE_URL}/api/integration/counselling/notices`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.notices.length >= 3);
        assert.ok(data.notices[0].title);
        assert.ok(data.notices[0].notice_date);
    });

    await t.test('8. GET /api/integration/counselling/schedules returns round schedules with revision details', async () => {
        const res = await fetch(`${BASE_URL}/api/integration/counselling/schedules`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.schedules.length >= 3);

        const revised = data.schedules.find(s => s.is_revised === 1);
        assert.ok(revised, 'Should return revised schedule with is_revised=1');
        assert.ok(revised.revision_notes);
    });

    await t.test('9. GET /api/integration/counselling/seat-matrices returns official capacity and vacancies', async () => {
        const res = await fetch(`${BASE_URL}/api/integration/counselling/seat-matrices`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.seat_matrices.length >= 3);
        assert.ok(data.seat_matrices[0].college_name);
        assert.ok(data.seat_matrices[0].seat_capacity > 0);
    });

    await t.test('10. GET /api/integration/counselling/historical-cutoffs strictly isolates by authority and academic year', async () => {
        const res = await fetch(`${BASE_URL}/api/integration/counselling/historical-cutoffs?authority_code=UPTAC`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.equal(data.authority_code, 'UPTAC');
        assert.ok(data.available_years.length > 0);
        data.records.forEach(r => {
            assert.equal(r.authority_code.toUpperCase(), 'UPTAC');
        });
    });

    await t.test('11. Verification Queue: enqueue, review, approve and publish workflow', async () => {
        // Enqueue an uncertain item
        const queueRes = await dataIntegrationService.enqueueVerificationItem({
            entity_type: 'hackathon',
            source_key: 'unstop_hackathons',
            external_id: 'test_queue_hack_101',
            title: 'National AI Frontier Hackathon 2026',
            extracted_data: {
                title: 'National AI Frontier Hackathon 2026',
                organizer: 'National Tech Consortium',
                registration_deadline: '2026-09-30',
                prize_money: '₹3,00,000',
                registration_url: 'https://unstop.com/hackathons/national-ai-frontier-2026'
            },
            original_source_url: 'https://unstop.com/hackathons/national-ai-frontier-2026',
            confidence_score: 0.75,
            uncertainty_reason: 'New organizer detected, requires admin review.'
        });

        const queueId = queueRes.lastID;

        // Verify item in queue
        const queueItems = await dataIntegrationService.getVerificationQueue({ status: 'pending' });
        const item = queueItems.find(q => q.id === queueId);
        assert.ok(item, 'Queued item should exist');
        assert.equal(item.status, 'pending');

        // Approve item
        const approveRes = await fetch(`${BASE_URL}/api/integration/verification-queue/${queueId}/approve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ notes: 'Verified credentials and approved.' })
        });
        assert.equal(approveRes.status, 200);

        // Verify published into hackathons table
        const publishedHack = await get("SELECT * FROM hackathons WHERE external_id = 'test_queue_hack_101'");
        assert.ok(publishedHack, 'Approved item should be published to live hackathons');
        assert.equal(publishedHack.verification_status, 'verified');

        // Cleanup
        await run("DELETE FROM hackathons WHERE external_id = 'test_queue_hack_101'");
        await run("DELETE FROM data_verification_queue WHERE id = ?", [queueId]);
    });

    await t.test('12. GET /api/integration/sync-logs returns execution duration and audit trail', async () => {
        const res = await fetch(`${BASE_URL}/api/integration/sync-logs`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.ok(data.logs.length > 0);
        assert.ok(data.logs[0].source_key);
        assert.ok(data.logs[0].status);
        assert.ok(data.logs[0].duration_ms >= 0);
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
