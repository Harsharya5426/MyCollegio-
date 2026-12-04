const crypto = require('crypto');
const config = require('../config/env');
const { get, run } = require('../db/sqlite');

const ROLES = ['student', 'senior', 'counsellor', 'counselling_admin', 'hackathon_admin', 'mentorship_admin', 'super_admin', 'admin'];

function extractCookie(req, name) {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) return null;
    const parts = cookieHeader.split(';');
    for (const p of parts) {
        const idx = p.indexOf('=');
        if (idx === -1) continue;
        if (p.slice(0, idx).trim() === name) {
            return decodeURIComponent(p.slice(idx + 1).trim());
        }
    }
    return null;
}

function extractTokenWithSource(req) {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        return { token: authHeader.slice(7).trim(), source: 'bearer' };
    }
    const cookieToken = extractCookie(req, 'mc_session');
    if (cookieToken) {
        return { token: cookieToken, source: 'cookie' };
    }
    if (req.query && req.query.token) {
        return { token: String(req.query.token), source: 'query' };
    }
    return { token: null, source: null };
}

function extractToken(req) {
    return extractTokenWithSource(req).token;
}

function signToken(payload) {
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', config.appSecret).update(data).digest('base64url');
    return `${data}.${sig}`;
}

function verifyToken(token) {
    if (!token || typeof token !== 'string' || !token.includes('.')) return null;
    const [data, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', config.appSecret).update(data).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    try {
        const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
        if (parsed.exp && Date.now() > parsed.exp) return null;
        return parsed;
    } catch {
        return null;
    }
}

function parseUtcTimestampMs(val) {
    if (!val) return NaN;
    if (val instanceof Date) return val.getTime();
    const s = String(val).trim();
    if (!s) return NaN;
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) {
        return new Date(s.replace(' ', 'T') + 'Z').getTime();
    }
    return new Date(s).getTime();
}

/**
 * Attaches req.user if a valid Bearer token or HttpOnly session cookie is present.
 * Checks stateful session revocation, expiration, and idle inactivity timeout.
 */
async function optionalAuth(req, res, next) {
    const { token, source } = extractTokenWithSource(req);
    if (!token) {
        req.user = null;
        return next();
    }
    const payload = verifyToken(token);
    if (!payload || !payload.userId) {
        req.user = null;
        return next();
    }
    try {
        if (payload.sid) {
            const session = await get(
                'SELECT id, revoked, expires_at, last_activity_at, remember_me, csrf_token_hash FROM user_sessions WHERE token_jti = ? AND user_id = ?',
                [payload.sid, payload.userId]
            );
            const expiresMs = parseUtcTimestampMs(session?.expires_at);
            if (!session || Number(session.revoked) === 1 || (!Number.isNaN(expiresMs) && expiresMs < Date.now())) {
                req.user = null;
                return next();
            }
            const isAdminRole = ['admin', 'super_admin'].includes(payload.role);
            const idleLimitMins = isAdminRole
                ? (parseInt(process.env.ADMIN_IDLE_MINUTES, 10) || 30)
                : (session.remember_me ? 43200 : (parseInt(process.env.SESSION_IDLE_MINUTES, 10) || 120));
            if (session.last_activity_at) {
                const lastActMs = parseUtcTimestampMs(session.last_activity_at);
                if (!Number.isNaN(lastActMs) && (Date.now() - lastActMs) > idleLimitMins * 60 * 1000) {
                    await run('UPDATE user_sessions SET revoked = (1 = 1) WHERE id = ?', [session.id]).catch(() => {});
                    req.user = null;
                    return next();
                }
            }
            req.sessionCsrfHash = session.csrf_token_hash || null;
            run('UPDATE user_sessions SET last_activity_at = CURRENT_TIMESTAMP WHERE id = ?', [session.id]).catch(() => {});
        }
        const user = await get(
            'SELECT id, name, username, email, phone, role, status, approval_status, email_verified, profile_completion FROM users WHERE id = ?',
            [payload.userId]
        );
        if (user && user.status === 'active') {
            req.user = user;
            req.sessionSid = payload.sid || null;
            req.authSource = source;
        } else {
            req.user = null;
        }
    } catch (err) {
        console.error('[AuthMiddleware Error]', err.message);
        req.user = null;
    }
    next();
}

/**
 * CSRF protection for cookie-authenticated mutating requests.
 */
function csrfProtect(req, res, next) {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        return next();
    }
    // Only enforce CSRF when session auth arrived purely via browser cookie
    if (!req.user || req.authSource !== 'cookie') {
        return next();
    }
    const headerToken = String(req.headers['x-csrf-token'] || '');
    const cookieCsrf = extractCookie(req, 'mc_csrf') || '';
    if (!headerToken || !cookieCsrf || headerToken !== cookieCsrf) {
        return res.status(403).json({ success: false, error: 'Invalid or missing CSRF token.' });
    }
    if (req.sessionCsrfHash) {
        const expectedHash = crypto.createHash('sha256').update(headerToken).digest('hex');
        if (expectedHash !== req.sessionCsrfHash) {
            return res.status(403).json({ success: false, error: 'CSRF token mismatch.' });
        }
    }
    next();
}

/**
 * Requires an approved mentor (senior) account.
 */
function requireApprovedMentor(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ success: false, error: 'Authentication required.' });
    }
    if (!['senior', 'admin', 'super_admin'].includes(req.user.role)) {
        return res.status(403).json({ success: false, error: 'Mentor access required.' });
    }
    if (req.user.role === 'senior' && req.user.approval_status && req.user.approval_status !== 'approved') {
        return res.status(403).json({ success: false, error: 'Your mentor account is awaiting administrator approval.', code: 'MENTOR_PENDING_APPROVAL' });
    }
    next();
}

/**
 * Requires an authenticated user.
 */
function requireAuth(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ success: false, error: 'Authentication required. Please sign in.' });
    }
    next();
}

/**
 * Requires one of the specified roles (PRD §4 RBAC).
 */
function requireRole(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, error: 'Authentication required.' });
        }
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`
            });
        }
        next();
    };
}

function getDashboardPathForRole(role) {
    if (['admin', 'super_admin', 'counselling_admin', 'hackathon_admin', 'mentorship_admin'].includes(role)) {
        return '/admin-dashboard';
    }
    if (role === 'senior') {
        return '/mentor-dashboard';
    }
    return '/student-dashboard';
}

/**
 * Backend HTML route guard: redirects unauthenticated requests to /index.html
 * and denies authenticated users whose role is not permitted on the route.
 */
function protectDashboardPage(allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.redirect(302, `/index.html?authRequired=1&redirect=${encodeURIComponent(req.originalUrl || '/')}`);
        }
        if (Number(req.user.email_verified) !== 1 && !['admin', 'super_admin'].includes(req.user.role)) {
            return res.redirect(302, '/index.html?verifyRequired=1');
        }
        if (!allowedRoles.includes(req.user.role)) {
            const safeHome = getDashboardPathForRole(req.user.role);
            return res.status(403).type('html').send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Access Denied | MyCollegio</title></head>
<body style="font-family:Inter,system-ui,sans-serif;background:#F9F8F3;color:#082447;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
  <div style="max-width:460px;background:#FFFFFF;border:1.5px solid #FCA5A5;border-radius:18px;padding:32px;text-align:center;box-shadow:0 12px 32px rgba(8,36,71,0.08);">
    <div style="font-size:2.4rem;margin-bottom:10px;">🚫</div>
    <h1 style="margin:0 0 8px;font-size:1.45rem;color:#991B1B;">Access Denied (403)</h1>
    <p style="margin:0 0 20px;color:#475569;font-size:0.95rem;line-height:1.5;">You do not have permission to access this role-restricted dashboard with your current account.</p>
    <a href="${safeHome}" style="display:inline-block;background:#082447;color:#FFFFFF;text-decoration:none;font-weight:700;padding:10px 20px;border-radius:10px;">Go to Your Dashboard →</a>
  </div>
</body>
</html>`);
        }
        if (req.user.role === 'senior' && req.user.approval_status && req.user.approval_status !== 'approved') {
            return res.redirect(302, '/mentor-pending.html');
        }
        next();
    };
}

module.exports = {
    ROLES,
    signToken,
    verifyToken,
    extractToken,
    extractCookie,
    optionalAuth,
    csrfProtect,
    requireApprovedMentor,
    requireAuth,
    requireRole,
    getDashboardPathForRole,
    protectDashboardPage
};
