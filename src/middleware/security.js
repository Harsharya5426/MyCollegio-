// Security headers, basic rate limiting, and input helpers (PRD §17)

const rateLimitStore = new Map();

function securityHeaders(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https:; frame-src 'self' https://www.youtube.com https://youtube.com; connect-src 'self' https:;"
    );
    next();
}

function rateLimit({ windowMs = 60_000, max = 120, keyPrefix = 'global' } = {}) {
    return (req, res, next) => {
        const ip = req.ip || req.socket?.remoteAddress || 'unknown';
        const key = `${keyPrefix}:${ip}`;
        const now = Date.now();
        const entry = rateLimitStore.get(key);

        if (!entry || now > entry.resetAt) {
            rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
            return next();
        }

        entry.count += 1;
        if (entry.count > max) {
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
