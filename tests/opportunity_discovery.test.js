const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const TEST_DB_PATH = path.join(__dirname, '..', 'test_opportunity_discovery.db');
try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
process.env.SQLITE_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'test';
delete process.env.DATABASE_URL;
if (!process.env.BRABBLE_API_KEY) process.env.BRABBLE_API_KEY = 'test-brabble-key';
if (!process.env.APISH_API_KEY) process.env.APISH_API_KEY = 'test-apish-key';

const { run, get, all, initDB, getDb } = require('../src/db/sqlite');
const { createApp } = require('../server');
const opportunityDiscoveryService = require('../src/services/opportunity_discovery_service');
const config = require('../src/config/env');

let BASE_URL = '';
let server = null;
const futureDeadlineIso = new Date(Date.now() + 30 * 86400000).toISOString();
const futureDeadlineSql = futureDeadlineIso.slice(0, 19).replace('T', ' ');

test('Multi-Platform College Opportunity Discovery Test Suite', async (t) => {

    await t.test('1. Environment Configuration & API Keys are valid', async () => {
        assert.ok(config.brabble?.apiKey, 'BRABBLE_API_KEY must be defined in environment');
        assert.ok(config.apish?.apiKey, 'APISH_API_KEY must be defined in environment');
        assert.ok(config.brabble?.baseUrl.includes('brabble.ai'));
        assert.ok(config.apish?.baseUrl.includes('api.api.sh'));
        assert.ok(config.syncIntervalHours >= 1, 'Sync interval should be configured');
    });

    await t.test('2. Database Schema: opportunities and saved_opportunities tables exist', async () => {
        await initDB();
        const hackathonsCacheService = require('../src/services/hackathons_cache_service');
        await hackathonsCacheService.syncProvider('brabble', {
            triggeredBy: 'test_setup',
            force: true,
            customFetcher: async () => ({
                success: true,
                requestCount: 1,
                refreshedAt: new Date().toISOString(),
                items: [
                    { id: 'opp_m1', title: 'Mock National AI Hackathon 1', description: 'AI hackathon', organiser: 'IIT Delhi', type: 'HACKATHON', url: 'https://brabble.ai/h/1', source: 'Brabble', status: 'open', deadline: futureDeadlineIso, fee: 'Free', mode: 'ONLINE', tags: ['AI', 'Hackathon'] },
                    { id: 'opp_m2', title: 'Mock National AI Hackathon 2', description: 'ML hackathon', organiser: 'IIT Bombay', type: 'HACKATHON', url: 'https://brabble.ai/h/2', source: 'Brabble', status: 'open', deadline: futureDeadlineIso, fee: 'Free', mode: 'ONLINE', tags: ['ML', 'Hackathon'] },
                    { id: 'opp_m3', title: 'Mock Cloud Challenge 3', description: 'Cloud hackathon', organiser: 'NIT Trichy', type: 'HACKATHON', url: 'https://brabble.ai/h/3', source: 'Brabble', status: 'open', deadline: futureDeadlineIso, fee: 'Free', mode: 'ONLINE', tags: ['Cloud', 'Hackathon'] },
                    { id: 'opp_m4', title: 'Mock Systems Hackathon 4', description: 'Systems hackathon', organiser: 'IIIT Hyderabad', type: 'HACKATHON', url: 'https://brabble.ai/h/4', source: 'Brabble', status: 'open', deadline: futureDeadlineIso, fee: 'Free', mode: 'ONLINE', tags: ['Systems', 'Hackathon'] },
                    { id: 'opp_m5', title: 'Mock Web3 Hackathon 5', description: 'Web3 hackathon', organiser: 'IIT Kanpur', type: 'HACKATHON', url: 'https://brabble.ai/h/5', source: 'Brabble', status: 'open', deadline: futureDeadlineIso, fee: 'Free', mode: 'ONLINE', tags: ['Web3', 'Hackathon'] },
                    { id: 'opp_m6', title: 'Mock Coding Competition 6', description: 'Coding competition', organiser: 'BITS Pilani', type: 'COMPETITION', url: 'https://brabble.ai/c/6', source: 'Brabble', status: 'open', deadline: futureDeadlineIso, fee: 'Free', mode: 'ONLINE', tags: ['Coding', 'Competition'] }
                ]
            })
        });
        const app = createApp();
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        BASE_URL = `http://127.0.0.1:${server.address().port}`;
        const oppCols = await all('PRAGMA table_info(opportunities)');
        const colNames = oppCols.map(c => c.name);

        const requiredCols = [
            'id', 'title', 'description', 'organiser', 'source_platform',
            'source_ids', 'source_urls', 'original_registration_url',
            'opportunity_type', 'registration_status', 'registration_deadline',
            'prize_details', 'eligibility', 'team_size', 'participation_fee',
            'is_free', 'mode', 'city', 'category', 'skills', 'source_metadata'
        ];

        for (const col of requiredCols) {
            assert.ok(colNames.includes(col), `Column "${col}" must exist in opportunities table`);
        }

        const savedCols = await all('PRAGMA table_info(saved_opportunities)');
        const savedColNames = savedCols.map(c => c.name);
        assert.ok(savedColNames.includes('student_email'), 'student_email column must exist in saved_opportunities');
        assert.ok(savedColNames.includes('opportunity_id'), 'opportunity_id column must exist in saved_opportunities');
    });

    await t.test('3. Brabble Normalization: converts raw Brabble listing into unified schema', async () => {
        const rawBrabble = {
            id: 'mock_brabble_01',
            title: 'Global AI Hackathon 2026',
            description: 'Build cutting-edge LLM and agentic workflows for education.',
            organiser: 'OpenAI Dev Community',
            type: 'HACKATHON',
            url: 'https://brabble.ai/hackathons/global-ai-2026',
            source: 'Unstop',
            status: 'open',
            deadline: futureDeadlineIso,
            prize: { label: '$25,000 in Cash & API Credits', inr: 2000000 },
            eligibility: ['Open to all university students'],
            team: '1-4 Members',
            fee: 'Free',
            mode: 'ONLINE',
            city: 'Remote',
            tags: ['AI', 'Python', 'LLM', 'Hackathon']
        };

        const normalized = opportunityDiscoveryService.normalizeBrabbleListing(rawBrabble);
        assert.equal(normalized.id, 'brabble_mock_brabble_01');
        assert.equal(normalized.title, 'Global AI Hackathon 2026');
        assert.equal(normalized.organiser, 'OpenAI Dev Community');
        assert.equal(normalized.source_platform, 'Unstop');
        assert.equal(normalized.opportunity_type, 'Hackathon');
        assert.equal(normalized.registration_status, 'Open');
        assert.equal(normalized.mode, 'Online');
        assert.equal(normalized.is_free, 1);
        assert.equal(normalized.participation_fee, 'Free');
        assert.ok(normalized.skills.includes('AI'));
    });

    await t.test('4. API.SH Unstop Normalization: converts raw Unstop item into unified schema', async () => {
        const rawUnstop = {
            id: 1836017,
            title: 'National Coding Championship 2026',
            organisation: { name: 'IIT Delhi Techfest' },
            type: 'competitions',
            url: 'https://unstop.com/competitions/national-coding-championship-2026-1836017',
            registration_end: futureDeadlineSql,
            start_date: futureDeadlineIso.slice(0, 10),
            end_date: futureDeadlineIso.slice(0, 10),
            prizes: 'INR 1,50,000',
            team_size: '2-4 members',
            paid: 0,
            region: 'online',
            skills: ['Data Structures', 'Algorithms', 'C++']
        };

        const normalized = opportunityDiscoveryService.normalizeApishItem(rawUnstop);
        assert.equal(normalized.id, 'apish_1836017');
        assert.equal(normalized.title, 'National Coding Championship 2026');
        assert.equal(normalized.organiser, 'IIT Delhi Techfest');
        assert.equal(normalized.source_platform, 'Unstop');
        assert.equal(normalized.opportunity_type, 'Competition');
        assert.equal(normalized.registration_status, 'Open');
        assert.equal(normalized.mode, 'Online');
        assert.equal(normalized.is_free, 1);
        assert.equal(normalized.original_registration_url, 'https://unstop.com/competitions/national-coding-championship-2026-1836017');
    });

    await t.test('5. Deduplication & Reconciliation: detects cross-source match and merges rich fields', () => {
        const existingRecord = {
            id: 'brabble_100',
            title: 'Smart India Hackathon SIH 2026',
            organiser: 'AICTE / MoE',
            description: 'Brief description from Brabble.',
            original_registration_url: 'https://unstop.com/hackathons/smart-india-hackathon-2026',
            source_platform: 'Unstop',
            source_ids: { brabble: '100' },
            source_urls: { brabble: 'https://brabble.ai/listing/100', canonical: 'https://unstop.com/hackathons/smart-india-hackathon-2026' },
            opportunity_type: 'Hackathon',
            registration_status: 'Open',
            prize_details: '₹1,00,000 per problem statement',
            team_size: '6 Members',
            participation_fee: 'Free',
            is_free: 1,
            mode: 'Hybrid',
            city: 'New Delhi',
            skills: ['IoT', 'AI', 'Cloud'],
            last_updated_at: '2026-11-20T10:00:00Z'
        };

        const incomingUnstop = {
            id: 'apish_99999',
            title: 'Smart India Hackathon SIH 2026',
            organiser: 'AICTE MoE Govt of India',
            description: 'Extensive 500-word comprehensive description with detailed track guidelines from API.SH.',
            original_registration_url: 'https://unstop.com/hackathons/smart-india-hackathon-2026/',
            source_platform: 'Unstop',
            source_ids: { unstop: '99999' },
            source_urls: { unstop: 'https://unstop.com/hackathons/smart-india-hackathon-2026' },
            opportunity_type: 'Hackathon',
            registration_status: 'Closing Soon',
            prize_details: '₹1,00,000 per problem statement + Incubation Support',
            team_size: '6 Members (Mandatory 1 Female Member)',
            eligibility: 'All AICTE approved college students',
            participation_fee: 'Free',
            is_free: 1,
            mode: 'Hybrid',
            city: 'New Delhi',
            skills: ['IoT', 'AI', 'Cloud', 'Cybersecurity', 'Smart Automation'],
            last_updated_at: '2026-11-30T15:00:00Z'
        };

        const isMatch = opportunityDiscoveryService.isMatch(incomingUnstop, existingRecord);
        assert.equal(isMatch, true, 'Records should match via canonical URL and normalized title');

        const reconciled = opportunityDiscoveryService.reconcileOpportunity(existingRecord, incomingUnstop);
        assert.ok(reconciled.source_platform.includes('Unstop'));
        const sourceIds = typeof reconciled.source_ids === 'string' ? JSON.parse(reconciled.source_ids) : reconciled.source_ids;
        assert.deepEqual(sourceIds, { brabble: '100', unstop: '99999' }, 'Both source IDs should be preserved');
        assert.equal(reconciled.description, incomingUnstop.description, 'Longer description should be preserved');
        assert.equal(reconciled.eligibility, incomingUnstop.eligibility, 'Missing eligibility should be populated');
        assert.equal(reconciled.registration_status, 'Closing Soon', 'Newer status should take precedence');
        assert.ok(reconciled.skills.includes('Cybersecurity'), 'Merged skills should include all unique tags');
    });

    await t.test('6. GET /api/opportunities/stats returns valid aggregate metrics and platforms breakdown', async () => {
        const res = await fetch(`${BASE_URL}/api/opportunities/stats`);
        assert.equal(res.status, 200);
        const data = await res.json();

        assert.equal(data.success, true);
        assert.ok(data.stats, 'Stats object must exist');
        assert.ok(typeof data.stats.totalOpportunities === 'number');
        assert.ok(data.stats.totalOpportunities > 0, 'Database should contain synced opportunities');
        assert.ok(typeof data.stats.totalHackathons === 'number');
        assert.ok(typeof data.stats.totalCompetitions === 'number');
        assert.ok(typeof data.stats.openRegistrations === 'number');
        assert.ok(typeof data.stats.onlineOpportunities === 'number');
        assert.ok(typeof data.stats.freeOpportunities === 'number');
        assert.ok(typeof data.stats.platforms === 'object');
    });

    await t.test('7. GET /api/opportunities/sync-status returns discovery engine state', async () => {
        const res = await fetch(`${BASE_URL}/api/opportunities/sync-status`);
        assert.equal(res.status, 200);
        const data = await res.json();

        assert.equal(data.success, true);
        assert.ok(data.status === 'success' || data.status === 'healthy' || data.status === 'idle');
        assert.ok(data.lastSyncTime !== undefined);
    });

    await t.test('8. GET /api/opportunities supports search, filters, pagination and sorting', async () => {
        // A. Basic pagination
        const res1 = await fetch(`${BASE_URL}/api/opportunities?page=1&limit=5`);
        assert.equal(res1.status, 200);
        const d1 = await res1.json();
        assert.equal(d1.success, true);
        assert.equal(d1.page, 1);
        assert.equal(d1.opportunities.length, 5);
        assert.ok(d1.total >= 5);

        // B. Filter by opportunityType=hackathon
        const res2 = await fetch(`${BASE_URL}/api/opportunities?opportunityType=hackathon&limit=5`);
        assert.equal(res2.status, 200);
        const d2 = await res2.json();
        assert.equal(d2.success, true);
        for (const item of d2.opportunities) {
            assert.equal(item.opportunityType.toLowerCase(), 'hackathon');
        }

        // C. Filter by mode=online
        const res3 = await fetch(`${BASE_URL}/api/opportunities?mode=online&limit=5`);
        assert.equal(res3.status, 200);
        const d3 = await res3.json();
        assert.equal(d3.success, true);
        for (const item of d3.opportunities) {
            assert.equal(item.mode.toLowerCase(), 'online');
        }

        // D. Filter by participationFee=free
        const res4 = await fetch(`${BASE_URL}/api/opportunities?participationFee=free&limit=5`);
        assert.equal(res4.status, 200);
        const d4 = await res4.json();
        assert.equal(d4.success, true);
        for (const item of d4.opportunities) {
            assert.equal(item.isFree, true);
        }

        // E. Sorting by deadline_asc
        const res5 = await fetch(`${BASE_URL}/api/opportunities?sortBy=deadline_asc&limit=5`);
        assert.equal(res5.status, 200);
        const d5 = await res5.json();
        assert.equal(d5.success, true);
        assert.ok(d5.opportunities.length > 0);
    });

    await t.test('9. GET /api/opportunities/:id returns full single opportunity details', async () => {
        // Fetch first opportunity from list
        const listRes = await fetch(`${BASE_URL}/api/opportunities?limit=1`);
        const listData = await listRes.json();
        assert.ok(listData.opportunities.length > 0);
        const targetId = listData.opportunities[0].id;

        const res = await fetch(`${BASE_URL}/api/opportunities/${encodeURIComponent(targetId)}`);
        assert.equal(res.status, 200);
        const data = await res.json();

        assert.equal(data.success, true);
        assert.equal(data.opportunity.id, targetId);
        assert.ok(data.opportunity.title);
        assert.ok(data.opportunity.sourcePlatform);
        assert.ok(data.opportunity.originalRegistrationUrl);

        // Test non-existent id
        const notFoundRes = await fetch(`${BASE_URL}/api/opportunities/non_existent_id_xyz`);
        assert.equal(notFoundRes.status, 404);
    });

    await t.test('10. GET /api/opportunities/recommended returns personalized recommendations with match reasons', async () => {
        const res = await fetch(`${BASE_URL}/api/opportunities/recommended?limit=4`);
        assert.equal(res.status, 200);
        const data = await res.json();

        assert.equal(data.success, true);
        assert.ok(Array.isArray(data.recommended));
        assert.ok(data.recommended.length > 0);

        const firstRec = data.recommended[0];
        assert.ok(firstRec.title);
        assert.ok(firstRec.matchReason, 'Recommendation must include matchReason explanation');
    });

    await t.test('11. POST /api/opportunities/:id/save bookmarks and unsaves opportunities for students', async () => {
        const { run } = require('../src/db/sqlite');
        const { issueSessionToken } = require('../src/services/auth_service');
        const listRes = await fetch(`${BASE_URL}/api/opportunities?limit=1`);
        const listData = await listRes.json();
        const testOppId = listData.opportunities[0].id;
        const testEmail = 'automated_test_student@mycollegio.in';
        const u = await run(
            `INSERT INTO users (name, email, role, status, approval_status, email_verified)
             VALUES ('Opp Student', ?, 'student', 'active', 'approved', 1)`,
            [testEmail]
        );
        const oppToken = (await issueSessionToken({ id: u.lastID, role: 'student' }, { ipAddress: '127.0.0.1', userAgent: 'opp-test' })).token;

        // 1. Save
        const saveRes = await fetch(`${BASE_URL}/api/opportunities/${encodeURIComponent(testOppId)}/save`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${oppToken}` },
            body: JSON.stringify({})
        });
        assert.equal(saveRes.status, 200);
        const saveData = await saveRes.json();
        assert.equal(saveData.success, true);

        // 2. Verify in saved list
        const getSavedRes = await fetch(`${BASE_URL}/api/opportunities/student/saved`, {
            headers: { Authorization: `Bearer ${oppToken}` }
        });
        assert.equal(getSavedRes.status, 200);
        const savedData = await getSavedRes.json();
        assert.equal(savedData.success, true);
        assert.ok(savedData.saved.some(s => s.id === testOppId), 'Saved list must contain the bookmarked opportunity');

        // 3. Unsave (DELETE)
        const deleteRes = await fetch(`${BASE_URL}/api/opportunities/${encodeURIComponent(testOppId)}/save`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${oppToken}` }
        });
        assert.equal(deleteRes.status, 200);
        const deleteData = await deleteRes.json();
        assert.equal(deleteData.success, true);

        // Verify removed
        const checkRes = await fetch(`${BASE_URL}/api/opportunities/student/saved`, {
            headers: { Authorization: `Bearer ${oppToken}` }
        });
        const checkData = await checkRes.json();
        assert.ok(!checkData.saved.some(s => s.id === testOppId), 'Opportunity should be removed from saved list');
    });

    await t.test('12. GET /api/competitions works as alias endpoint', async () => {
        const res = await fetch(`${BASE_URL}/api/competitions?limit=3`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.equal(data.opportunities.length, 3);
    });

    await t.test('13. Backward compatibility: dual-write into hackathons table is maintained', async () => {
        const count = await get('SELECT COUNT(*) as count FROM hackathons');
        assert.ok(count && count.count > 0, 'hackathons table must have synchronized opportunities for backward compatibility');

        const sample = await get('SELECT * FROM hackathons ORDER BY id DESC LIMIT 1');
        assert.ok(sample.title);
        assert.ok(sample.registration_url);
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
