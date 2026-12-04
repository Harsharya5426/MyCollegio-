const assert = require('assert');
const { createApp } = require('../server');
const config = require('../src/config/env');

async function run() {
    let passed = 0;
    const pass = (name) => {
        passed += 1;
        console.log(`  PASS: ${name}`);
    };

    const app = await createApp();
    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
        // 1. Authorized localhost origin GET + Vary: Origin
        const okRes = await fetch(`${baseUrl}/api/health`, {
            headers: { Origin: 'http://localhost:3000' }
        });
        assert.strictEqual(okRes.status, 200);
        assert.strictEqual(okRes.headers.get('access-control-allow-origin'), 'http://localhost:3000');
        assert.strictEqual(okRes.headers.get('access-control-allow-credentials'), 'true');
        assert.ok((okRes.headers.get('vary') || '').toLowerCase().includes('origin'));
        pass('1. Authorized origin receives exact Access-Control-Allow-Origin, credentials=true, and Vary: Origin');

        // 2. OPTIONS preflight with X-CSRF-Token & Authorization
        const preflightRes = await fetch(`${baseUrl}/api/predictor/advanced`, {
            method: 'OPTIONS',
            headers: {
                Origin: 'http://localhost:3000',
                'Access-Control-Request-Method': 'POST',
                'Access-Control-Request-Headers': 'Content-Type, X-CSRF-Token, Authorization'
            }
        });
        assert.strictEqual(preflightRes.status, 204);
        assert.strictEqual(preflightRes.headers.get('access-control-allow-origin'), 'http://localhost:3000');
        assert.strictEqual(preflightRes.headers.get('access-control-allow-credentials'), 'true');
        const allowHeaders = (preflightRes.headers.get('access-control-allow-headers') || '').toLowerCase();
        assert.ok(allowHeaders.includes('x-csrf-token'), 'Missing X-CSRF-Token in Allow-Headers');
        assert.ok(allowHeaders.includes('authorization'), 'Missing Authorization in Allow-Headers');
        pass('2. OPTIONS preflight returns 204 with X-CSRF-Token and Authorization allowed');

        // 3. Unauthorized origin rejected with 403 JSON (no ACAO header)
        const badRes = await fetch(`${baseUrl}/api/health`, {
            headers: { Origin: 'https://evil-attacker.example' }
        });
        assert.strictEqual(badRes.status, 403);
        assert.strictEqual(badRes.headers.get('access-control-allow-origin'), null);
        const badBody = await badRes.json();
        assert.strictEqual(badBody.success, false);
        assert.ok(/cors/i.test(badBody.error));
        pass('3. Unauthorized origin is rejected with 403 JSON and no Allow-Origin reflection');

        // 4. Error responses (401 / 403) for valid origin preserve CORS headers
        const unauthRes = await fetch(`${baseUrl}/api/colleges/saved`, {
            headers: { Origin: 'http://localhost:3000' }
        });
        assert.strictEqual(unauthRes.status, 401);
        assert.strictEqual(unauthRes.headers.get('access-control-allow-origin'), 'http://localhost:3000');
        assert.strictEqual(unauthRes.headers.get('access-control-allow-credentials'), 'true');
        pass('4. 4xx error responses for valid origin preserve CORS headers');
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }

    // 5. Production mode: localhost:5173 blocked unless explicitly in CORS_ORIGINS; configured origin allowed
    const origNodeEnv = config.nodeEnv;
    const origCors = config.corsOrigins;
    config.nodeEnv = 'production';
    config.corsOrigins = ['https://mycollegio.in'];
    const prodApp = await createApp();
    const prodServer = await new Promise((resolve) => {
        const s = prodApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const prodUrl = `http://127.0.0.1:${prodServer.address().port}`;
    try {
        const prodAllowed = await fetch(`${prodUrl}/api/health`, {
            headers: { Origin: 'https://mycollegio.in' }
        });
        assert.strictEqual(prodAllowed.status, 200);
        assert.strictEqual(prodAllowed.headers.get('access-control-allow-origin'), 'https://mycollegio.in');

        const prodBlockedLocal = await fetch(`${prodUrl}/api/health`, {
            headers: { Origin: 'http://localhost:5173' }
        });
        assert.strictEqual(prodBlockedLocal.status, 403);
        assert.strictEqual(prodBlockedLocal.headers.get('access-control-allow-origin'), null);
        pass('5. Production mode enforces strict allowlist and blocks arbitrary localhost origins');
    } finally {
        config.nodeEnv = origNodeEnv;
        config.corsOrigins = origCors;
        await new Promise((resolve) => prodServer.close(resolve));
    }

    console.log(`\nCompleted: ${passed}/5 CORS & Proxy E2E tests passed.`);
}

run().catch((err) => {
    console.error('CORS PROXY E2E TEST FAILED:', err);
    process.exit(1);
});
