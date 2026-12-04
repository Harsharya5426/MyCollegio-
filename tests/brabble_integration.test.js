const assert = require('assert');
const fs = require('fs');
const path = require('path');

const TEST_DB_PATH = path.join(__dirname, '..', 'test_brabble_integration.db');
try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
process.env.DB_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';

require('../src/config/env');
delete process.env.DATABASE_URL;
const { initDB, all, get, run } = require('../src/db/sqlite');
const oppSvc = require('../src/services/opportunity_discovery_service');
const cacheSvc = require('../src/services/hackathons_cache_service');

async function runTests() {
    await initDB();
    await run('DELETE FROM opportunities');
    await run('DELETE FROM hackathons_competitions_cache');
    await run("UPDATE provider_sync_state SET last_successful_sync_at = NULL, next_eligible_sync_at = NULL, retry_after_at = NULL, lock_owner = NULL WHERE provider_key = 'brabble'");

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

    const futureIso = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();

    await test('1. normalizeBrabbleListing maps Brabble.ai payload accurately', async () => {
        const norm = oppSvc.normalizeBrabbleListing({
            id: 'devpost-9991',
            title: 'Global GenAI Hack',
            description: 'Build next-gen AI tools',
            organizer: 'Devpost Host',
            platform: 'Devpost',
            url: 'https://devpost.com/global-genai-hack',
            deadline: futureIso,
            mode: 'Online',
            prize: '$10,000',
            tags: ['AI', 'Cloud']
        }, new Date().toISOString());

        assert.strictEqual(norm.title, 'Global GenAI Hack');
        assert.strictEqual(norm.source_ids.brabble, 'devpost-9991');
        assert.strictEqual(norm.original_registration_url, 'https://devpost.com/global-genai-hack');
        assert.strictEqual(norm.registration_deadline, futureIso);
    });

    await test('2. Brabble sync inserts new records and updates existing records without duplicates', async () => {
        const res1 = await cacheSvc.syncProvider('brabble', {
            triggeredBy: 'test_sync_1',
            force: true,
            customFetcher: async () => ({
                success: true,
                items: [{
                    id: 'brab-1001',
                    title: 'Brabble Cloud Summit Hack',
                    description: 'Initial description',
                    organizer: 'CloudOrg',
                    platform: 'Devpost',
                    url: 'https://devpost.com/brab-1001',
                    deadline: futureIso
                }],
                refreshedAt: new Date().toISOString(),
                requestCount: 1
            })
        });
        assert.strictEqual(res1.status, 'success');
        assert.strictEqual(res1.savedNew, 1);

        // Second sync with updated description -> updates existing row, zero duplicates
        const res2 = await cacheSvc.syncProvider('brabble', {
            triggeredBy: 'test_sync_2',
            force: true,
            customFetcher: async () => ({
                success: true,
                items: [{
                    id: 'brab-1001',
                    title: 'Brabble Cloud Summit Hack',
                    description: 'Updated description with expanded prize pool and tracks',
                    organizer: 'CloudOrg',
                    platform: 'Devpost',
                    url: 'https://devpost.com/brab-1001',
                    deadline: futureIso
                }],
                refreshedAt: new Date(Date.now() + 5000).toISOString(),
                requestCount: 1
            })
        });
        assert.strictEqual(res2.status, 'success');
        assert.strictEqual(res2.savedNew, 0);
        assert.strictEqual(res2.updatedCount, 1);

        const rows = await all("SELECT * FROM opportunities WHERE title = 'Brabble Cloud Summit Hack'");
        assert.strictEqual(rows.length, 1);
        assert.ok(rows[0].description.includes('Updated description'));
    });

    await test('3. Timeout or invalid API response preserves existing cached Brabble records', async () => {
        const before = (await get('SELECT COUNT(*) as c FROM opportunities')).c;
        const resFail = await cacheSvc.syncProvider('brabble', {
            triggeredBy: 'test_timeout',
            force: true,
            customFetcher: async () => ({
                success: false,
                error: 'Request timeout after 12000ms',
                items: []
            })
        });
        assert.strictEqual(resFail.status, 'failed');
        assert.strictEqual(resFail.cachePreserved, true);
        const after = (await get('SELECT COUNT(*) as c FROM opportunities')).c;
        assert.strictEqual(after, before);
    });

    await test('4. Visitor cache metadata read does NOT trigger Brabble API requests', async () => {
        let called = false;
        const orig = cacheSvc.syncAllProviders.bind(cacheSvc);
        cacheSvc.syncAllProviders = async () => { called = true; return {}; };
        try {
            await cacheSvc.checkAndServeCacheMetadata();
            assert.strictEqual(called, false);
        } finally {
            cacheSvc.syncAllProviders = orig;
        }
    });

    try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
    console.log(`\nCompleted: ${passed} Brabble.ai integration test groups passed.`);
    process.exit(process.exitCode || 0);
}

runTests().catch((err) => {
    console.error(err);
    process.exit(1);
});
