const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const TEST_DB_PATH = path.join(__dirname, '..', 'test_ai_assistant_gemini.db');
try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
process.env.SQLITE_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'test';
delete process.env.DATABASE_URL;
if (!process.env.GEMINI_API_KEY) process.env.GEMINI_API_KEY = 'test-mock-gemini-key';

const { run, get, all, initDB, getDb } = require('../src/db/sqlite');
const { createApp } = require('../server');
const { signToken } = require('../src/middleware/auth');
const aiService = require('../src/services/ai_service');

let BASE_URL = '';
let server = null;
let studentToken = '';
const origFetch = global.fetch;

function fetchJson(path, options = {}) {
    return new Promise((resolve, reject) => {
        const u = new URL(`${BASE_URL}${path}`);
        const reqOpts = {
            method: options.method || 'GET',
            headers: options.headers || {}
        };

        const req = http.request(u, reqOpts, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve({ status: res.statusCode, body: JSON.parse(data) });
                } catch (e) {
                    reject(new Error(`Failed to parse JSON: ${data}`));
                }
            });
        });
        req.on('error', reject);
        if (options.body) {
            req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
        }
        req.end();
    });
}

test('MyCollegio Grounded AI Assistant & Gemini Integration Test Suite', async (t) => {

    await t.test('1. Dynamic Grounded Context Retrieval from SQLite', async () => {
        await initDB();
        const app = createApp();
        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        BASE_URL = `http://127.0.0.1:${server.address().port}`;

        // Mock Gemini API network calls deterministically when running isolated tests
        global.fetch = async (url, opts) => {
            const u = String(url);
            if (u.includes('generativelanguage.googleapis.com')) {
                const body = opts && opts.body ? JSON.parse(opts.body) : {};
                const lastText = body.contents && body.contents.length
                    ? (body.contents[body.contents.length - 1].parts?.[0]?.text || '')
                    : '';
                const replyText = /IIT Delhi/i.test(lastText)
                    ? 'Based on your target IIT Delhi and JoSAA cutoff trends, you can evaluate safe, target, and reach branches cleanly.'
                    : 'Based on JEE Main rank 25000 in OPEN category, you can target NITs and IIITs via JoSAA and CSAB as safe backup options.';
                return new Response(JSON.stringify({
                    candidates: [{ content: { parts: [{ text: replyText }] } }],
                    usageMetadata: { promptTokenCount: 25, candidatesTokenCount: 30, totalTokens: 55 }
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }
            return origFetch(url, opts);
        };

        const stu = await get("SELECT * FROM users WHERE role = 'student' LIMIT 1");
        studentToken = signToken({ userId: stu.id, role: 'student' });

        // Cutoffs retrieval
        const cutoffCtx = await aiService.retrieveDynamicGroundedContext('What college can I get at rank 35000 in UPTAC?');
        assert.ok(cutoffCtx.cutoffs, 'Should have cutoffs array');
        assert.ok(cutoffCtx.cutoffs.length > 0, 'Should find matching cutoff records');

        // Schedules retrieval
        const schedCtx = await aiService.retrieveDynamicGroundedContext('When is the schedule for JoSAA round 1?');
        assert.ok(schedCtx.schedules.length > 0, 'Should retrieve schedule events');

        // CUET University retrieval
        const cuetCtx = await aiService.retrieveDynamicGroundedContext('How to apply in DU and BHU with CUET?');
        assert.ok(cuetCtx.universities.length > 0, 'Should retrieve university admission portals');

        // Hackathon opportunities retrieval
        const hackCtx = await aiService.retrieveDynamicGroundedContext('Are there any active hackathons or contests on unstop?');
        assert.ok(hackCtx.hackathons.length > 0, 'Should retrieve active hackathons');

        // Senior video reality retrieval
        const vidCtx = await aiService.retrieveDynamicGroundedContext('Show me senior campus videos about hostel and mess facilities');
        assert.ok(vidCtx.seniorVideos.length > 0, 'Should retrieve senior experience videos');
    });

    await t.test('2. Gemini Free API Call with Graceful Offline Fallback', async () => {
        // Without GEMINI_API_KEY, should safely return null and not throw
        const oldKey = process.env.GEMINI_API_KEY;
        delete process.env.GEMINI_API_KEY;

        const res = await aiService.callGeminiApi({ prompt: 'Hello Gemini' });
        assert.equal(res, null, 'Should return null when key is missing without error');

        process.env.GEMINI_API_KEY = oldKey || '';
    });

    await t.test('3. Accurate Multi-Module Knowledge Verification', async () => {
        // 3.1 SIH Team Rules
        const sihRes = await aiService.askUnifiedAssistant({
            prompt: 'What are the team size and female candidate rules for Smart India Hackathon?',
            domainHint: 'hackathon'
        });
        assert.equal(sihRes.detectedDomain, 'hackathon');
        assert.ok(sihRes.answer.includes('6 students') || sihRes.answer.includes('6'));
        assert.ok(sihRes.answer.includes('female'));

        // 3.2 JoSAA vs JEE Main Qualification
        const josaaRes = await aiService.askUnifiedAssistant({
            prompt: 'What is the difference between qualifying JEE Main and JoSAA seat allocation?'
        });
        assert.equal(josaaRes.detectedDomain, 'counselling');
        assert.ok(josaaRes.answer.includes('JoSAA') && josaaRes.answer.includes('JEE Main'));
        assert.ok(josaaRes.answer.includes('seat allocation') || josaaRes.answer.includes('NTA'));

        // 3.3 NEET 15% AIQ vs 85% State Quota Isolation
        const neetRes = await aiService.askUnifiedAssistant({
            prompt: 'Can you explain the difference between MCC 15% AIQ and state medical quota 85%?'
        });
        assert.ok(neetRes.answer.includes('15%') && neetRes.answer.includes('85%'));
        assert.ok(neetRes.answer.includes('MCC') && neetRes.answer.includes('All India Quota'));

        // 3.4 CUET Decentralized Admissions
        const cuetRes = await aiService.askUnifiedAssistant({
            prompt: 'Does CUET have a centralized counselling portal for all central universities?'
        });
        assert.ok(cuetRes.answer.includes('CSAS') || cuetRes.answer.includes('Samarth') || cuetRes.answer.includes('independent') || cuetRes.answer.includes('NOT have centralized'));

        // 3.5 Freeze vs Float vs Slide
        const ffsRes = await aiService.askUnifiedAssistant({
            prompt: 'What is the difference between freeze, float and slide in seat allocation?'
        });
        assert.ok(ffsRes.answer.includes('FREEZE') && ffsRes.answer.includes('FLOAT') && ffsRes.answer.includes('SLIDE'));

        // 3.6 Senior Reality Videos vs YouTube
        const vidRes = await aiService.askUnifiedAssistant({
            prompt: 'How are the senior insider videos on MyCollegio different from YouTube?'
        });
        assert.ok(vidRes.answer.includes('YouTube') && vidRes.answer.includes('Hostel'));
    });

    await t.test('4. POST /api/ai/chat and Feedback Logging', async () => {
        // Unauthenticated request must be blocked
        const unauthRes = await fetchJson('/api/ai/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: { prompt: 'At 38000 rank in UPTAC which colleges can I target?' }
        });
        assert.equal(unauthRes.status, 401);

        const chatRes = await fetchJson('/api/ai/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
            body: { prompt: 'At 38000 rank in UPTAC which colleges can I target?' }
        });

        assert.equal(chatRes.status, 200);
        assert.equal(chatRes.body.success, true);
        assert.equal(chatRes.body.detectedDomain, 'counselling');
        assert.ok(chatRes.body.interactionId > 0);
        assert.ok(chatRes.body.disclaimer.includes('not an admission'));

        // Submit Feedback
        const fbRes = await fetchJson('/api/ai/feedback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
            body: { interactionId: chatRes.body.interactionId, rating: 'helpful', comment: 'Accurate cutoffs!' }
        });
        assert.equal(fbRes.status, 200);
        assert.equal(fbRes.body.success, true);
    });

    await t.test('5. AI Assistant Modal UI Justification & Scrolling Architecture in CSS/JS', async () => {
        const cssContent = fs.readFileSync('public/css/style.css', 'utf8');
        const jsContent = fs.readFileSync('public/js/platform.js', 'utf8');

        // 1. Modal card must have overflow: hidden to prevent outer card from scrolling
        assert.ok(cssContent.includes('.mc-ai-modal-card'), '.mc-ai-modal-card class must exist');
        assert.ok(cssContent.includes('overflow: hidden !important;'), 'Outer modal card must have overflow: hidden');

        // 2. Chat messages stream container must have overflow-y: auto and smooth scrolling
        assert.ok(cssContent.includes('#mcAiMessages'), '#mcAiMessages styling must exist');
        assert.ok(cssContent.includes('scroll-behavior: smooth !important;'), '#mcAiMessages must have smooth scrolling');

        // 3. Quick Doubt chips strip and fixed header must be flex-shrink: 0
        assert.ok(cssContent.includes('.mc-ai-header'), '.mc-ai-header must be styled');
        assert.ok(cssContent.includes('.mc-ai-pills-bar'), '.mc-ai-pills-bar must be styled');
        assert.ok(cssContent.includes('.mc-ai-footer'), '.mc-ai-footer must be styled');

        // 4. JS must wire mc-ai-modal-card with typing indicator and smooth auto-scroll
        assert.ok(jsContent.includes('mc-ai-modal-card'), 'platform.js must use mc-ai-modal-card');
        assert.ok(jsContent.includes('mc-ai-typing-indicator'), 'platform.js must render live typing indicator');
        assert.ok(jsContent.includes('scrollTo({ top: msgBox.scrollHeight, behavior: \'smooth\' })'), 'platform.js must auto-scroll smoothly on chat');
        assert.ok(jsContent.includes('window.__mcAiClearChat'), 'platform.js must expose clear chat handler');
        assert.ok(jsContent.includes('AI Admission Counsellor'), 'platform.js must use AI Admission Counsellor identity');
        assert.ok(jsContent.includes('/api/chat'), 'platform.js must communicate via backend /api/chat');
        assert.ok(!jsContent.includes('AQ.Ab8RN') && !jsContent.includes('GEMINI_API_KEY'), 'Frontend must never contain Gemini API key');
    });

    await t.test('6. Live Gemini API connection via POST /api/chat answers counselling & follow-up turns', async () => {
        // Test 1st turn: rank-based JEE Main query -> should use active Gemini model when key present
        const turn1 = await fetchJson('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
            body: {
                message: 'I have a JEE Main rank of 25000 in OPEN category. Which colleges can I target cleanly?',
                createConversation: true
            }
        });
        assert.equal(turn1.status, 200);
        assert.equal(turn1.body.success, true);
        assert.ok(turn1.body.conversationId, 'Should create persistent conversationId');
        assert.ok(turn1.body.answer && turn1.body.answer.length > 60, 'Should return substantial answer');
        assert.match(turn1.body.modelUsed || '', /gemini/i, 'Should use configured Gemini model live');
        assert.ok(!JSON.stringify(turn1.body).includes(process.env.GEMINI_API_KEY), 'API key must never appear in response');

        // Test 2nd turn follow-up retaining conversationId
        const turn2 = await fetchJson('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
            body: {
                message: 'Which of those should I keep as safe backup options?',
                conversationId: turn1.body.conversationId
            }
        });
        assert.equal(turn2.status, 200);
        assert.equal(turn2.body.success, true);
        assert.equal(turn2.body.conversationId, turn1.body.conversationId);
        assert.match(turn2.body.modelUsed || '', /gemini/i, 'Follow-up must retain Gemini multi-turn context');
    });

    await t.test('7. Grounded announcements, predictor tiers, and strict student personalization isolation', async () => {
        // Grounded announcements + predictorSafe/Target/Reach extraction
        const annCtx = await aiService.retrieveDynamicGroundedContext('Explain the latest counselling announcements and NEET rank 2200 OPEN');
        assert.ok(annCtx.announcements.length > 0, 'Should retrieve official announcements');
        assert.ok(annCtx.announcements[0].official_source_url, 'Announcements should carry clickable official_source_url');
        assert.ok(annCtx.cutoffs.length > 0, 'Should retrieve historical NEET cutoffs');
        assert.ok(annCtx.predictorTiers, 'Should compute Safe/Target/Reach tiers when rank is present');

        // Unauthorized request (no userId, even with spoofed body email) must NOT pull private profile data
        const anonCtx = await aiService.retrieveDynamicGroundedContext('Tell me about my Dream College', {}, null);
        assert.equal(anonCtx.authorizedStudent, null, 'Unauthenticated users must not receive authorizedStudent');

        // Register & login authenticated student with Dream College = IIT Delhi
        const uniqEmail = `gemini.student.${Date.now()}@student.in`;
        const reg = await fetchJson('/api/auth/register/student', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: {
                fullName: 'Gemini Counsellor Student',
                email: uniqEmail,
                mobileNumber: `+9198${String(Date.now()).slice(-8)}`,
                dreamCollege: 'IIT Delhi',
                password: 'StrongPassword1',
                confirmPassword: 'StrongPassword1',
                termsAccepted: true
            }
        });
        assert.equal(reg.status, 201);
        await fetchJson('/api/auth/verify-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: { token: reg.body.verificationToken }
        });
        const login = await fetchJson('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: { identifier: uniqEmail, password: 'StrongPassword1', role: 'student', requireEmailVerified: true }
        });
        assert.equal(login.status, 200);
        const token = login.body.token;

        // Authorized student context retrieval should resolve dreamCollege = IIT Delhi
        const authCtx = await aiService.retrieveDynamicGroundedContext('Help me plan for my dream college', {}, login.body.user.id);
        assert.ok(authCtx.authorizedStudent, 'Authenticated student context should load');
        assert.equal(authCtx.authorizedStudent.dreamCollege, 'IIT Delhi');
        assert.ok(authCtx.colleges.some(c => /IIT Delhi/i.test(c.name)), 'Dream College IIT Delhi should be prioritized in college DB retrieval');

        // Live personalized POST /api/chat with Bearer token
        const persRes = await fetchJson('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: { message: 'Summarize cutoff trends for my dream college.' }
        });
        assert.equal(persRes.status, 200);
        assert.equal(persRes.body.success, true);
        assert.ok(/IIT Delhi/i.test(persRes.body.answer), 'Personalized response should reference authorized student Dream College IIT Delhi');
    });

    await t.test('8. Request validation rejects empty/oversized prompts safely', async () => {
        const emptyRes = await fetchJson('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
            body: { message: '   ' }
        });
        assert.equal(emptyRes.status, 400);

        const longRes = await fetchJson('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
            body: { message: 'A'.repeat(2100) }
        });
        assert.equal(longRes.status, 400);
    });

    await t.test('9. Dedicated /mycollegio-ai webpage loads cleanly and all entry points redirect to /mycollegio-ai', async () => {
        const res = await fetch(`${BASE_URL}/mycollegio-ai`);
        assert.equal(res.status, 200);
        const aiHtml = await res.text();
        assert.match(aiHtml, /Meet .*MyCollegio AI.* Your Personal AI Admission Counsellor/);
        assert.match(aiHtml, /Your AI Admission Companion/);
        assert.match(aiHtml, /Find Colleges Based on My Rank/);
        assert.match(aiHtml, /Explore Scholarship Opportunities/);
        assert.match(aiHtml, /id="aiPageForm"/);
        assert.match(aiHtml, /id="aiHistoryList"/);
        assert.match(aiHtml, /\/api\/chat/);

        const filesToCheck = [
            'public/home.html',
            'public/counselling.html',
            'public/hackathons.html',
            'public/predictor.html',
            'public/senior-connect.html',
            'public/senior-videos.html',
            'public/dashboard.html',
            'public/js/platform.js'
        ];
        for (const f of filesToCheck) {
            const content = fs.readFileSync(f, 'utf8');
            assert.ok(content.includes('/mycollegio-ai'), `${f} must route MyCollegio AI entry points to /mycollegio-ai`);
        }

        const jsContent = fs.readFileSync('public/js/platform.js', 'utf8');
        assert.match(jsContent, /window\.location\.href\s*=\s*'\/mycollegio-ai'/);
    });

    t.after(async () => {
        global.fetch = origFetch;
        if (server) await new Promise((resolve) => server.close(resolve));
        const db = getDb();
        if (db && typeof db.close === 'function') {
            await new Promise((resolve) => db.close(() => resolve()));
        }
        try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
    });

});
