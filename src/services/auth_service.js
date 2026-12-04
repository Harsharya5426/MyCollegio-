const crypto = require('crypto');
const config = require('../config/env');
const { get, all, run } = require('../db/sqlite');
const { signToken, verifyToken } = require('../middleware/auth');
const otpDeliveryService = require('./otp_delivery_service');

function sanitizeUser(user) {
    if (!user) return null;
    const copy = { ...user };
    delete copy.password_hash;
    delete copy.verification_token_hash;
    delete copy.verification_expires_at;
    delete copy.reset_token_hash;
    delete copy.reset_expires_at;
    return copy;
}

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
    if (!stored || !stored.includes(':')) return false;
    const [salt, keyHex] = stored.split(':');
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(String(password), salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
}

function hashOneTimeToken(raw) {
    return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

function validatePasswordStrength(password) {
    const pwd = String(password || '');
    if (pwd.length < 8) {
        throw new Error('Password must be at least 8 characters long.');
    }
    if (!/[A-Z]/.test(pwd) || !/[a-z]/.test(pwd) || !/\d/.test(pwd)) {
        throw new Error('Password must include at least one uppercase letter, one lowercase letter, and one number.');
    }
    return pwd;
}

function validateMobileNumber(mobile) {
    const normalized = String(mobile || '').replace(/\s+/g, '');
    if (!/^(\+91)?[6-9]\d{9}$/.test(normalized)) {
        throw new Error('Please enter a valid 10-digit Indian mobile number.');
    }
    return normalized;
}

async function logLoginActivity({ userId = null, identifier = null, role = null, eventType, status = 'success', reason = null, ipAddress = null, userAgent = null }) {
    try {
        await run(
            `INSERT INTO login_activity_logs (user_id, identifier, role, event_type, status, reason, ip_address, user_agent)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [userId, identifier, role, eventType, status, reason, ipAddress, userAgent]
        );
    } catch (_) {}
}

async function issueSessionToken(user, meta = {}) {
    const sid = 'sess_' + crypto.randomBytes(12).toString('hex');
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const csrfTokenHash = crypto.createHash('sha256').update(csrfToken).digest('hex');
    const rememberMe = Boolean(meta.rememberMe);
    const isAdmin = ['admin', 'super_admin'].includes(user.role);
    const ttlMs = isAdmin ? (4 * 60 * 60 * 1000) : (rememberMe ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000);
    const expiresAt = new Date(Date.now() + ttlMs);
    const token = signToken({ userId: user.id, role: user.role, sid, exp: expiresAt.getTime() });
    await run(
        `INSERT INTO user_sessions (token_jti, user_id, last_activity_at, remember_me, csrf_token_hash, user_agent, ip_address, expires_at)
         VALUES (?, ?, CURRENT_TIMESTAMP, ?, ?, ?, ?, ?)`,
        [sid, user.id, rememberMe ? 1 : 0, csrfTokenHash, meta.userAgent || null, meta.ipAddress || null, expiresAt.toISOString()]
    );
    await run('UPDATE users SET last_login_at = CURRENT_TIMESTAMP, failed_login_attempts = 0, locked_until = NULL WHERE id = ?', [user.id]);
    return { token, csrfToken, sid, expiresAt, rememberMe };
}

async function revokeSession({ token = null, sid = null, userId = null }) {
    if (sid) {
        await run('UPDATE user_sessions SET revoked = (1 = 1) WHERE token_jti = ?', [sid]);
        return true;
    }
    if (token) {
        const parsed = verifyToken(token);
        if (parsed?.sid) {
            await run('UPDATE user_sessions SET revoked = (1 = 1) WHERE token_jti = ?', [parsed.sid]);
            return true;
        }
        return true;
    }
    if (userId) {
        await run('UPDATE user_sessions SET revoked = (1 = 1) WHERE user_id = ?', [userId]);
        return true;
    }
    return false;
}

function hashOtp(otp) {
    return crypto.createHmac('sha256', config.appSecret).update(String(otp)).digest('hex');
}

function generateReferralCode(name) {
    const prefix = (name || 'MC').replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 4) || 'MYCO';
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `${prefix}-${suffix}`;
}

function calculateProfileCompletion(user) {
    if (!user) return 0;
    const fields = ['name', 'email', 'phone', 'home_state', 'exam', 'rank', 'category', 'target_college'];
    const filled = fields.filter((f) => user[f] !== null && user[f] !== undefined && String(user[f]).trim() !== '').length;
    return Math.round((filled / fields.length) * 100);
}

async function loginWithGoogle({ email, googleId, role }, meta = {}) {
    if (!email) {
        const err = new Error('Google account email is required.');
        err.status = 400;
        throw err;
    }
    const cleanEmail = email.trim().toLowerCase();
    // Enforce registration first: never auto-create accounts during login
    const user = await get(
        "SELECT * FROM users WHERE status != 'deleted' AND (LOWER(email) = ? OR (google_id IS NOT NULL AND google_id = ?))",
        [cleanEmail, googleId || '']
    );
    if (!user) {
        const err = new Error('Account not found! Please register first to access your dashboard.');
        err.status = 404;
        throw err;
    }
    if (user.status !== 'active') {
        const err = new Error(user.status === 'suspended' ? 'Your account has been suspended.' : 'Your account has been deactivated.');
        err.status = 403;
        throw err;
    }
    if (user.password_hash && Number(user.email_verified) !== 1 && !['admin', 'super_admin'].includes(user.role)) {
        const err = new Error('Registration is incomplete. Please verify your email address before logging in.');
        err.status = 403;
        err.code = 'EMAIL_NOT_VERIFIED';
        throw err;
    }
    if (role) {
        const requested = role === 'mentor' ? 'senior' : role;
        const allowed = requested === 'admin' ? ['admin', 'super_admin'].includes(user.role) : user.role === requested;
        if (!allowed) {
            const err = new Error(`Access denied. This account cannot sign in through the ${role} portal.`);
            err.status = 403;
            throw err;
        }
    }
    if (user.role === 'senior' && user.approval_status && user.approval_status !== 'approved') {
        const err = new Error('Your mentor account is awaiting administrator approval.');
        err.status = 403;
        err.pendingApproval = true;
        throw err;
    }

    const { user: hydratedUser, identity } = await getDashboardIdentity(user);
    const { token, csrfToken } = await issueSessionToken(hydratedUser, meta);
    return { token, csrfToken, user: sanitizeUser(hydratedUser), identity, isNewUser: false };
}

async function registerWithPassword({ name, email, phone, password, home_state, exam, rank, category, target_college }, meta = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('Please provide a valid email address.');
    }
    const displayName = String(name || '').trim();
    if (displayName.length < 2) {
        throw new Error('Full name must be at least 2 characters.');
    }
    validatePasswordStrength(password);

    const existing = await get('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing) {
        throw new Error('An account with this email already exists.');
    }

    const passwordHash = hashPassword(password);
    const verifyRawToken = crypto.randomBytes(24).toString('hex');
    const verifyTokenHash = hashOneTimeToken(verifyRawToken);
    const verifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const refCode = generateReferralCode(displayName);

    const res = await run(
        `INSERT INTO users
         (name, email, phone, password_hash, role, status, email_verified, verification_token_hash, verification_expires_at,
          home_state, exam, rank, category, target_college, referral_code, profile_completion)
         VALUES (?, ?, ?, ?, 'student', 'active', 0, ?, ?, ?, ?, ?, ?, ?, ?, 45)`,
        [
            displayName,
            cleanEmail,
            phone ? String(phone).trim() : null,
            passwordHash,
            verifyTokenHash,
            verifyExpires,
            home_state || null,
            exam || null,
            rank ? parseInt(rank, 10) : null,
            category || 'OPEN',
            target_college || null,
            refCode
        ]
    );

    const user = await get('SELECT * FROM users WHERE id = ?', [res.lastID]);
    const completion = calculateProfileCompletion(user);
    await run('UPDATE users SET profile_completion = ? WHERE id = ?', [completion, user.id]);
    user.profile_completion = completion;

    const { token } = await issueSessionToken(user, meta);
    return {
        token,
        user: sanitizeUser(user),
        ...(config.nodeEnv !== 'production' ? { verificationToken: verifyRawToken } : {})
    };
}

/**
 * Generates a collision-free permanent Student Enrollment ID or Mentor ID.
 */
async function generateUniquePermanentCode({ prefix, userColumn, profileTable, profileColumn }) {
    const year = new Date().getFullYear();
    for (let attempt = 0; attempt < 20; attempt++) {
        const suffix = attempt < 15
            ? String(1000 + crypto.randomInt(0, 9000))
            : crypto.randomBytes(3).toString('hex').toUpperCase();
        const candidate = `${prefix}-${year}-${suffix}`;
        const existing = await get(
            `SELECT id FROM users WHERE UPPER(${userColumn}) = ?
             UNION
             SELECT id FROM ${profileTable} WHERE UPPER(${profileColumn}) = ?`,
            [candidate, candidate]
        );
        if (!existing) return candidate;
    }
    return `${prefix}-${year}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

async function generateUniqueEnrollmentId() {
    return generateUniquePermanentCode({
        prefix: 'MC-STU',
        userColumn: 'student_id',
        profileTable: 'student_profiles',
        profileColumn: 'student_id'
    });
}

async function generateUniqueMentorId() {
    return generateUniquePermanentCode({
        prefix: 'MC-MNT',
        userColumn: 'mentor_id',
        profileTable: 'mentor_profiles',
        profileColumn: 'employee_mentor_id'
    });
}

const CURRENT_TERMS_VERSION = '2026.1';
const CURRENT_PRIVACY_VERSION = '2026.1';

async function registerStudent(payload, meta = {}) {
    const {
        fullName, studentId, email, mobileNumber,
        dreamCollege, collegeName, department, course, yearOfStudy,
        password, confirmPassword, termsAccepted, termsVersion, privacyVersion
    } = payload || {};

    if (termsAccepted !== true) {
        const err = new Error('You must accept the Terms & Conditions and Privacy Policy to register.');
        err.status = 400;
        throw err;
    }

    const cleanName = String(fullName || '').trim();
    const providedStudentId = String(studentId || '').trim().toUpperCase();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanDreamCollege = String(dreamCollege || collegeName || '').trim();
    const cleanDept = String(department || '').trim();
    const cleanCourse = String(course || '').trim();
    const cleanYear = String(yearOfStudy || '').trim();
    const cleanTermsVer = String(termsVersion || CURRENT_TERMS_VERSION).trim();
    const cleanPrivacyVer = String(privacyVersion || CURRENT_PRIVACY_VERSION).trim();

    if (!cleanName || cleanName.length < 2) throw new Error('Full Name is required.');
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Please enter a valid Email Address.');
    const cleanMobile = validateMobileNumber(mobileNumber);
    if (!cleanDreamCollege || cleanDreamCollege.length < 2) {
        throw new Error('Please enter your Dream College/University.');
    }
    validatePasswordStrength(password);
    if (password !== confirmPassword) throw new Error('Password confirmation does not match.');

    const dupEmail = await get('SELECT id FROM users WHERE LOWER(email) = ?', [cleanEmail])
        || await get('SELECT id FROM pending_registrations WHERE LOWER(email) = ? AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP', [cleanEmail]);
    if (dupEmail) {
        const err = new Error('An account with this email is already registered or pending verification.');
        err.status = 409;
        throw err;
    }
    const dupPhone = await get('SELECT id FROM users WHERE phone = ?', [cleanMobile])
        || await get('SELECT id FROM pending_registrations WHERE mobile_number = ? AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP', [cleanMobile]);
    if (dupPhone) {
        const err = new Error('An account with this mobile number is already registered.');
        err.status = 409;
        throw err;
    }

    if (providedStudentId) {
        const dupStudentId = await get(
            `SELECT id FROM users WHERE UPPER(student_id) = ?
             UNION SELECT id FROM student_profiles WHERE UPPER(student_id) = ?
             UNION SELECT id FROM pending_registrations WHERE UPPER(requested_code) = ? AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP`,
            [providedStudentId, providedStudentId, providedStudentId]
        );
        if (dupStudentId) {
            const err = new Error('This Student ID / Enrollment Number is already registered.');
            err.status = 409;
            throw err;
        }
    }

    const passwordHash = hashPassword(password);
    const verifyRawToken = crypto.randomBytes(24).toString('hex');
    const verifyTokenHash = hashOneTimeToken(verifyRawToken);
    const sharedOtp = String(crypto.randomInt(100000, 1000000));
    const otpHash = hashOtp(sharedOtp);
    const otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const pendingExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const termsAcceptedAt = new Date().toISOString();

    await run(`UPDATE pending_registrations SET consumed_at = CURRENT_TIMESTAMP WHERE LOWER(email) = ? AND consumed_at IS NULL`, [cleanEmail]);

    const ins = await run(
        `INSERT INTO pending_registrations
         (role, full_name, email, mobile_number, password_hash, dream_college, requested_code, payload_json,
          terms_accepted, terms_version, privacy_version, terms_accepted_at,
          verification_token_hash, otp_hash, otp_expires_at, attempts, max_attempts, last_sent_at, expires_at)
         VALUES ('student', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 0, 5, CURRENT_TIMESTAMP, ?)`,
        [
            cleanName, cleanEmail, cleanMobile, passwordHash, cleanDreamCollege, providedStudentId || null,
            JSON.stringify({ department: cleanDept, course: cleanCourse, yearOfStudy: cleanYear }),
            cleanTermsVer, cleanPrivacyVer, termsAcceptedAt,
            verifyTokenHash, otpHash, otpExpiresAt, pendingExpiresAt
        ]
    );

    const emailDelivery = await otpDeliveryService.sendEmailOtp({
        to: cleanEmail,
        fullName: cleanName,
        otp: sharedOtp,
        expiresMinutes: 5,
        purpose: 'Email Verification'
    });

    await run(
        `UPDATE pending_registrations SET email_delivery_status = ?, brevo_message_id = ? WHERE id = ?`,
        [emailDelivery.status || 'failed', emailDelivery.messageId || null, ins.lastID]
    );

    const otpChallenge = {
        challengeId: ins.lastID,
        expiresAt: otpExpiresAt,
        expiresInSeconds: 300,
        maskedEmail: maskEmail(cleanEmail),
        delivery: { email: emailDelivery },
        ...(config.nodeEnv !== 'production' ? { devSharedOtp: sharedOtp } : {})
    };

    return {
        message: 'Registration pending email verification. Enter the 6-digit code sent to your email address.',
        verificationRequired: true,
        pendingRegistrationId: ins.lastID,
        maskedEmail: maskEmail(cleanEmail),
        otpChallenge,
        ...(config.nodeEnv !== 'production' ? { verificationToken: verifyRawToken, devEmailOtp: sharedOtp } : {})
    };
}

async function registerMentor(payload, meta = {}) {
    const {
        fullName, email, mobileNumber, mentorId,
        organizationName, department, areaOfExpertise,
        yearsOfExperience, qualification, password, confirmPassword, termsAccepted, termsVersion, privacyVersion
    } = payload || {};

    if (termsAccepted !== true) {
        const err = new Error('You must accept the Terms & Conditions and Privacy Policy to register.');
        err.status = 400;
        throw err;
    }

    const cleanName = String(fullName || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const providedMentorId = String(mentorId || '').trim().toUpperCase();
    const cleanOrg = String(organizationName || '').trim();
    const cleanDept = String(department || '').trim();
    const cleanExpertise = String(areaOfExpertise || '').trim();
    const cleanQual = String(qualification || '').trim();
    const expYears = parseInt(yearsOfExperience, 10);
    const cleanTermsVer = String(termsVersion || CURRENT_TERMS_VERSION).trim();
    const cleanPrivacyVer = String(privacyVersion || CURRENT_PRIVACY_VERSION).trim();

    if (!cleanName || cleanName.length < 2) throw new Error('Full Name is required.');
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Please enter a valid Professional Email Address.');
    const cleanMobile = validateMobileNumber(mobileNumber);
    if (!cleanOrg) throw new Error('Organization / Institution Name is required.');
    if (!cleanDept) throw new Error('Department is required.');
    if (!cleanExpertise) throw new Error('Area of Expertise is required.');
    if (Number.isNaN(expYears) || expYears < 0 || expYears > 60) throw new Error('Valid Years of Experience (0-60) is required.');
    if (!cleanQual) throw new Error('Qualification is required.');
    validatePasswordStrength(password);
    if (password !== confirmPassword) throw new Error('Password confirmation does not match.');

    const dupEmail = await get('SELECT id FROM users WHERE LOWER(email) = ?', [cleanEmail])
        || await get('SELECT id FROM pending_registrations WHERE LOWER(email) = ? AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP', [cleanEmail]);
    if (dupEmail) {
        const err = new Error('An account with this email is already registered or pending verification.');
        err.status = 409;
        throw err;
    }
    const dupPhone = await get('SELECT id FROM users WHERE phone = ?', [cleanMobile])
        || await get('SELECT id FROM pending_registrations WHERE mobile_number = ? AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP', [cleanMobile]);
    if (dupPhone) {
        const err = new Error('An account with this mobile number is already registered.');
        err.status = 409;
        throw err;
    }

    if (providedMentorId) {
        const dupMentorId = await get(
            `SELECT id FROM users WHERE UPPER(mentor_id) = ?
             UNION SELECT id FROM mentor_profiles WHERE UPPER(employee_mentor_id) = ?
             UNION SELECT id FROM pending_registrations WHERE UPPER(requested_code) = ? AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP`,
            [providedMentorId, providedMentorId, providedMentorId]
        );
        if (dupMentorId) {
            const err = new Error('This Employee ID / Mentor ID is already registered.');
            err.status = 409;
            throw err;
        }
    }

    const passwordHash = hashPassword(password);
    const verifyRawToken = crypto.randomBytes(24).toString('hex');
    const verifyTokenHash = hashOneTimeToken(verifyRawToken);
    const sharedOtp = String(crypto.randomInt(100000, 1000000));
    const otpHash = hashOtp(sharedOtp);
    const otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const pendingExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const termsAcceptedAt = new Date().toISOString();

    await run(`UPDATE pending_registrations SET consumed_at = CURRENT_TIMESTAMP WHERE LOWER(email) = ? AND consumed_at IS NULL`, [cleanEmail]);

    const ins = await run(
        `INSERT INTO pending_registrations
         (role, full_name, email, mobile_number, password_hash, dream_college, requested_code, payload_json,
          terms_accepted, terms_version, privacy_version, terms_accepted_at,
          verification_token_hash, otp_hash, otp_expires_at, attempts, max_attempts, last_sent_at, expires_at)
         VALUES ('senior', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 0, 5, CURRENT_TIMESTAMP, ?)`,
        [
            cleanName, cleanEmail, cleanMobile, passwordHash, cleanOrg, providedMentorId || null,
            JSON.stringify({ organizationName: cleanOrg, department: cleanDept, areaOfExpertise: cleanExpertise, yearsOfExperience: expYears, qualification: cleanQual }),
            cleanTermsVer, cleanPrivacyVer, termsAcceptedAt,
            verifyTokenHash, otpHash, otpExpiresAt, pendingExpiresAt
        ]
    );

    const emailDelivery = await otpDeliveryService.sendEmailOtp({
        to: cleanEmail,
        fullName: cleanName,
        otp: sharedOtp,
        expiresMinutes: 5,
        purpose: 'Email Verification'
    });

    await run(
        `UPDATE pending_registrations SET email_delivery_status = ?, brevo_message_id = ? WHERE id = ?`,
        [emailDelivery.status || 'failed', emailDelivery.messageId || null, ins.lastID]
    );

    const otpChallenge = {
        challengeId: ins.lastID,
        expiresAt: otpExpiresAt,
        expiresInSeconds: 300,
        maskedEmail: maskEmail(cleanEmail),
        delivery: { email: emailDelivery },
        ...(config.nodeEnv !== 'production' ? { devSharedOtp: sharedOtp } : {})
    };

    return {
        message: 'Mentor registration pending email verification. Enter the 6-digit code sent to your email address.',
        verificationRequired: true,
        pendingApproval: true,
        pendingRegistrationId: ins.lastID,
        maskedEmail: maskEmail(cleanEmail),
        otpChallenge,
        ...(config.nodeEnv !== 'production' ? { verificationToken: verifyRawToken, devEmailOtp: sharedOtp } : {})
    };
}

async function loginWithPassword({ identifier, email, password, role = null, rememberMe = false, requireEmailVerified = true }, meta = {}) {
    const rawIdent = String(identifier || email || '').trim();
    const cleanIdent = rawIdent.toLowerCase();
    const upperIdent = rawIdent.toUpperCase();
    if (!cleanIdent || !password) {
        const err = new Error('Email / Registered Login ID and password are required.');
        err.status = 400;
        throw err;
    }

    const user = await get(
        'SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? OR UPPER(student_id) = ? OR UPPER(mentor_id) = ?',
        [cleanIdent, cleanIdent, upperIdent, upperIdent]
    );
    if (!user) {
        await logLoginActivity({
            identifier: cleanIdent,
            role: role || 'unknown',
            eventType: 'login_failed',
            status: 'failure',
            reason: 'Account not found',
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent
        });
        const err = new Error('Account not found! Please register first to access your dashboard.');
        err.status = 404;
        err.code = 'ACCOUNT_NOT_FOUND';
        throw err;
    }

    // Account lock check (Brute-force protection)
    if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
        await logLoginActivity({
            userId: user.id,
            identifier: cleanIdent,
            role: user.role,
            eventType: 'login_blocked_locked',
            status: 'blocked',
            reason: 'Account temporarily locked',
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent
        });
        const err = new Error('Account temporarily locked due to repeated failed login attempts. Please try again in 15 minutes.');
        err.status = 429;
        throw err;
    }

    // Account active / suspended check
    if (user.status === 'suspended' || user.status === 'deactivated' || user.status === 'deleted') {
        await logLoginActivity({
            userId: user.id,
            identifier: cleanIdent,
            role: user.role,
            eventType: 'login_blocked_status',
            status: 'blocked',
            reason: `Status: ${user.status}`,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent
        });
        const err = new Error(user.status === 'suspended' ? 'Your account has been suspended.' : 'Your account has been deactivated.');
        err.status = 403;
        throw err;
    }

    // Password check
    if (!user.password_hash || !verifyPassword(password, user.password_hash)) {
        const nextFails = (user.failed_login_attempts || 0) + 1;
        const lockUntil = nextFails >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
        await run('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?', [nextFails, lockUntil, user.id]);
        await logLoginActivity({
            userId: user.id,
            identifier: cleanIdent,
            role: user.role,
            eventType: lockUntil ? 'account_locked' : 'login_failed',
            status: lockUntil ? 'blocked' : 'failure',
            reason: lockUntil ? '5 consecutive failed password attempts' : 'Invalid password',
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent
        });
        const err = new Error(lockUntil
            ? 'Too many failed login attempts. Account locked for 15 minutes.'
            : 'Incorrect password. Please enter your correct credentials.');
        err.status = lockUntil ? 429 : 401;
        throw err;
    }

    // Role portal validation when explicit portal role is provided
    if (role) {
        const normalizedRequested = role === 'mentor' ? 'senior' : role;
        const isAllowedRole = normalizedRequested === 'admin'
            ? ['admin', 'super_admin'].includes(user.role)
            : user.role === normalizedRequested;
        if (!isAllowedRole) {
            await logLoginActivity({
                userId: user.id,
                identifier: cleanIdent,
                role: user.role,
                eventType: 'login_role_mismatch',
                status: 'blocked',
                reason: `Attempted login via ${role} portal`,
                ipAddress: meta.ipAddress,
                userAgent: meta.userAgent
            });
            const err = new Error(`Access denied. This account cannot sign in through the ${role} portal.`);
            err.status = 403;
            throw err;
        }
    }

    // Enforce completed registration / email verification on non-admin logins (cannot be bypassed by client body)
    if (Number(user.email_verified) !== 1 && !['admin', 'super_admin'].includes(user.role)) {
        const err = new Error('Registration is incomplete. Please verify your email before logging in.');
        err.status = 403;
        err.code = 'EMAIL_NOT_VERIFIED';
        throw err;
    }

    // Check mentor approval status
    if (user.role === 'senior') {
        const mp = await get('SELECT approval_status FROM mentor_profiles WHERE user_id = ?', [user.id]);
        const approval = mp?.approval_status || user.approval_status || 'approved';
        if (approval === 'pending') {
            await logLoginActivity({
                userId: user.id,
                identifier: cleanIdent,
                role: user.role,
                eventType: 'login_mentor_pending',
                status: 'blocked',
                reason: 'Mentor awaiting administrator approval',
                ipAddress: meta.ipAddress,
                userAgent: meta.userAgent
            });
            const err = new Error('Your mentor account is awaiting approval.');
            err.status = 403;
            err.code = 'MENTOR_PENDING_APPROVAL';
            err.pendingApproval = true;
            throw err;
        }
        if (approval === 'rejected') {
            const err = new Error('Your mentor registration request was rejected.');
            err.status = 403;
            err.code = 'MENTOR_REJECTED';
            throw err;
        }
    }

    // Administrator 2FA challenge step
    if (['admin', 'super_admin'].includes(user.role)) {
        const challengeId = '2fa_' + crypto.randomBytes(16).toString('hex');
        const twoFaOtp = String(Math.floor(100000 + Math.random() * 900000));
        const otpHash = hashOtp(twoFaOtp);
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

        await run('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?', [user.id]);
        await run(
            `INSERT INTO two_factor_challenges (challenge_id, user_id, otp_hash, method, expires_at, ip_address)
             VALUES (?, ?, ?, 'email_otp', ?, ?)`,
            [challengeId, user.id, otpHash, expiresAt, meta.ipAddress || null]
        );
        await logLoginActivity({
            userId: user.id,
            identifier: cleanIdent,
            role: user.role,
            eventType: 'admin_2fa_sent',
            status: 'success',
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent
        });

        return {
            requires2FA: true,
            challengeId,
            method: 'email_otp',
            message: 'Two-factor authentication code sent to your registered administrator email.',
            ...(config.nodeEnv !== 'production' ? { dev2faOtp: twoFaOtp } : {})
        };
    }

    const { user: hydratedUser, identity } = await getDashboardIdentity(user);
    const session = await issueSessionToken(hydratedUser, { ...meta, rememberMe });
    await logLoginActivity({
        userId: hydratedUser.id,
        identifier: cleanIdent,
        role: hydratedUser.role,
        eventType: 'login_success',
        status: 'success',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
    });

    return {
        token: session.token,
        csrfToken: session.csrfToken,
        user: sanitizeUser(hydratedUser),
        identity
    };
}

async function verifyAdminTwoFactor({ challengeId, otp, rememberMe = false }, meta = {}) {
    if (!challengeId || !otp) {
        const err = new Error('Challenge ID and 2FA code are required.');
        err.status = 400;
        throw err;
    }
    const ch = await get('SELECT * FROM two_factor_challenges WHERE challenge_id = ? AND verified = 0', [String(challengeId).trim()]);
    if (!ch) {
        const err = new Error('Invalid or already used 2FA challenge.');
        err.status = 401;
        throw err;
    }
    if (new Date(ch.expires_at).getTime() < Date.now()) {
        const err = new Error('2FA verification code has expired. Please sign in again.');
        err.status = 401;
        throw err;
    }
    if (ch.attempts >= 5) {
        const err = new Error('Too many invalid 2FA attempts. Please start login again.');
        err.status = 429;
        throw err;
    }

    const expected = hashOtp(String(otp).trim());
    if (expected !== ch.otp_hash) {
        await run('UPDATE two_factor_challenges SET attempts = attempts + 1 WHERE id = ?', [ch.id]);
        await logLoginActivity({
            userId: ch.user_id,
            role: 'admin',
            eventType: 'admin_2fa_failed',
            status: 'failure',
            reason: 'Incorrect 2FA code',
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent
        });
        const err = new Error('Invalid 2FA verification code.');
        err.status = 401;
        throw err;
    }

    await run('UPDATE two_factor_challenges SET verified = 1 WHERE id = ?', [ch.id]);
    const user = await get('SELECT * FROM users WHERE id = ?', [ch.user_id]);
    if (!user || user.status !== 'active' || !['admin', 'super_admin'].includes(user.role)) {
        const err = new Error('Administrator account unavailable.');
        err.status = 403;
        throw err;
    }
    await run('UPDATE admin_profiles SET last_2fa_at = CURRENT_TIMESTAMP WHERE user_id = ?', [user.id]).catch(() => {});

    const session = await issueSessionToken(user, { ...meta, rememberMe });
    await logLoginActivity({
        userId: user.id,
        identifier: user.email || user.username,
        role: user.role,
        eventType: 'admin_2fa_verified',
        status: 'success',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
    });

    return {
        token: session.token,
        csrfToken: session.csrfToken,
        user: sanitizeUser(user)
    };
}

async function verifyEmailToken(rawTokenOrOtp, emailHint = null) {
    const clean = String(rawTokenOrOtp || '').trim();
    if (!clean) throw new Error('Verification token or OTP is required.');
    const tokenHash = hashOneTimeToken(clean);
    const otpHash = hashOtp(clean);

    // 1. Check temporary pending_registrations first
    let pending = await get(
        `SELECT * FROM pending_registrations WHERE verification_token_hash = ? AND consumed_at IS NULL`,
        [tokenHash]
    );
    if (!pending && /^\d{6}$/.test(clean) && emailHint) {
        pending = await get(
            `SELECT * FROM pending_registrations WHERE LOWER(email) = ? AND otp_hash = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1`,
            [String(emailHint).trim().toLowerCase(), otpHash]
        );
    }
    if (pending) {
        if (new Date(pending.expires_at).getTime() < Date.now() || (/^\d{6}$/.test(clean) && new Date(pending.otp_expires_at).getTime() < Date.now())) {
            throw new Error('Verification code or token has expired.');
        }
        const activated = await activatePendingRegistration(pending, {});
        return activated.user;
    }

    // 2. Legacy fallback for pre-existing unverified rows in email_verification_tokens
    let tokenRow = await get(
        'SELECT * FROM email_verification_tokens WHERE token_hash = ? AND consumed_at IS NULL',
        [tokenHash]
    );
    if (!tokenRow && /^\d{6}$/.test(clean) && emailHint) {
        tokenRow = await get(
            'SELECT * FROM email_verification_tokens WHERE LOWER(email) = ? AND otp_hash = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1',
            [String(emailHint).trim().toLowerCase(), otpHash]
        );
    }

    let user = null;
    if (tokenRow) {
        if (new Date(tokenRow.expires_at).getTime() < Date.now()) {
            throw new Error('Verification token has expired.');
        }
        await run('UPDATE email_verification_tokens SET consumed_at = CURRENT_TIMESTAMP WHERE id = ?', [tokenRow.id]);
        user = await get('SELECT * FROM users WHERE id = ?', [tokenRow.user_id]);
    } else {
        user = await get('SELECT * FROM users WHERE verification_token_hash = ?', [tokenHash]);
        if (!user) throw new Error('Invalid verification token.');
        if (user.verification_expires_at && new Date(user.verification_expires_at).getTime() < Date.now()) {
            throw new Error('Verification token has expired.');
        }
    }

    await run(
        'UPDATE users SET email_verified = 1, verification_token_hash = NULL, verification_expires_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [user.id]
    );
    const updated = await get('SELECT * FROM users WHERE id = ?', [user.id]);
    return sanitizeUser(updated);
}

async function resendEmailVerification(email) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const user = await get('SELECT * FROM users WHERE LOWER(email) = ?', [cleanEmail]);
    if (!user) {
        return { message: 'If an unverified account matches this email, verification instructions have been sent.' };
    }
    const verifyRawToken = crypto.randomBytes(24).toString('hex');
    const verifyTokenHash = hashOneTimeToken(verifyRawToken);
    const verifyOtp = String(Math.floor(100000 + Math.random() * 900000));
    const verifyOtpHash = hashOtp(verifyOtp);
    const verifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    await run('UPDATE users SET verification_token_hash = ?, verification_expires_at = ? WHERE id = ?', [verifyTokenHash, verifyExpires, user.id]);
    await run(
        'INSERT INTO email_verification_tokens (user_id, email, token_hash, otp_hash, expires_at) VALUES (?, ?, ?, ?, ?)',
        [user.id, cleanEmail, verifyTokenHash, verifyOtpHash, verifyExpires]
    );
    return {
        message: 'Verification instructions sent.',
        ...(config.nodeEnv !== 'production' ? { verificationToken: verifyRawToken, devEmailOtp: verifyOtp } : {})
    };
}

async function provisionAdminAccount({ username, email, fullName, password, department = 'Platform Administration', superAdmin = false }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanName = String(fullName || '').trim();
    if (!cleanEmail || !cleanUsername || !cleanName) {
        throw new Error('Username, email, and fullName are required to provision an administrator.');
    }
    validatePasswordStrength(password);

    const passwordHash = hashPassword(password);
    const roleCode = superAdmin ? 'super_admin' : 'admin';
    const existing = await get('SELECT id FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?', [cleanEmail, cleanUsername]);

    let userId;
    if (existing) {
        userId = existing.id;
        await run(
            `UPDATE users SET name = ?, username = ?, email = ?, password_hash = ?, role = ?, status = 'active',
             approval_status = 'approved', email_verified = 1, two_factor_enabled = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [cleanName, cleanUsername, cleanEmail, passwordHash, roleCode, userId]
        );
    } else {
        const res = await run(
            `INSERT INTO users (name, username, email, password_hash, role, status, approval_status, email_verified, two_factor_enabled, referral_code, profile_completion)
             VALUES (?, ?, ?, ?, ?, 'active', 'approved', 1, 1, ?, 100)`,
            [cleanName, cleanUsername, cleanEmail, passwordHash, roleCode, generateReferralCode(cleanName)]
        );
        userId = res.lastID;
    }

    await run(
        `INSERT OR REPLACE INTO admin_profiles (user_id, username, full_name, email, department, two_factor_method)
         VALUES (?, ?, ?, ?, ?, 'email_otp')`,
        [userId, cleanUsername, cleanName, cleanEmail, department]
    );

    const user = await get('SELECT * FROM users WHERE id = ?', [userId]);
    return sanitizeUser(user);
}

async function requestPasswordReset(email, meta = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const user = await get('SELECT * FROM users WHERE LOWER(email) = ?', [cleanEmail]);
    if (!user) {
        return { message: 'If an account matches this email, reset instructions have been issued.' };
    }
    const rawReset = crypto.randomBytes(24).toString('hex');
    const resetHash = hashOneTimeToken(rawReset);
    const expires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    await run(
        'UPDATE users SET reset_token_hash = ?, reset_expires_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [resetHash, expires, user.id]
    );
    await run(
        'INSERT INTO password_reset_tokens (user_id, email, token_hash, expires_at) VALUES (?, ?, ?, ?)',
        [user.id, cleanEmail, resetHash, expires]
    );
    await logLoginActivity({
        userId: user.id,
        identifier: cleanEmail,
        role: user.role,
        eventType: 'password_reset_requested',
        status: 'success',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
    });
    return {
        message: 'Password reset link sent successfully.',
        ...(config.nodeEnv !== 'production' ? { resetToken: rawReset } : {})
    };
}

async function resetPasswordWithToken({ token, newPassword }, meta = {}) {
    const clean = String(token || '').trim();
    if (!clean) throw new Error('Reset token is required.');
    validatePasswordStrength(newPassword);

    const tokenHash = hashOneTimeToken(clean);
    const resetRow = await get('SELECT * FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL', [tokenHash]);
    let user = null;
    if (resetRow) {
        if (new Date(resetRow.expires_at).getTime() < Date.now()) {
            throw new Error('Password reset token has expired.');
        }
        user = await get('SELECT * FROM users WHERE id = ?', [resetRow.user_id]);
    } else {
        user = await get('SELECT * FROM users WHERE reset_token_hash = ?', [tokenHash]);
        if (!user) throw new Error('Invalid password reset token.');
        if (!user.reset_expires_at || new Date(user.reset_expires_at).getTime() < Date.now()) {
            throw new Error('Password reset token has expired.');
        }
    }

    const passwordHash = hashPassword(newPassword);
    await run(
        `UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL,
         failed_login_attempts = 0, locked_until = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [passwordHash, user.id]
    );
    if (resetRow) {
        await run('UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ?', [resetRow.id]);
    }
    await revokeSession({ userId: user.id });
    await logLoginActivity({
        userId: user.id,
        identifier: user.email,
        role: user.role,
        eventType: 'password_reset_completed',
        status: 'success',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
    });
    return { success: true, message: 'Password updated successfully. Please sign in with your new password.' };
}

async function recordReferralSignup(referralCode, refereeIdentifier) {
    const referrer = await get('SELECT email FROM users WHERE referral_code = ?', [referralCode]);
    if (!referrer || !referrer.email) return;
    await run(
        `INSERT OR IGNORE INTO referrals (referrer_email, referee_email, referral_code, status, reward_points)
         VALUES (?, ?, ?, 'signed_up', 100)`,
        [referrer.email, refereeIdentifier, referralCode]
    );
}

async function ensureUserHasPermanentId(user) {
    if (!user) return null;
    if (user.role === 'student' && !user.student_id) {
        const code = await generateUniqueEnrollmentId();
        await run('UPDATE users SET student_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND (student_id IS NULL OR student_id = \'\')', [code, user.id]);
        await run('UPDATE student_profiles SET student_id = ? WHERE user_id = ? AND (student_id IS NULL OR student_id = \'\')', [code, user.id]);
    } else if (user.role === 'senior' && !user.mentor_id) {
        const code = await generateUniqueMentorId();
        await run('UPDATE users SET mentor_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND (mentor_id IS NULL OR mentor_id = \'\')', [code, user.id]);
        await run('UPDATE mentor_profiles SET employee_mentor_id = ? WHERE user_id = ? AND (employee_mentor_id IS NULL OR employee_mentor_id = \'\')', [code, user.id]);
        await run('UPDATE seniors SET mentor_code = ? WHERE user_id = ? AND (mentor_code IS NULL OR mentor_code = \'\')', [code, user.id]);
    }
    return get('SELECT * FROM users WHERE id = ?', [user.id]);
}

async function getDashboardIdentity(rawUser) {
    const user = await ensureUserHasPermanentId(rawUser);
    if (!user) return { user: null, identity: null };

    if (user.role === 'student') {
        const sp = await get('SELECT dream_college, college_university FROM student_profiles WHERE user_id = ?', [user.id]);
        let assignedMentor = null;
        if (user.assigned_mentor_id) {
            const m = await get(
                `SELECT u.id, u.name, u.email, u.mentor_id,
                        mp.organization_name, mp.area_of_expertise,
                        s.college_name, s.expertise, s.branch
                 FROM users u
                 LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
                 LEFT JOIN seniors s ON s.user_id = u.id
                 WHERE u.id = ? AND u.role = 'senior'`,
                [user.assigned_mentor_id]
            );
            if (m) {
                assignedMentor = {
                    id: m.id,
                    mentorId: m.mentor_id,
                    name: m.name,
                    email: m.email,
                    organization: m.organization_name || m.college_name || '',
                    expertise: m.area_of_expertise || m.expertise || ''
                };
            }
        }
        return {
            user,
            identity: {
                role: 'student',
                studentName: user.name,
                studentId: user.student_id,
                dreamCollege: user.target_college || sp?.dream_college || sp?.college_university || '',
                assignedMentor
            }
        };
    }

    if (user.role === 'senior') {
        const mp = await get('SELECT organization_name, area_of_expertise, department, qualification, years_of_experience FROM mentor_profiles WHERE user_id = ?', [user.id]);
        const sRow = await get('SELECT college_name, expertise, branch, year_of_study FROM seniors WHERE user_id = ?', [user.id]);
        const students = await all(
            `SELECT u.id, u.name, u.email, u.student_id, u.target_college, u.exam, u.rank, u.category,
                    sp.dream_college
             FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             WHERE u.role = 'student' AND u.status = 'active' AND u.assigned_mentor_id = ?
             ORDER BY u.name ASC`,
            [user.id]
        );
        return {
            user,
            identity: {
                role: 'senior',
                mentorName: user.name,
                mentorId: user.mentor_id,
                organization: mp?.organization_name || sRow?.college_name || user.target_college || '',
                expertise: mp?.area_of_expertise || sRow?.expertise || '',
                department: mp?.department || sRow?.branch || '',
                qualification: mp?.qualification || sRow?.year_of_study || '',
                approvalStatus: user.approval_status,
                assignedStudents: students.map((st) => ({
                    id: st.id,
                    studentName: st.name,
                    studentId: st.student_id,
                    email: st.email,
                    dreamCollege: st.target_college || st.dream_college || ''
                }))
            }
        };
    }

    return {
        user,
        identity: {
            role: user.role,
            name: user.name
        }
    };
}

async function updateDreamCollege(userId, dreamCollege) {
    const cleanDream = String(dreamCollege || '').trim();
    if (!cleanDream || cleanDream.length < 2) {
        throw new Error('Please enter a valid Dream College/University name.');
    }
    await run(
        'UPDATE users SET target_college = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [cleanDream, userId]
    );
    await run(
        'UPDATE student_profiles SET dream_college = ?, college_university = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?',
        [cleanDream, cleanDream, userId]
    );
    const updated = await get('SELECT * FROM users WHERE id = ?', [userId]);
    const completion = calculateProfileCompletion(updated);
    await run('UPDATE users SET profile_completion = ? WHERE id = ?', [completion, userId]);
    updated.profile_completion = completion;
    return getDashboardIdentity(updated);
}

function maskEmail(email) {
    const [local, domain] = String(email || '').split('@');
    if (!local || !domain) return '***';
    const vis = local.slice(0, Math.min(2, local.length));
    return `${vis}***@${domain}`;
}

function maskPhone(phone) {
    const s = String(phone || '');
    if (s.length <= 4) return '****';
    return `${s.slice(0, 3)}******${s.slice(-4)}`;
}

async function createSharedRegistrationChallenge({ userId, email, phone, fullName }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = String(phone || '').trim();
    // Invalidate any prior active registration OTP challenges for this user
    await run(
        `UPDATE registration_otp_challenges SET consumed_at = CURRENT_TIMESTAMP WHERE user_id = ? AND purpose = 'registration' AND consumed_at IS NULL`,
        [userId]
    );

    const sharedOtp = String(crypto.randomInt(100000, 1000000));
    const otpHash = hashOtp(sharedOtp);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    const ins = await run(
        `INSERT INTO registration_otp_challenges
         (user_id, email, phone, purpose, otp_hash, expires_at, attempts, max_attempts, last_sent_at)
         VALUES (?, ?, ?, 'registration', ?, ?, 0, 5, CURRENT_TIMESTAMP)`,
        [userId, cleanEmail, cleanPhone, otpHash, expiresAt]
    );

    const emailDelivery = await otpDeliveryService.sendEmailOtp({
        to: cleanEmail,
        fullName,
        otp: sharedOtp,
        expiresMinutes: 5,
        purpose: 'Email Verification'
    });

    await run(
        `UPDATE registration_otp_challenges SET email_delivery_status = ?, sms_delivery_status = 'disabled' WHERE id = ?`,
        [emailDelivery.status || 'failed', ins.lastID]
    );

    return {
        challengeId: ins.lastID,
        expiresAt,
        expiresInSeconds: 300,
        maskedEmail: maskEmail(cleanEmail),
        delivery: {
            email: emailDelivery
        },
        ...(config.nodeEnv !== 'production' ? { devSharedOtp: sharedOtp } : {})
    };
}

async function activatePendingRegistration(pending, meta = {}) {
    // Atomically mark pending registration consumed so concurrent requests cannot create duplicate permanent accounts
    const consumed = await run(
        `UPDATE pending_registrations SET email_verified = 1, consumed_at = CURRENT_TIMESTAMP WHERE id = ? AND consumed_at IS NULL`,
        [pending.id]
    );
    if (!consumed || consumed.changes === 0) {
        const err = new Error('Verification challenge has already been completed.');
        err.status = 409;
        throw err;
    }

    let extra = {};
    try { extra = JSON.parse(pending.payload_json || '{}'); } catch { extra = {}; }

    const dupEmail = await get('SELECT id FROM users WHERE LOWER(email) = ?', [pending.email]);
    if (dupEmail) {
        const err = new Error('An account with this email is already registered.');
        err.status = 409;
        throw err;
    }

    let userId;
    try {
        await run('BEGIN IMMEDIATE');
        const refCode = generateReferralCode(pending.full_name);

        if (pending.role === 'senior') {
            const cleanMentorId = pending.requested_code || await generateUniqueMentorId();
            const ins = await run(
                `INSERT INTO users
                 (name, email, phone, mentor_id, password_hash, role, status, approval_status, email_verified,
                  terms_accepted, terms_version, privacy_version, terms_accepted_at, target_college, referral_code, profile_completion)
                 VALUES (?, ?, ?, ?, ?, 'senior', 'active', 'approved', 1, 1, ?, ?, ?, ?, ?, 90)`,
                [
                    pending.full_name, pending.email, pending.mobile_number, cleanMentorId, pending.password_hash,
                    pending.terms_version, pending.privacy_version, pending.terms_accepted_at,
                    extra.organizationName || pending.dream_college || '', refCode
                ]
            );
            userId = ins.lastID;
            await run(
                `INSERT INTO mentor_profiles
                 (user_id, full_name, email, mobile_number, employee_mentor_id, organization_name, department, area_of_expertise, years_of_experience, qualification, approval_status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')`,
                [
                    userId, pending.full_name, pending.email, pending.mobile_number, cleanMentorId,
                    extra.organizationName || '', extra.department || '', extra.areaOfExpertise || '',
                    Number(extra.yearsOfExperience || 0), extra.qualification || ''
                ]
            );
            await run(
                `INSERT OR IGNORE INTO seniors (user_id, mentor_code, name, email, phone, college_name, branch, year_of_study, bio, expertise, is_verified, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'approved')`,
                [
                    userId, cleanMentorId, pending.full_name, pending.email, pending.mobile_number,
                    extra.organizationName || '', extra.department || '', extra.qualification || '',
                    `${Number(extra.yearsOfExperience || 0)}+ yrs experience`, extra.areaOfExpertise || ''
                ]
            );
        } else {
            const cleanStudentId = pending.requested_code || await generateUniqueEnrollmentId();
            const ins = await run(
                `INSERT INTO users
                 (name, email, phone, student_id, password_hash, role, status, approval_status, email_verified,
                  terms_accepted, terms_version, privacy_version, terms_accepted_at, target_college, referral_code, profile_completion)
                 VALUES (?, ?, ?, ?, ?, 'student', 'active', 'approved', 1, 1, ?, ?, ?, ?, ?, 85)`,
                [
                    pending.full_name, pending.email, pending.mobile_number, cleanStudentId, pending.password_hash,
                    pending.terms_version, pending.privacy_version, pending.terms_accepted_at,
                    pending.dream_college || '', refCode
                ]
            );
            userId = ins.lastID;
            await run(
                `INSERT INTO student_profiles
                 (user_id, full_name, student_id, email, mobile_number, dream_college, college_university, department, course_degree, year_of_study)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    userId, pending.full_name, cleanStudentId, pending.email, pending.mobile_number,
                    pending.dream_college || '', pending.dream_college || '',
                    extra.department || '', extra.course || '', extra.yearOfStudy || ''
                ]
            );
        }
        await run('COMMIT');
    } catch (err) {
        await run('ROLLBACK').catch(() => {});
        // Preserve pending registration safely if permanent creation failed
        await run(`UPDATE pending_registrations SET consumed_at = NULL WHERE id = ?`, [pending.id]).catch(() => {});
        throw err;
    }

    const user = await get(`SELECT * FROM users WHERE id = ?`, [userId]);
    await logLoginActivity({
        userId: user.id,
        identifier: user.email,
        role: user.role,
        eventType: 'registration_otp_activated',
        status: 'success',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
    });

    if (user.role === 'senior' && user.approval_status !== 'approved') {
        return {
            activated: true,
            emailVerified: true,
            pendingApproval: true,
            redirectTo: '/mentor-pending.html',
            user: sanitizeUser(user),
            message: 'Your MyCollegio email has been verified and your mentor account has been created. It is currently awaiting administrator approval.'
        };
    }

    const { token, csrfToken } = await issueSessionToken(user, meta);
    return {
        activated: true,
        emailVerified: true,
        pendingApproval: false,
        token,
        csrfToken,
        redirectTo: '/home.html',
        user: sanitizeUser(user),
        message: 'Your MyCollegio email has been verified and your account is now active.'
    };
}

async function verifySharedRegistrationOtp({ email, otp }, meta = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanOtp = String(otp || '').trim();

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        const err = new Error('Valid email address is required.');
        err.status = 400;
        throw err;
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
        const err = new Error('Please enter a valid 6-digit verification code.');
        err.status = 400;
        throw err;
    }

    const pending = await get(
        `SELECT * FROM pending_registrations
         WHERE LOWER(email) = ? AND consumed_at IS NULL
         ORDER BY id DESC LIMIT 1`,
        [cleanEmail]
    );

    if (!pending) {
        const err = new Error('No active pending registration found. Please register or request a new OTP.');
        err.status = 404;
        throw err;
    }

    if (new Date(pending.expires_at).getTime() < Date.now() || new Date(pending.otp_expires_at).getTime() < Date.now()) {
        const err = new Error('Verification code has expired. Please request a new OTP.');
        err.status = 400;
        throw err;
    }

    if (Number(pending.attempts) >= Number(pending.max_attempts || 5)) {
        const err = new Error('Too many incorrect attempts. Please request a new OTP.');
        err.status = 429;
        throw err;
    }

    if (hashOtp(cleanOtp) !== pending.otp_hash) {
        await run(`UPDATE pending_registrations SET attempts = attempts + 1 WHERE id = ?`, [pending.id]);
        const remaining = Math.max(0, Number(pending.max_attempts || 5) - (Number(pending.attempts) + 1));
        const err = new Error(`Invalid verification code. ${remaining} attempt(s) remaining.`);
        err.status = 400;
        throw err;
    }

    return activatePendingRegistration(pending, meta);
}

async function resendSharedRegistrationOtp({ email }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const existingPermanent = await get(`SELECT id FROM users WHERE LOWER(email) = ? AND email_verified = 1`, [cleanEmail]);
    if (existingPermanent) {
        const err = new Error('Email is already verified. Please log in.');
        err.status = 400;
        throw err;
    }

    const pending = await get(
        `SELECT * FROM pending_registrations WHERE LOWER(email) = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1`,
        [cleanEmail]
    );
    if (!pending) {
        const err = new Error('Pending registration not found. Please register first.');
        err.status = 404;
        throw err;
    }

    if (pending.last_sent_at) {
        const lastMs = pending.last_sent_at instanceof Date
            ? pending.last_sent_at.getTime()
            : new Date(String(pending.last_sent_at).endsWith('Z') ? pending.last_sent_at : pending.last_sent_at + 'Z').getTime();
        const elapsedSec = Math.floor((Date.now() - lastMs) / 1000);
        if (!Number.isNaN(lastMs) && elapsedSec < 60) {
            const err = new Error(`Please wait ${60 - elapsedSec} seconds before requesting a new OTP.`);
            err.status = 429;
            throw err;
        }
    }

    const sharedOtp = String(crypto.randomInt(100000, 1000000));
    const otpHash = hashOtp(sharedOtp);
    const otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    await run(
        `UPDATE pending_registrations
         SET otp_hash = ?, otp_expires_at = ?, attempts = 0, resend_count = resend_count + 1, last_sent_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [otpHash, otpExpiresAt, pending.id]
    );

    const emailDelivery = await otpDeliveryService.sendEmailOtp({
        to: cleanEmail,
        fullName: pending.full_name,
        otp: sharedOtp,
        expiresMinutes: 5,
        purpose: 'Email Verification'
    });

    await run(
        `UPDATE pending_registrations SET email_delivery_status = ?, brevo_message_id = ? WHERE id = ?`,
        [emailDelivery.status || 'failed', emailDelivery.messageId || null, pending.id]
    );

    return {
        challengeId: pending.id,
        expiresAt: otpExpiresAt,
        expiresInSeconds: 300,
        maskedEmail: maskEmail(cleanEmail),
        delivery: { email: emailDelivery },
        ...(config.nodeEnv !== 'production' ? { devSharedOtp: sharedOtp } : {})
    };
}

module.exports = {
    loginWithGoogle,
    registerWithPassword,
    registerStudent,
    registerMentor,
    loginWithPassword,
    verifyAdminTwoFactor,
    verifyEmailToken,
    resendEmailVerification,
    requestPasswordReset,
    resetPasswordWithToken,
    provisionAdminAccount,
    logLoginActivity,
    issueSessionToken,
    revokeSession,
    sanitizeUser,
    calculateProfileCompletion,
    generateReferralCode,
    generateUniqueEnrollmentId,
    generateUniqueMentorId,
    ensureUserHasPermanentId,
    getDashboardIdentity,
    updateDreamCollege,
    createSharedRegistrationChallenge,
    verifySharedRegistrationOtp,
    resendSharedRegistrationOtp
};
