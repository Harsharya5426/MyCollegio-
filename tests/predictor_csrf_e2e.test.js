const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');

const TEST_DB_PATH = path.join(__dirname, '..', 'test_predictor_csrf_e2e.db');
try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
process.env.DB_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'production';
process.env.DATABASE_URL = '';

require('../src/config/env');
delete process.env.DATABASE_URL;
const { initDB } = require('../src/db/sqlite');
const { createApp } = require('../server');
const otpDeliveryService = require('../src/services/otp_delivery_service');

function extractCookies(setCookieHeaders = []) {
    const map = {};
    for (const h of setCookieHeaders) {
        const [pair] = h.split(';');
        const eqIdx = pair.indexOf('=');
        if (eqIdx > 0) map[pair.slice(0, eqIdx).trim()] = pair.slice(eqIdx + 1).trim();
    }
    return map;
}

function cookieHeader(map) {
    return Object.entries(map).filter(([, v]) => v !== '').map(([k, v]) => `${k}=${v}`).join('; ');
}

async function runTests() {
    await initDB();
    let capturedOtp = null;
    otpDeliveryService.sendEmailOtp = async ({ otp }) => {
        capturedOtp = otp;
        return { status: 'sent', messageId: 'test_msg' };
    };

    const app = createApp();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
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
        const rand = String(Date.now()).slice(-8);
        const studentA = { email: `pred_a_${rand}@example.com`, phone: `+9193${rand}`, pass: 'StudPass!88' };
        const studentB = { email: `pred_b_${rand}@example.com`, phone: `+9194${rand}`, pass: 'StudPass!88' };

        // Register & verify Student A
        await fetch(`${baseUrl}/api/auth/register/student`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                fullName: 'Predictor Student A',
                email: studentA.email,
                mobileNumber: studentA.phone,
                password: studentA.pass,
                confirmPassword: studentA.pass,
                dreamCollege: 'IIT Kanpur',
                department: 'CSE',
                course: 'B.Tech',
                yearOfStudy: '1st Year',
                termsAccepted: true
            })
        });
        const verA = await fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: studentA.email, otp: capturedOtp })
        });
        const cookiesA = extractCookies(verA.headers.getSetCookie());

        // Register & verify Student B
        await fetch(`${baseUrl}/api/auth/register/student`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                fullName: 'Predictor Student B',
                email: studentB.email,
                mobileNumber: studentB.phone,
                password: studentB.pass,
                confirmPassword: studentB.pass,
                dreamCollege: 'NIT Trichy',
                department: 'ECE',
                course: 'B.Tech',
                yearOfStudy: '1st Year',
                termsAccepted: true
            })
        });
        const verB = await fetch(`${baseUrl}/api/auth/verify-registration-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: studentB.email, otp: capturedOtp })
        });
        const cookiesB = extractCookies(verB.headers.getSetCookie());

        await test('1. Cookie-authenticated predictor request WITHOUT X-CSRF-Token is rejected (403)', async () => {
            const res = await fetch(`${baseUrl}/api/predictor/advanced`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Cookie: cookieHeader(cookiesA)
                },
                body: JSON.stringify({ exam: 'JEE Main', rank: 25000, category: 'OPEN', home_state: 'Uttar Pradesh' })
            });
            assert.strictEqual(res.status, 403);
            const data = await res.json();
            assert.ok(String(data.error).toLowerCase().includes('csrf'));
        });

        await test('2. Cookie-authenticated predictor request WITH X-CSRF-Token succeeds for JEE Main, NEET UG, CUET UG', async () => {
            for (const payload of [
                { exam: 'JEE Main', rank: 15000, category: 'OPEN', home_state: 'Uttar Pradesh' },
                { exam: 'NEET UG', rank: 8000, category: 'OPEN', home_state: 'Delhi' },
                { exam: 'CUET UG', score: 750, category: 'OPEN', home_state: 'Delhi' }
            ]) {
                const res = await fetch(`${baseUrl}/api/predictor/advanced`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Cookie: cookieHeader(cookiesA),
                        'X-CSRF-Token': decodeURIComponent(cookiesA.mc_csrf)
                    },
                    body: JSON.stringify(payload)
                });
                assert.strictEqual(res.status, 200);
                const data = await res.json();
                assert.strictEqual(data.success, true);
                assert.ok(data.results && Array.isArray(data.results.safe) && Array.isArray(data.results.target) && Array.isArray(data.results.reach));
                assert.ok(data.summary);
                assert.ok(data.disclaimer);
            }
        });

        await test('3. Invalid rank and percentile are rejected with 400 validation errors', async () => {
            const badRank = await fetch(`${baseUrl}/api/predictor/advanced`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Cookie: cookieHeader(cookiesA),
                    'X-CSRF-Token': decodeURIComponent(cookiesA.mc_csrf)
                },
                body: JSON.stringify({ exam: 'JEE Main', rank: -10, category: 'OPEN' })
            });
            assert.strictEqual(badRank.status, 400);

            const badPct = await fetch(`${baseUrl}/api/predictor/advanced`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Cookie: cookieHeader(cookiesA),
                    'X-CSRF-Token': decodeURIComponent(cookiesA.mc_csrf)
                },
                body: JSON.stringify({ exam: 'JEE Main', rank: 10000, percentile: 105 })
            });
            assert.strictEqual(badPct.status, 400);
        });

        await test('4. Shortlist save/delete respects CSRF and blocks cross-student IDOR (403)', async () => {
            const saveRes = await fetch(`${baseUrl}/api/colleges/saved`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Cookie: cookieHeader(cookiesA),
                    'X-CSRF-Token': decodeURIComponent(cookiesA.mc_csrf)
                },
                body: JSON.stringify({
                    student_email: studentA.email,
                    college_name: 'MNNIT Allahabad',
                    branch_name: 'CSE',
                    chance_level: 'Target'
                })
            });
            assert.strictEqual(saveRes.status, 200);
            const saveData = await saveRes.json();
            assert.ok(saveData.id);

            // Student B attempts to delete Student A's saved college -> 403 Forbidden
            const idorRes = await fetch(`${baseUrl}/api/colleges/saved/${saveData.id}`, {
                method: 'DELETE',
                headers: {
                    Cookie: cookieHeader(cookiesB),
                    'X-CSRF-Token': decodeURIComponent(cookiesB.mc_csrf)
                }
            });
            assert.strictEqual(idorRes.status, 403);
        });

        await test('5. Frontend pages wire predictor & shortlist mutations through MyCollegioAuth.authFetch', async () => {
            const predHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'predictor.html'), 'utf8');
            const counsHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'counselling.html'), 'utf8');
            const homeHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'home.html'), 'utf8');
            const platJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'platform.js'), 'utf8');

            assert.ok(predHtml.includes('MyCollegioAuth.authFetch'));
            assert.ok(counsHtml.includes('MyCollegioAuth.authFetch'));
            assert.ok(homeHtml.includes('MyCollegioAuth.authFetch'));
            assert.ok(platJs.includes('/api/auth/csrf') && platJs.includes('X-CSRF-Token'));
        });
    } finally {
        server.close();
        try { fs.unlinkSync(TEST_DB_PATH); } catch (_) {}
    }

    console.log(`\nCompleted: ${passed} predictor & CSRF test groups passed.`);
    process.exit(process.exitCode || 0);
}

runTests().catch((err) => {
    console.error(err);
    process.exit(1);
});
