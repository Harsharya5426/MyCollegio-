// Security headers, basic rate limiting, and input helpers (PRD §17)

const rateLimitStore = new Map();
const MAX_LOCAL_RATE_LIMIT_ENTRIES = 10_000;

function pruneRateLimitStore(now) {
    if (rateLimitStore.size < MAX_LOCAL_RATE_LIMIT_ENTRIES) return;
    for (const [k, v] of rateLimitStore.entries()) {
        if (!v || now > v.resetAt) {
            rateLimitStore.delete(k);
        }
    }
    if (rateLimitStore.size >= MAX_LOCAL_RATE_LIMIT_ENTRIES) {
        rateLimitStore.clear();
    }
}

async function incrementDistributedCounter(key, windowMs) {
    const restUrl = process.env.UPSTASH_REDIS_REST_URL;
    const restToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!restUrl || !restToken) return null;

    const cleanUrl = String(restUrl).replace(/\/+$/, '');
    const res = await fetch(`${cleanUrl}/pipeline`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${restToken}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify([
            ['INCR', key],
            ['PEXPIRE', key, String(windowMs), 'NX']
        ])
    });
    if (!res.ok) return null;
    const data = await res.json();
    const count = Number(data?.[0]?.result);
    return Number.isFinite(count) ? count : null;
}

function securityHeaders(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https:; frame-src 'self' https://www.youtube.com https://youtube.com; connect-src 'self' https:;"
    );
    next();
}

function rateLimit({ windowMs = 60_000, max = 120, keyPrefix = 'global' } = {}) {
    return async (req, res, next) => {
        const ip = req.ip || req.socket?.remoteAddress || 'unknown';
        const key = `rl:${keyPrefix}:${ip}`;
        const now = Date.now();

        try {
            const distCount = await incrementDistributedCounter(key, windowMs);
            if (distCount !== null) {
                res.setHeader('X-RateLimit-Limit', String(max));
                res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - distCount)));
                if (distCount > max) {
                    res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
                    return res.status(429).json({
                        success: false,
                        error: 'Too many requests. Please wait a moment and try again.'
                    });
                }
                return next();
            }
        } catch (_) {
            // Fall back cleanly to local in-memory limiter if Redis REST is unreachable
        }

        pruneRateLimitStore(now);
        const entry = rateLimitStore.get(key);

        if (!entry || now > entry.resetAt) {
            rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
            res.setHeader('X-RateLimit-Limit', String(max));
            res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - 1)));
            return next();
        }

        entry.count += 1;
        res.setHeader('X-RateLimit-Limit', String(max));
        res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));
        if (entry.count > max) {
            res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
            return res.status(429).json({
                success: false,
                error: 'Too many requests. Please wait a moment and try again.'
            });
        }
        next();
    };
}

function sanitizeText(val, maxLen = 2000) {
    if (typeof val !== 'string') return '';
    return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

module.exports = { securityHeaders, rateLimit, sanitizeText };
