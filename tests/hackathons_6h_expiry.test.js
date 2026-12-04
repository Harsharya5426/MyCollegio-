const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Force isolated test SQLite DB before loading db/config modules
const TEST_DB_PATH = path.join(__dirname, '..', 'test_hackathons_6h_expiry.db');
try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
process.env.DB_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';

const config = require('../src/config/env');
delete process.env.DATABASE_URL;
const { initDB, run, get, all } = require('../src/db/sqlite');
const oppSvc = require('../src/services/opportunity_discovery_service');
const cacheSvc = require('../src/services/hackathons_cache_service');

const HOUR_MS = 60 * 60 * 1000;
const BASE_NOW_MS = Date.UTC(2026, 11, 13, 0, 0, 0); // 2026-12-13T00:00:00.000Z

async function runTests() {
    await initDB();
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

    await run('DELETE FROM saved_opportunities');
    await run('DELETE FROM opportunities');
    await run('DELETE FROM hackathons_competitions_cache');
    await run('DELETE FROM hackathons');
    await run('DELETE FROM opportunity_expiry_audit_logs');

    const fixtures = [
        { id: 'opp_upcoming', title: 'Upcoming Hack', deadline: new Date(BASE_NOW_MS + 72 * HOUR_MS).toISOString() },
        { id: 'opp_past_24h', title: 'Expired 24h Hack', deadline: new Date(BASE_NOW_MS - 24 * HOUR_MS).toISOString() },
        { id: 'opp_exact_48h', title: 'Exact 48h Hack', deadline: new Date(BASE_NOW_MS - 48 * HOUR_MS).toISOString() },
        { id: 'opp_past_49h', title: 'Expired 49h Hack', deadline: new Date(BASE_NOW_MS - 49 * HOUR_MS).toISOString() },
        { id: 'opp_past_5d', title: 'Expired 5d Hack', deadline: new Date(BASE_NOW_MS - 120 * HOUR_MS).toISOString() },
        { id: 'opp_missing_dl', title: 'Missing Deadline Hack', deadline: null },
        { id: 'opp_invalid_dl', title: 'Invalid Deadline Hack', deadline: 'Coming Soon / TBD' }
    ];

    for (const f of fixtures) {
        await run(
            `INSERT INTO opportunities (id, title, organiser, source_platform, original_registration_url, opportunity_type, registration_deadline)
             VALUES (?, ?, 'TestOrg', 'Brabble', 'https://example.com/' || ?, 'Hackathon', ?)`,
            [f.id, f.title, f.id, f.deadline]
        );
    }

    await test('1-7. 48h grace period boundary cleanup preserves <=48h & invalid/missing, deletes >48h', async () => {
        const stats = await cacheSvc.cleanupExpiredOpportunities({ nowMs: BASE_NOW_MS, syncRunId: 'test_run_1' });
        assert.strictEqual(stats.deletedFromOpportunities, 2, 'Should delete only 49h and 5d expired items');
        assert.strictEqual(stats.missingDeadlineCount, 1);
        assert.strictEqual(stats.invalidDeadlineCount, 1);

        assert.ok(await get("SELECT id FROM opportunities WHERE id = 'opp_upcoming'"));
        assert.ok(await get("SELECT id FROM opportunities WHERE id = 'opp_past_24h'"));
        assert.ok(await get("SELECT id FROM opportunities WHERE id = 'opp_exact_48h'"));
        assert.strictEqual(await get("SELECT id FROM opportunities WHERE id = 'opp_past_49h'"), undefined);
        assert.strictEqual(await get("SELECT id FROM opportunities WHERE id = 'opp_past_5d'"), undefined);

        const missingRow = await get("SELECT data_quality_flag FROM opportunities WHERE id = 'opp_missing_dl'");
        assert.strictEqual(missingRow.data_quality_flag, 'missing_deadline');
        const invalidRow = await get("SELECT data_quality_flag FROM opportunities WHERE id = 'opp_invalid_dl'");
        assert.strictEqual(invalidRow.data_quality_flag, 'invalid_deadline');

        const auditRows = await all('SELECT * FROM opportunity_expiry_audit_logs');
        assert.strictEqual(auditRows.length, 2);
    });

    await test('UTC vs IST (+05:30) timezone conversion accuracy', async () => {
        const istDeadline = '2026-12-10T23:59:00+05:30';
        const before48h = Date.UTC(2026, 11, 12, 18, 28, 59);
        const exact48h = Date.UTC(2026, 11, 12, 18, 29, 0);
        const after48h = Date.UTC(2026, 11, 12, 18, 29, 1);

        assert.strictEqual(oppSvc.isPastGracePeriod(istDeadline, before48h), false);
        assert.strictEqual(oppSvc.isPastGracePeriod(istDeadline, exact48h), false);
        assert.strictEqual(oppSvc.isPastGracePeriod(istDeadline, after48h), true);
    });

    await test('8-11 & 14. Insert new, update changed, extend deadline, prevent duplicates & expired reinsertion', async () => {
        const futureDeadline = new Date(BASE_NOW_MS + 10 * 24 * HOUR_MS).toISOString();
        const extendedDeadline = new Date(BASE_NOW_MS + 20 * 24 * HOUR_MS).toISOString();
        const expired50h = new Date(BASE_NOW_MS - 50 * HOUR_MS).toISOString();

        const rec1 = await cacheSvc._reconcileNormalizedItems([
            {
                title: 'National AI Challenge',
                description: 'Build AI apps',
                organiser: 'TechCorp',
                source_platform: 'Brabble',
                source_ids: { brabble: 'b-101' },
                source_urls: { brabble: 'https://brabble.ai/c/101' },
                original_registration_url: 'https://brabble.ai/c/101',
                opportunity_type: 'Hackathon',
                registration_status: 'Open',
                registration_deadline: futureDeadline,
                last_updated_at: new Date(BASE_NOW_MS).toISOString()
            },
            {
                title: 'National AI Challenge',
                description: 'Build AI apps with prizes',
                organiser: 'TechCorp',
                source_platform: 'Unstop',
                source_ids: { unstop: 'u-202' },
                source_urls: { unstop: 'https://unstop.com/h/101' },
                original_registration_url: 'https://brabble.ai/c/101',
                opportunity_type: 'Hackathon',
                registration_status: 'Open',
                registration_deadline: extendedDeadline,
                last_updated_at: new Date(BASE_NOW_MS + 1000).toISOString()
            },
            {
                title: 'Old Expired Hackathon',
                organiser: 'OldOrg',
                source_platform: 'Brabble',
                source_ids: { brabble: 'b-old' },
                original_registration_url: 'https://brabble.ai/c/old',
                opportunity_type: 'Hackathon',
                registration_status: 'Expired',
                registration_deadline: expired50h
            }
        ], { nowMs: BASE_NOW_MS });

        assert.strictEqual(rec1.savedNew, 1);
        assert.strictEqual(rec1.updatedCount, 1);
        assert.strictEqual(rec1.expiredSkippedCount, 1);

        const aiRows = await all("SELECT * FROM opportunities WHERE title = 'National AI Challenge'");
        assert.strictEqual(aiRows.length, 1);
        assert.strictEqual(aiRows[0].registration_deadline, extendedDeadline);
        assert.strictEqual(await get("SELECT id FROM opportunities WHERE title = 'Old Expired Hackathon'"), undefined);

        const staleDate = new Date(BASE_NOW_MS + 5 * 24 * HOUR_MS).toISOString();
        await cacheSvc._reconcileNormalizedItems([{
            title: 'National AI Challenge',
            organiser: 'TechCorp',
            source_platform: 'Brabble',
            source_ids: { brabble: 'b-101' },
            original_registration_url: 'https://brabble.ai/c/101',
            opportunity_type: 'Hackathon',
            registration_deadline: staleDate,
            last_updated_at: new Date(BASE_NOW_MS - 5000).toISOString()
        }], { nowMs: BASE_NOW_MS });

        const afterStale = await get("SELECT registration_deadline FROM opportunities WHERE title = 'National AI Challenge'");
        assert.strictEqual(afterStale.registration_deadline, extendedDeadline);
    });

    await test('12. Provider outage preserves existing records', async () => {
        const beforeCount = (await get('SELECT COUNT(*) as c FROM opportunities')).c;
        const failRes = await cacheSvc.syncProvider('brabble', {
            triggeredBy: 'test_outage',
            force: true,
            customFetcher: async () => ({ success: false, error: '503 Service Unavailable', items: [] })
        });
        assert.strictEqual(failRes.status, 'failed');
        assert.strictEqual(failRes.cachePreserved, true);
        const afterCount = (await get('SELECT COUNT(*) as c FROM opportunities')).c;
        assert.strictEqual(afterCount, beforeCount);
    });

    await test('13 & 15. Repeated cleanup idempotency and safe error handling', async () => {
        const res1 = await cacheSvc.cleanupExpiredOpportunities({ nowMs: BASE_NOW_MS, syncRunId: 'repeat_1' });
        const res2 = await cacheSvc.cleanupExpiredOpportunities({ nowMs: BASE_NOW_MS, syncRunId: 'repeat_2' });
        assert.strictEqual(res1.deletedCount, 0);
        assert.strictEqual(res2.deletedCount, 0);
        assert.strictEqual(res2.cleanupErrors.length, 0);
    });

    await test('16. Overlapping scheduler executions prevented by DB lock', async () => {
        const acquired1 = await cacheSvc.acquireProviderLock('global_6h_sync', 'owner_1', 60000);
        assert.strictEqual(acquired1, true);
        const overlapRes = await cacheSvc.syncAllProviders({ triggeredBy: 'overlap_test', force: true });
        assert.strictEqual(overlapRes.status, 'already_running');
        assert.strictEqual(overlapRes.skipped, true);
        await cacheSvc.releaseProviderLock('global_6h_sync', 'owner_1');
    });

    await test('17. Frontend / cache metadata read NEVER triggers provider synchronization', async () => {
        let syncCalled = false;
        const origSync = cacheSvc.syncAllProviders.bind(cacheSvc);
        cacheSvc.syncAllProviders = async () => { syncCalled = true; return {}; };
        try {
            const meta = await cacheSvc.checkAndServeCacheMetadata();
            assert.strictEqual(syncCalled, false);
            assert.ok(meta.cachedCount >= 0);
        } finally {
            cacheSvc.syncAllProviders = origSync;
        }
    });

    await test('18. Twelve-hour scheduler & Vercel cron configuration verified', async () => {
        assert.strictEqual(config.syncIntervalHours, 12);
        assert.strictEqual(cacheSvc.EXPIRY_GRACE_PERIOD_HOURS, 48);
        const vercelCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
        assert.strictEqual(vercelCfg.crons[0].schedule, '0 */12 * * *');
        assert.strictEqual(vercelCfg.crons[0].path, '/api/cron/sync-opportunities');
    });

    console.log(`\nCompleted: ${passed} test groups passed.`);
    try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
    process.exit(process.exitCode || 0);
}

runTests().catch((err) => {
    console.error(err);
    process.exit(1);
});
