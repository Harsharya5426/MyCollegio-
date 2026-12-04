const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const config = require('../config/env');
const { get, run } = require('../db/sqlite');
const { requireAuth, extractToken } = require('../middleware/auth');
const { logAudit } = require('../middleware/audit');
const { rateLimit } = require('../middleware/security');
const {
    loginWithGoogle,
    registerWithPassword,
    registerStudent,
    registerMentor,
    loginWithPassword,
    verifyAdminTwoFactor,
    verifyEmailToken,
    resendEmailVerification,
    verifySharedRegistrationOtp,
    resendSharedRegistrationOtp,
    requestPasswordReset,
    resetPasswordWithToken,
    logLoginActivity,
    issueSessionToken,
    revokeSession,
    sanitizeUser,
    calculateProfileCompletion,
    getDashboardIdentity,
    updateDreamCollege
} = require('../services/auth_service');

const authRateLimit = rateLimit({ windowMs: 60_000, max: 20, keyPrefix: 'auth' });
const strictAuthRateLimit = rateLimit({ windowMs: 60_000, max: 15, keyPrefix: 'auth_strict' });

function isRequestHttps(req) {
    return Boolean(req && (req.secure || req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https'));
}

function setSessionCookie(res, token, csrfToken = null, rememberMe = false, req = null) {
    const isHttps = isRequestHttps(req);
    const secureFlag = isHttps ? '; Secure' : '';
    const maxAge = rememberMe ? 30 * 24 * 60 * 60 : 7 * 24 * 60 * 60;
    const cookies = [
        `mc_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secureFlag}`
    ];
    if (csrfToken) {
        cookies.push(`mc_csrf=${encodeURIComponent(csrfToken)}; SameSite=Lax; Path=/; Max-Age=${maxAge}${secureFlag}`);
    }
    res.setHeader('Set-Cookie', cookies);
}

function setCsrfOnlyCookie(res, csrfToken, req = null) {
    const isHttps = isRequestHttps(req);
    const secureFlag = isHttps ? '; Secure' : '';
    res.setHeader('Set-Cookie', [
        `mc_csrf=${encodeURIComponent(csrfToken)}; SameSite=Lax; Path=/; Max-Age=86400${secureFlag}`
    ]);
}

// GET /api/auth/csrf (Issue or return active CSRF token for double-submit cookie protection)
router.get('/csrf', (req, res) => {
    const cookieHeader = String(req.headers.cookie || '');
    const match = cookieHeader.match(/(?:^|;\s*)mc_csrf=([^;]+)/);
    let csrfToken = match ? decodeURIComponent(match[1]) : '';
    if (!csrfToken || csrfToken.length < 16) {
        csrfToken = require('crypto').randomBytes(24).toString('hex');
    }
    setCsrfOnlyCookie(res, csrfToken, req);
    res.json({ success: true, csrfToken });
});

function clearSessionCookie(res, req = null) {
    const secureFlag = isRequestHttps(req) ? '; Secure' : '';
    res.setHeader('Set-Cookie', [
        `mc_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`,
        `mc_csrf=; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`
    ]);
}

// POST /api/auth/register (Legacy/generic student registration)
router.post('/register', authRateLimit, async (req, res) => {
    try {
        const result = await registerWithPassword(req.body || {}, {
            userAgent: req.headers['user-agent'],
            ipAddress: req.ip
        });
        setSessionCookie(res, result.token, result.csrfToken, false, req);
        await logAudit({
            actorId: result.user.id,
            actorEmail: result.user.email,
            actorRole: result.user.role,
            action: 'auth.registered',
            targetType: 'user',
            targetId: result.user.id,
            ipAddress: req.ip
        });
        res.status(201).json({ success: true, ...result });
    } catch (err) {
        res.status(err.status || 400).json({ success: false, error: err.message });
    }
});

// POST /api/auth/register/student (10 mandatory student fields + verification)
router.post('/register/student', strictAuthRateLimit, async (req, res) => {
    try {
        const result = await registerStudent(req.body || {}, {
            userAgent: req.headers['user-agent'],
            ipAddress: req.ip
        });
        await logAudit({
            actorEmail: req.body?.email || null,
            actorRole: 'student',
            action: 'auth.student_registration_pending',
            targetType: 'pending_registration',
            targetId: result.pendingRegistrationId,
            ipAddress: req.ip
        });
        res.status(201).json({ success: true, ...result });
    } catch (err) {
        res.status(err.status || 400).json({ success: false, error: err.message });
    }
});

// POST /api/auth/register/mentor (11 mandatory mentor fields + pending admin approval)
router.post('/register/mentor', strictAuthRateLimit, async (req, res) => {
    try {
        const result = await registerMentor(req.body || {}, {
            userAgent: req.headers['user-agent'],
            ipAddress: req.ip
        });
        await logAudit({
            actorEmail: req.body?.email || null,
            actorRole: 'senior',
            action: 'auth.mentor_registration_pending',
            targetType: 'pending_registration',
            targetId: result.pendingRegistrationId,
            ipAddress: req.ip
        });
        res.status(201).json({ success: true, ...result });
    } catch (err) {
        res.status(err.status || 400).json({ success: false, error: err.message });
    }
});

// Public administrator registration is explicitly disabled
router.post('/register/admin', (req, res) => {
    return res.status(403).json({
        success: false,
        error: 'Public administrator registration is disabled. Administrators must be provisioned by an authorized super-administrator.'
    });
});

// POST /api/auth/login (Email/Username + Password across Student, Mentor & Admin with 2FA)
router.post('/login', authRateLimit, async (req, res) => {
    try {
        const result = await loginWithPassword(req.body || {}, {
            userAgent: req.headers['user-agent'],
            ipAddress: req.ip
        });
        if (result.requires2FA) {
            return res.json({ success: true, ...result });
        }
        setSessionCookie(res, result.token, result.csrfToken, Boolean(req.body?.rememberMe), req);
        await logAudit({
            actorId: result.user.id,
            actorEmail: result.user.email || result.user.username,
            actorRole: result.user.role,
            action: 'auth.password_login',
            targetType: 'user',
            targetId: result.user.id,
            ipAddress: req.ip
        });
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(err.status || 401).json({
            success: false,
            error: err.message,
            code: err.code || undefined,
            pendingApproval: Boolean(err.pendingApproval)
        });
    }
});

// POST /api/auth/admin/login (Dedicated Administrator credential verification -> 2FA required)
router.post('/admin/login', strictAuthRateLimit, async (req, res) => {
    try {
        const result = await loginWithPassword({ ...(req.body || {}), role: 'admin' }, {
            userAgent: req.headers['user-agent'],
            ipAddress: req.ip
        });
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(err.status || 401).json({ success: false, error: err.message });
    }
});

// POST /api/auth/admin/verify-2fa (Complete Administrator 2FA challenge)
router.post('/admin/verify-2fa', strictAuthRateLimit, async (req, res) => {
    try {
        const result = await verifyAdminTwoFactor(req.body || {}, {
            userAgent: req.headers['user-agent'],
            ipAddress: req.ip
        });
        setSessionCookie(res, result.token, result.csrfToken, Boolean(req.body?.rememberMe), req);
        await logAudit({
            actorId: result.user.id,
            actorEmail: result.user.email || result.user.username,
            actorRole: result.user.role,
            action: 'auth.admin_2fa_verified',
            targetType: 'user',
            targetId: result.user.id,
            ipAddress: req.ip
        });
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(err.status || 401).json({ success: false, error: err.message });
    }
});

// POST /api/auth/logout (Stateful session revocation + cookie clear)
router.post('/logout', async (req, res) => {
    try {
        const token = extractToken(req);
        if (req.user) {
            await logLoginActivity({
                userId: req.user.id,
                identifier: req.user.email || req.user.username,
                role: req.user.role,
                eventType: 'logout',
                status: 'success',
                ipAddress: req.ip,
                userAgent: req.headers['user-agent']
            });
        }
        await revokeSession({ token, sid: req.sessionSid || null });
        clearSessionCookie(res, req);
        res.json({ success: true, message: 'Signed out cleanly.' });
    } catch (err) {
        clearSessionCookie(res, req);
        res.status(500).json({ success: false, error: err.message });
    }
});

// POST /api/auth/verify-email
router.post('/verify-email', authRateLimit, async (req, res) => {
    try {
        const raw = req.body?.token || req.body?.otp;
        const user = await verifyEmailToken(raw, req.body?.email || null);
        res.json({ success: true, user, message: 'Email verified successfully.' });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// POST /api/auth/resend-verification
router.post('/resend-verification', strictAuthRateLimit, async (req, res) => {
    try {
        const result = await resendEmailVerification(req.body?.email);
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// POST /api/auth/verify-registration-otp (Verifies email or mobile using the single shared 6-digit OTP)
router.post('/verify-registration-otp', authRateLimit, async (req, res) => {
    try {
        const result = await verifySharedRegistrationOtp(req.body || {}, {
            userAgent: req.headers['user-agent'],
            ipAddress: req.ip
        });
        if (result.activated && result.token) {
            setSessionCookie(res, result.token, result.csrfToken, false, req);
        }
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(err.status || 400).json({ success: false, error: err.message });
    }
});

// POST /api/auth/resend-registration-otp (Generates 1 new shared OTP, invalidates old, sends to both email & SMS)
router.post('/resend-registration-otp', strictAuthRateLimit, async (req, res) => {
    try {
        const result = await resendSharedRegistrationOtp(req.body || {});
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(err.status || 400).json({ success: false, error: err.message });
    }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', strictAuthRateLimit, async (req, res) => {
    try {
        const result = await requestPasswordReset(req.body?.email, {
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// POST /api/auth/reset-password
router.post('/reset-password', strictAuthRateLimit, async (req, res) => {
    try {
        const result = await resetPasswordWithToken(req.body || {}, {
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json(result);
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// POST /api/auth/google
router.post('/google', authRateLimit, async (req, res) => {
    try {
        const { email, googleId, role } = req.body;
        const result = await loginWithGoogle(
            { email, googleId, role },
            { userAgent: req.headers['user-agent'], ipAddress: req.ip }
        );
        setSessionCookie(res, result.token, result.csrfToken, false, req);
        await logAudit({
            actorId: result.user.id,
            actorEmail: result.user.email,
            actorRole: result.user.role,
            action: 'auth.google_login',
            targetType: 'user',
            targetId: result.user.id,
            ipAddress: req.ip
        });
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(err.status || 400).json({ success: false, error: err.message, pendingApproval: Boolean(err.pendingApproval) });
    }
});

// POST /api/auth/demo-login (Strictly blocked in production)
router.post('/demo-login', async (req, res) => {
    if (config.nodeEnv === 'production') {
        return res.status(403).json({ success: false, error: 'Demo login is disabled in production.' });
    }
    try {
        const { email } = req.body;
        const user = await get('SELECT * FROM users WHERE email = ? AND status = "active"', [String(email || '').trim().toLowerCase()]);
        if (!user) {
            return res.status(404).json({ success: false, error: 'Demo user not found.' });
        }
        const { token } = await issueSessionToken(user, { userAgent: req.headers['user-agent'], ipAddress: req.ip });
        setSessionCookie(res, token);
        await logAudit({
            actorId: user.id,
            actorEmail: user.email,
            actorRole: user.role,
            action: 'auth.demo_login',
            targetType: 'user',
            targetId: user.id,
            ipAddress: req.ip
        });
        res.json({ success: true, token, user: sanitizeUser(user) });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
    const rawUser = await get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    const { user, identity } = await getDashboardIdentity(rawUser);
    res.json({ success: true, user: sanitizeUser(user), identity });
});

// PUT /api/auth/dream-college
router.put('/dream-college', requireAuth, async (req, res) => {
    try {
        const dreamCollege = req.body?.dreamCollege || req.body?.dream_college || '';
        const { user, identity } = await updateDreamCollege(req.user.id, dreamCollege);
        await logAudit({
            actorId: req.user.id,
            actorEmail: user.email || user.phone,
            actorRole: user.role,
            action: 'profile.dream_college_updated',
            targetType: 'user',
            targetId: req.user.id,
            details: { dreamCollege: identity.dreamCollege },
            ipAddress: req.ip
        });
        res.json({ success: true, user: sanitizeUser(user), identity });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// POST /api/auth/role-upgrade (Self-service mentor onboarding or strict passcode-gated admin promotion)
router.post('/role-upgrade', requireAuth, async (req, res) => {
    try {
        const { role, passcode, profileData = {} } = req.body;
        const validRoles = ['student', 'senior', 'admin', 'counsellor'];
        if (!role || !validRoles.includes(role)) {
            return res.status(400).json({ success: false, error: 'Invalid target role requested.' });
        }

        if (role === 'admin' || role === 'counsellor') {
            const expectedPasscode = process.env.ADMIN_PASSCODE || (config.nodeEnv === 'production' ? '' : 'admin123');
            const provided = String(passcode || '').trim();
            if (!expectedPasscode || !provided) {
                return res.status(403).json({ success: false, error: 'Administrator verification passcode is required.' });
            }
            const expBuf = Buffer.from(expectedPasscode);
            const provBuf = Buffer.from(provided);
            if (expBuf.length !== provBuf.length || !crypto.timingSafeEqual(expBuf, provBuf)) {
                return res.status(403).json({ success: false, error: 'Incorrect Admin Security Passcode.' });
            }
        }

        // If senior requested, upsert into seniors table
        if (role === 'senior') {
            const collegeName = profileData.college_name || 'Top Autonomous Institute';
            const branchName = profileData.branch || 'Computer Science & Engineering';
            const yearOfStudy = profileData.year_of_study || '3rd Year';
            const expertise = profileData.expertise || 'Choice Filling & Hostel Reality';
            const languages = profileData.languages || 'English, Hindi';
            const existingSenior = await get(
                'SELECT id FROM seniors WHERE (phone IS NOT NULL AND phone = ?) OR (email IS NOT NULL AND email = ?)',
                [req.user.phone || '', req.user.email || '']
            );

            if (existingSenior) {
                await run(
                    `UPDATE seniors SET
                        college_name = COALESCE(?, college_name),
                        branch = COALESCE(?, branch),
                        year_of_study = COALESCE(?, year_of_study),
                        expertise = COALESCE(?, expertise),
                        languages = COALESCE(?, languages)
                     WHERE id = ?`,
                    [collegeName, branchName, yearOfStudy, expertise, languages, existingSenior.id]
                );
            } else {
                await run(
                    `INSERT INTO seniors (name, email, phone, college_name, branch, year_of_study, expertise, languages, is_verified)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                    [
                        req.user.name,
                        req.user.email || `senior_${req.user.id}@mycollegio.in`,
                        req.user.phone || null,
                        collegeName,
                        branchName,
                        yearOfStudy,
                        expertise,
                        languages
                    ]
                );
            }
        }

        // Update user role
        await run(`UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [role, req.user.id]);
        const updated = await get('SELECT * FROM users WHERE id = ?', [req.user.id]);
        const { token: newToken } = await issueSessionToken(updated, { userAgent: req.headers['user-agent'], ipAddress: req.ip });
        setSessionCookie(res, newToken, null, false, req);

        await logAudit({
            actorId: req.user.id,
            actorEmail: updated.email || updated.phone,
            actorRole: updated.role,
            action: 'auth.role_upgraded',
            targetType: 'user',
            targetId: req.user.id
        });

        res.json({ success: true, token: newToken, user: sanitizeUser(updated) });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// PUT /api/auth/profile (Progressive profile completion)
router.put('/profile', requireAuth, async (req, res) => {
    try {
        const { name, email, phone, home_state, exam, rank, category, target_college, consent_accepted } = req.body;
        await run(
            `UPDATE users SET
                name = COALESCE(?, name),
                email = COALESCE(?, email),
                phone = COALESCE(?, phone),
                home_state = COALESCE(?, home_state),
                exam = COALESCE(?, exam),
                rank = COALESCE(?, rank),
                category = COALESCE(?, category),
                target_college = COALESCE(?, target_college),
                consent_accepted = COALESCE(?, consent_accepted),
                updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [name, email, phone, home_state, exam, rank ? parseInt(rank, 10) : null, category, target_college, consent_accepted, req.user.id]
        );
        const updated = await get('SELECT * FROM users WHERE id = ?', [req.user.id]);
        const completion = calculateProfileCompletion(updated);
        await run('UPDATE users SET profile_completion = ? WHERE id = ?', [completion, req.user.id]);
        updated.profile_completion = completion;

        await logAudit({
            actorId: req.user.id,
            actorEmail: updated.email || updated.phone,
            actorRole: updated.role,
            action: 'profile.updated',
            targetType: 'user',
            targetId: req.user.id
        });

        res.json({ success: true, user: sanitizeUser(updated) });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// DELETE /api/auth/account (PRD §7, §17 personal data deletion control)
router.delete('/account', requireAuth, async (req, res) => {
    try {
        await run(`UPDATE users SET status = 'deleted', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [req.user.id]);
        await logAudit({
            actorId: req.user.id,
            actorEmail: req.user.email || req.user.phone,
            actorRole: req.user.role,
            action: 'account.deleted',
            targetType: 'user',
            targetId: req.user.id
        });
        res.json({ success: true, message: 'Your account has been deactivated and scheduled for deletion.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
