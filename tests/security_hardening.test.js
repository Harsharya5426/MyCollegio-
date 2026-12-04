const assert = require('assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { createApp } = require('../server');
const config = require('../src/config/env');
const { rateLimit } = require('../src/middleware/security');

async function run() {
    let passed = 0;
    const pass = (name) => {
        passed += 1;
        console.log(`  PASS: ${name}`);
    };

    // 1. Verify no localStorage mc_token read/write remains in public/
    const publicDir = path.join(__dirname, '..', 'public');
    const files = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.js') || entry.name.endsWith('.html')) files.push(full);
        }
    };
    walk(publicDir);

    for (const file of files) {
        const text = fs.readFileSync(file, 'utf8');
        assert.strictEqual(
            /localStorage\.(getItem|setItem)\(\s*['"]mc_token['"]/.test(text),
            false,
            `Found forbidden localStorage mc_token access in ${path.relative(publicDir, file)}`
        );
    }
    pass('1. Zero localStorage.getItem/setItem("mc_token") across all public/*.html and public/*.js');

    // 2. Verify validateEnv() production enforcement
    const origNodeEnv = config.nodeEnv;
    const origSecret = config.appSecret;
    const origCors = config.corsOrigins;
    const origProvider = config.payment.provider;
    try {
        config.nodeEnv = 'production';
        config.appSecret = 'mycollegio-dev-secret-do-not-use-in-prod';
        assert.throws(() => config.validateEnv(), /APP_SECRET/);

        config.appSecret = 'a-very-strong-production-secret-at-least-32-chars';
        config.corsOrigins = [];
        assert.throws(() => config.validateEnv(), /ALLOWED_ORIGINS|CORS_ORIGINS/);

        config.corsOrigins = ['https://mycollegio.in'];
        config.payment.provider = 'mock';
        assert.throws(() => config.validateEnv(), /PAYMENT_PROVIDER=mock/);
    } finally {
        config.nodeEnv = origNodeEnv;
        config.appSecret = origSecret;
        config.corsOrigins = origCors;
        config.payment.provider = origProvider;
    }
    pass('2. validateEnv() strictly blocks weak secrets, empty CORS_ORIGINS, and mock payments in production');

    // 3. Spin up server and test security headers, auth enforcement, webhook HMAC, and rate limiter
    const app = await createApp();
    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
        // CSP & security headers
        const homeRes = await fetch(`${baseUrl}/api/health`);
        const csp = homeRes.headers.get('content-security-policy') || '';
        assert.ok(csp.includes("object-src 'none'"), 'CSP missing object-src none');
        assert.ok(csp.includes("base-uri 'self'"), 'CSP missing base-uri self');
        assert.ok(csp.includes("form-action 'self'"), 'CSP missing form-action self');
        assert.ok(csp.includes("frame-ancestors 'self'"), 'CSP missing frame-ancestors self');
        pass('3. Hardened CSP directives verified on HTTP responses');

        // Unauthenticated fallbacks must return 401
        const unauthChecks = [
            ['GET', '/api/colleges/saved?email=victim@test.com'],
            ['POST', '/api/colleges/saved', { student_email: 'victim@test.com', college_name: 'IIT', branch_name: 'CSE' }],
            ['DELETE', '/api/colleges/saved/1'],
            ['GET', '/api/ai/conversations'],
            ['POST', '/api/ai/conversations', { title: 'Test' }],
            ['POST', '/api/ai/chat', { prompt: 'Hello' }],
            ['GET', '/api/payments/history?email=victim@test.com'],
            ['POST', '/api/payments/create-order', { student_email: 'victim@test.com', item_type: 'premium_videos', amount: 100 }],
            ['POST', '/api/counselling-services/purchase/verify', { order_id: 'ORD-1' }]
        ];
        for (const [method, url, body] of unauthChecks) {
            const res = await fetch(`${baseUrl}${url}`, {
                method,
                headers: body ? { 'Content-Type': 'application/json' } : undefined,
                body: body ? JSON.stringify(body) : undefined
            });
            assert.strictEqual(res.status, 401, `${method} ${url} expected 401, got ${res.status}`);
        }
        pass('4. All previously exposed fallback endpoints reject unauthenticated requests with 401');

        // Payment webhook HMAC-SHA256 verification
        const badWebhook = await fetch(`${baseUrl}/api/payments/webhook`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'invalid' },
            body: JSON.stringify({ event: 'payment.captured' })
        });
        assert.strictEqual(badWebhook.status, 401);

        const payload = { event: 'payment.captured', payload: { id: 'pay_123' } };
        const validSig = crypto
            .createHmac('sha256', config.payment.webhookSecret)
            .update(JSON.stringify(payload))
            .digest('hex');
        const goodWebhook = await fetch(`${baseUrl}/api/payments/webhook`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': validSig },
            body: JSON.stringify(payload)
        });
        assert.strictEqual(goodWebhook.status, 200);
        pass('5. Payment webhook enforces HMAC-SHA256 signature verification');

        // Rate limiter unit verification
        const limiter = rateLimit({ windowMs: 10_000, max: 2, keyPrefix: 'test_sec' });
        const makeRes = () => {
            const headers = {};
            return {
                statusCode: 200,
                body: null,
                setHeader(k, v) { headers[k] = v; },
                status(code) { this.statusCode = code; return this; },
                json(b) { this.body = b; return this; },
                headers
            };
        };
        const reqMock = { ip: '10.9.9.9', socket: {} };
        let nextCalls = 0;
        await limiter(reqMock, makeRes(), () => { nextCalls += 1; });
        await limiter(reqMock, makeRes(), () => { nextCalls += 1; });
        const blockedRes = makeRes();
        await limiter(reqMock, blockedRes, () => { nextCalls += 1; });
        assert.strictEqual(nextCalls, 2);
        assert.strictEqual(blockedRes.statusCode, 429);
        assert.ok(blockedRes.headers['Retry-After']);
        pass('6. Rate limiter enforces threshold, sets headers, and returns 429 + Retry-After');
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }

    console.log(`\nCompleted: ${passed}/6 security hardening checks passed.`);
}

run().catch((err) => {
    console.error('SECURITY HARDENING TEST FAILED:', err);
    process.exit(1);
});
