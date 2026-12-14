let sqlite3Lib = null;
function getSqlite3() {
    if (!sqlite3Lib) {
        sqlite3Lib = require('sqlite3').verbose();
    }
    return sqlite3Lib;
}
const config = require('../config/env');
const postgres = require('./postgres');
const {
    authorities,
    collegesData,
    branchesData,
    buildCutoffRecords,
    verifiedSeniors,
    hackathonsData,
    collegeReviewsData
} = require('../../data_service');

let dbInstance = null;

let warnedInvalidPgUrl = false;
function usePostgres() {
    const isTestRunner = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
    const testDbPath = String(process.env.SQLITE_PATH || process.env.DB_PATH || '');
    const isTestSqlite = testDbPath.includes('test_');
    if (isTestSqlite || (isTestRunner && process.env.ALLOW_TEST_POSTGRES !== 'true')) {
        return false;
    }
    const rawUrl = String(process.env.DATABASE_URL || '').trim();
    const env = String(process.env.NODE_ENV || config.nodeEnv || 'development').toLowerCase();
    const requirePostgres = env === 'production' || env === 'staging';
    const isValidPg = Boolean(rawUrl)
        && /^postgres(ql)?:\/\/[^:\s]+:[^@\s]+@[^/\s]+/i.test(rawUrl)
        && !/\[YOUR-PASSWORD\]/i.test(rawUrl);

    if (!isValidPg) {
        if (requirePostgres) {
            throw new Error('FATAL: DATABASE_URL must be configured with a valid PostgreSQL connection string in staging/production.');
        }
        if (rawUrl && !warnedInvalidPgUrl && process.env.NODE_ENV !== 'test') {
            warnedInvalidPgUrl = true;
            console.warn('[DB Warning] DATABASE_URL is invalid or missing @host; falling back to local SQLite until fixed.');
        }
        return false;
    }
    return true;
}

function shouldRunStartupSeed() {
    const env = String(process.env.NODE_ENV || config.nodeEnv || 'development').toLowerCase();
    if (env === 'production' || env === 'staging') {
        return process.env.RUN_STARTUP_SEED === 'true';
    }
    return process.env.RUN_STARTUP_SEED !== 'false';
}

function getDb() {
    if (usePostgres()) return postgres.getDb();
    if (!dbInstance) {
        const sqlite3 = getSqlite3();
        dbInstance = new sqlite3.Database(config.sqlitePath, (err) => {
            if (err) {
                console.error('Error connecting to SQLite database:', err.message);
            }
        });
    }
    return dbInstance;
}

function run(sql, params = []) {
    if (usePostgres()) return postgres.run(sql, params);
    return new Promise((resolve, reject) => {
        getDb().run(sql, params, function (err) {
            if (err) return reject(err);
            resolve({ lastID: this.lastID, changes: this.changes });
        });
    });
}

function get(sql, params = []) {
    if (usePostgres()) return postgres.get(sql, params);
    return new Promise((resolve, reject) => {
        getDb().get(sql, params, (err, row) => {
            if (err) return reject(err);
            resolve(row);
        });
    });
}

function all(sql, params = []) {
    if (usePostgres()) return postgres.all(sql, params);
    return new Promise((resolve, reject) => {
        getDb().all(sql, params, (err, rows) => {
            if (err) return reject(err);
            resolve(rows || []);
        });
    });
}

async function ensureColumns(tableName, columns) {
    const existingCols = await all(`PRAGMA table_info(${tableName})`);
    const existingNames = new Set(existingCols.map((c) => c.name));
    for (const [colName, colDef] of columns) {
        if (!existingNames.has(colName)) {
            try {
                await run(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef}`);
            } catch (err) {
                if (!/duplicate column name/i.test(err.message || '')) {
                    throw err;
                }
            }
        }
    }
}

async function initDB() {
    if (usePostgres()) {
        await postgres.initDB();
        if (shouldRunStartupSeed()) {
            await seedDatabase();
        } else {
            console.log('[Seed] Skipping automatic startup seeding (set RUN_STARTUP_SEED=true or run `npm run seed` to seed explicitly).');
        }
        return;
    }
    await run('PRAGMA foreign_keys = ON');

    // 1. LEGACY TABLES (Backwards Compatibility)
    await run(`CREATE TABLE IF NOT EXISTS predictions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam TEXT, rank INTEGER, category TEXT, state TEXT, branch TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS live_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        college TEXT, senior_name TEXT, senior_branch TEXT, senior_avatar TEXT,
        topic TEXT, session_date TEXT, session_time TEXT,
        total_slots INTEGER DEFAULT 25, booked_slots INTEGER DEFAULT 0,
        price TEXT DEFAULT '₹99', platform TEXT DEFAULT 'Google Meet', highlights TEXT
    )`);

    await run(`CREATE TABLE IF NOT EXISTS slot_bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER, student_name TEXT, student_phone TEXT,
        student_email TEXT, student_rank TEXT, student_doubt TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // 2. USERS, AUTHENTICATION & RBAC (PRD §4, §5)
    await run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE,
        phone TEXT UNIQUE,
        google_id TEXT UNIQUE,
        role TEXT NOT NULL DEFAULT 'student', -- 'student', 'senior', 'counsellor', 'admin'
        avatar_url TEXT,
        home_state TEXT,
        exam TEXT,
        rank INTEGER,
        category TEXT DEFAULT 'OPEN',
        target_college TEXT,
        consent_accepted BOOLEAN DEFAULT 1,
        profile_completion INTEGER DEFAULT 25,
        referral_code TEXT UNIQUE,
        referred_by TEXT,
        reward_points INTEGER DEFAULT 0,
        status TEXT DEFAULT 'active', -- 'active', 'suspended', 'deleted'
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS otp_verifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone TEXT NOT NULL,
        otp_hash TEXT NOT NULL,
        expires_at DATETIME NOT NULL,
        attempts INTEGER DEFAULT 0,
        verified BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS user_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token_jti TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL,
        revoked BOOLEAN DEFAULT 0,
        expires_at DATETIME NOT NULL,
        last_activity_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        remember_me BOOLEAN DEFAULT 0,
        csrf_token_hash TEXT,
        ip_address TEXT,
        user_agent TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_user_sessions_jti ON user_sessions (token_jti, revoked)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions (user_id)`);

    // 2B. ROLE-BASED AUTHENTICATION, PROFILES, VERIFICATION, 2FA & LOGIN ACTIVITY TABLES
    await run(`CREATE TABLE IF NOT EXISTS student_profiles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        student_id TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        mobile_number TEXT NOT NULL,
        dream_college TEXT DEFAULT '',
        college_university TEXT DEFAULT '',
        department TEXT DEFAULT '',
        course_degree TEXT DEFAULT '',
        year_of_study TEXT DEFAULT '',
        mobile_verified BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_student_profiles_uid ON student_profiles (user_id)`);

    await run(`CREATE TABLE IF NOT EXISTS mentor_profiles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        mobile_number TEXT NOT NULL,
        employee_mentor_id TEXT UNIQUE NOT NULL,
        organization_name TEXT NOT NULL,
        department TEXT NOT NULL,
        area_of_expertise TEXT NOT NULL,
        years_of_experience INTEGER NOT NULL DEFAULT 0,
        qualification TEXT NOT NULL,
        approval_status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
        reviewed_by_admin_id INTEGER,
        reviewed_at DATETIME,
        rejection_reason TEXT,
        mobile_verified BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_mentor_profiles_status ON mentor_profiles (approval_status)`);

    await run(`CREATE TABLE IF NOT EXISTS admin_profiles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER UNIQUE NOT NULL,
        username TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        department TEXT DEFAULT 'Platform Administration',
        two_factor_method TEXT DEFAULT 'email_otp', -- 'email_otp', 'totp'
        two_factor_secret TEXT,
        last_2fa_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        description TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL,
        description TEXT
    )`);

    await run(`CREATE TABLE IF NOT EXISTS role_permissions (
        role_code TEXT NOT NULL,
        permission_code TEXT NOT NULL,
        PRIMARY KEY (role_code, permission_code)
    )`);

    await run(`CREATE TABLE IF NOT EXISTS email_verification_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        email TEXT NOT NULL,
        token_hash TEXT UNIQUE NOT NULL,
        otp_hash TEXT,
        expires_at DATETIME NOT NULL,
        consumed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_email_ver_hash ON email_verification_tokens (token_hash)`);

    await run(`CREATE TABLE IF NOT EXISTS registration_otp_challenges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        purpose TEXT NOT NULL DEFAULT 'registration',
        otp_hash TEXT NOT NULL,
        expires_at DATETIME NOT NULL,
        attempts INTEGER DEFAULT 0,
        max_attempts INTEGER DEFAULT 5,
        resend_count INTEGER DEFAULT 0,
        last_sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        email_verified INTEGER DEFAULT 0,
        mobile_verified INTEGER DEFAULT 0,
        email_delivery_status TEXT DEFAULT 'pending',
        sms_delivery_status TEXT DEFAULT 'pending',
        consumed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_reg_otp_email ON registration_otp_challenges (email, purpose, consumed_at)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_reg_otp_phone ON registration_otp_challenges (phone, purpose, consumed_at)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_reg_otp_user ON registration_otp_challenges (user_id, consumed_at)`);
    await run(`ALTER TABLE users ADD COLUMN mobile_verified INTEGER DEFAULT 0`).catch(() => { });
    await run(`ALTER TABLE users ADD COLUMN terms_accepted INTEGER DEFAULT 0`).catch(() => { });
    await run(`ALTER TABLE users ADD COLUMN terms_version TEXT`).catch(() => { });
    await run(`ALTER TABLE users ADD COLUMN privacy_version TEXT`).catch(() => { });
    await run(`ALTER TABLE users ADD COLUMN terms_accepted_at DATETIME`).catch(() => { });

    await run(`CREATE TABLE IF NOT EXISTS pending_registrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        role TEXT NOT NULL,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL,
        mobile_number TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        dream_college TEXT,
        requested_code TEXT,
        payload_json TEXT,
        terms_accepted INTEGER NOT NULL DEFAULT 0,
        terms_version TEXT NOT NULL,
        privacy_version TEXT NOT NULL,
        terms_accepted_at DATETIME NOT NULL,
        verification_token_hash TEXT UNIQUE NOT NULL,
        otp_hash TEXT NOT NULL,
        otp_expires_at DATETIME NOT NULL,
        attempts INTEGER DEFAULT 0,
        max_attempts INTEGER DEFAULT 5,
        resend_count INTEGER DEFAULT 0,
        last_sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        email_verified INTEGER DEFAULT 0,
        email_delivery_status TEXT DEFAULT 'pending',
        brevo_message_id TEXT,
        expires_at DATETIME NOT NULL,
        consumed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_pending_reg_email ON pending_registrations (email, consumed_at)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_pending_reg_token ON pending_registrations (verification_token_hash)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_pending_reg_expires ON pending_registrations (expires_at, consumed_at)`);

    await run(`CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        email TEXT NOT NULL,
        token_hash TEXT UNIQUE NOT NULL,
        expires_at DATETIME NOT NULL,
        used_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_pwd_reset_hash ON password_reset_tokens (token_hash)`);

    await run(`CREATE TABLE IF NOT EXISTS two_factor_challenges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        challenge_id TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL,
        otp_hash TEXT NOT NULL,
        method TEXT DEFAULT 'email_otp',
        attempts INTEGER DEFAULT 0,
        expires_at DATETIME NOT NULL,
        verified BOOLEAN DEFAULT 0,
        ip_address TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_2fa_challenge ON two_factor_challenges (challenge_id, verified)`);

    await run(`CREATE TABLE IF NOT EXISTS login_activity_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        identifier TEXT,
        role TEXT,
        event_type TEXT NOT NULL, -- 'login_success', 'login_failed', 'account_locked', '2fa_sent', '2fa_failed', '2fa_verified', 'logout', 'mentor_approved', 'mentor_rejected', 'status_changed'
        status TEXT NOT NULL, -- 'success', 'failure', 'blocked'
        reason TEXT,
        ip_address TEXT,
        user_agent TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_login_logs_user ON login_activity_logs (user_id, created_at DESC)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_login_logs_ident ON login_activity_logs (identifier, created_at DESC)`);

    // 3. COUNSELLING & PREDICTOR TABLES (PRD §8)
    await run(`CREATE TABLE IF NOT EXISTS counselling_authorities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT,
        official_website TEXT, is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS colleges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL, short_name TEXT, code TEXT, university TEXT,
        state TEXT NOT NULL, city TEXT,
        college_type TEXT NOT NULL DEFAULT 'State Govt Autonomous',
        nirf_rank INTEGER, website TEXT, logo_url TEXT, rating REAL DEFAULT 4.5,
        chance TEXT, insider BOOLEAN DEFAULT 1,
        campus_video_url TEXT, placement_video_url TEXT, hostel_video_url TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS branches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL, name TEXT NOT NULL, degree TEXT DEFAULT 'B.Tech',
        duration_years INTEGER DEFAULT 4, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS cutoff_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authority_code TEXT NOT NULL, academic_year INTEGER NOT NULL,
        college_name TEXT NOT NULL, branch_code TEXT NOT NULL, branch_name TEXT NOT NULL,
        category TEXT NOT NULL, gender_pool TEXT DEFAULT 'Gender-Neutral',
        quota TEXT NOT NULL, round_number INTEGER NOT NULL, round_name TEXT DEFAULT 'Round 1',
        opening_rank INTEGER, closing_rank INTEGER NOT NULL,
        seat_type TEXT DEFAULT 'General', data_source TEXT NOT NULL,
        verified_date DATE DEFAULT (DATE('now')), is_verified BOOLEAN DEFAULT 1,
        version INTEGER DEFAULT 1, status TEXT DEFAULT 'published',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_cutoffs_query ON cutoff_records (authority_code, category, quota, closing_rank)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_cutoffs_college ON cutoff_records (college_name, branch_code)`);

    await run(`CREATE TABLE IF NOT EXISTS data_sources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authority_code TEXT NOT NULL, academic_year INTEGER NOT NULL,
        source_name TEXT NOT NULL, source_url TEXT, file_name TEXT,
        record_count INTEGER DEFAULT 0, version INTEGER DEFAULT 1,
        status TEXT DEFAULT 'active', uploaded_by TEXT DEFAULT 'Admin',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS student_predictions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_email TEXT, exam TEXT NOT NULL, rank INTEGER NOT NULL,
        category TEXT NOT NULL, gender TEXT DEFAULT 'Gender-Neutral',
        home_state TEXT NOT NULL, quota TEXT DEFAULT 'AI',
        preferred_branch TEXT, results_count INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS saved_colleges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_email TEXT NOT NULL, college_name TEXT NOT NULL, branch_name TEXT NOT NULL,
        chance_level TEXT, notes TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // 4. SENIOR CONNECT & COUNSELLOR TABLES (PRD §4, §9, §15)
    await run(`CREATE TABLE IF NOT EXISTS seniors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT,
        college_name TEXT NOT NULL, university TEXT, branch TEXT NOT NULL,
        year_of_study TEXT NOT NULL, bio TEXT, expertise TEXT,
        achievements TEXT,
        languages TEXT DEFAULT 'English, Hindi',
        avatar_url TEXT DEFAULT '/images/mentor_hero.jpg',
        session_duration INTEGER DEFAULT 30, session_price INTEGER DEFAULT 99,
        is_verified BOOLEAN DEFAULT 0, rating REAL DEFAULT 4.9,
        review_count INTEGER DEFAULT 0, status TEXT DEFAULT 'active',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS senior_availability (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        senior_id INTEGER NOT NULL, available_date DATE NOT NULL,
        start_time TEXT NOT NULL, end_time TEXT NOT NULL,
        slot_duration INTEGER DEFAULT 30, is_booked BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS senior_bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_code TEXT UNIQUE NOT NULL, senior_id INTEGER NOT NULL,
        student_name TEXT NOT NULL, student_email TEXT NOT NULL, student_phone TEXT NOT NULL,
        student_rank TEXT, student_category TEXT, student_state TEXT,
        topics_to_discuss TEXT NOT NULL, session_date DATE NOT NULL, session_time TEXT NOT NULL,
        duration_minutes INTEGER DEFAULT 30, price INTEGER DEFAULT 99,
        payment_status TEXT DEFAULT 'paid',
        status TEXT DEFAULT 'confirmed', zoom_meeting_id TEXT, zoom_join_url TEXT,
        zoom_passcode TEXT, notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_senior_booking_concurrency ON senior_bookings (senior_id, session_date, session_time)`);

    await run(`CREATE TABLE IF NOT EXISTS zoom_meetings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_id INTEGER, meeting_id TEXT NOT NULL, topic TEXT NOT NULL,
        start_time TEXT, duration INTEGER NOT NULL, join_url TEXT NOT NULL,
        start_url TEXT, password TEXT, status TEXT DEFAULT 'scheduled',
        is_manual BOOLEAN DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (booking_id) REFERENCES senior_bookings(id) ON DELETE CASCADE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS session_feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_id INTEGER, senior_id INTEGER NOT NULL,
        student_name TEXT NOT NULL, student_email TEXT,
        rating INTEGER NOT NULL, feedback_text TEXT,
        is_verified_session BOOLEAN DEFAULT 1,
        moderation_status TEXT DEFAULT 'published',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS counsellor_feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id INTEGER, counsellor_email TEXT NOT NULL,
        student_name TEXT NOT NULL, student_email TEXT NOT NULL,
        rating INTEGER NOT NULL, feedback_text TEXT,
        is_private BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // 4A. PLATFORM FEEDBACK (Authenticated Student & Mentor Feedback)
    await run(`CREATE TABLE IF NOT EXISTS platform_feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        user_role TEXT NOT NULL,
        category TEXT NOT NULL,
        rating INTEGER NOT NULL,
        subject TEXT NOT NULL,
        description TEXT NOT NULL,
        suggestions TEXT DEFAULT '',
        page_or_feature TEXT DEFAULT '',
        submission_fingerprint TEXT,
        status TEXT NOT NULL DEFAULT 'new',
        admin_response TEXT DEFAULT '',
        reviewed_by INTEGER,
        reviewed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
    )`);

    // 4B. MULTI-CRITERIA MENTOR RATINGS & REVIEWS
    await run(`CREATE TABLE IF NOT EXISTS mentor_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER UNIQUE NOT NULL,
        senior_id INTEGER NOT NULL,
        student_name TEXT NOT NULL,
        student_email TEXT NOT NULL,
        overall_rating INTEGER NOT NULL,
        communication_rating INTEGER NOT NULL,
        knowledge_rating INTEGER NOT NULL,
        helpfulness_rating INTEGER NOT NULL,
        review_text TEXT,
        session_date DATE NOT NULL,
        is_verified_session BOOLEAN DEFAULT 1,
        moderation_status TEXT DEFAULT 'published',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE,
        FOREIGN KEY (session_id) REFERENCES senior_bookings(id) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_mentor_reviews_senior ON mentor_reviews (senior_id)`);

    // 5. COUNSELLING SERVICES MARKETPLACE & PURCHASES
    await run(`CREATE TABLE IF NOT EXISTS counselling_services (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        service_code TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        tagline TEXT,
        description TEXT NOT NULL,
        what_is_included TEXT NOT NULL,
        who_should_purchase TEXT NOT NULL,
        expected_deliverables TEXT NOT NULL,
        price INTEGER NOT NULL,
        original_price INTEGER,
        estimated_completion_days INTEGER DEFAULT 3,
        assigned_expert_type TEXT DEFAULT 'Senior Admissions Counsellor',
        is_active BOOLEAN DEFAULT 1,
        display_order INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS service_purchases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT UNIQUE NOT NULL,
        service_id INTEGER NOT NULL,
        student_name TEXT NOT NULL,
        student_email TEXT NOT NULL,
        student_phone TEXT NOT NULL,
        amount_paid INTEGER NOT NULL,
        currency TEXT DEFAULT 'INR',
        payment_status TEXT NOT NULL DEFAULT 'Pending Payment',
        payment_gateway_ref TEXT,
        order_status TEXT NOT NULL DEFAULT 'Request Submitted',
        assigned_counsellor_id INTEGER,
        assigned_counsellor_name TEXT,
        assigned_counsellor_email TEXT,
        intake_submitted BOOLEAN DEFAULT 0,
        deliverables_url TEXT,
        student_notes TEXT,
        internal_admin_notes TEXT,
        completed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (service_id) REFERENCES counselling_services(id)
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_service_purchases_student ON service_purchases (student_email)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_service_purchases_status ON service_purchases (order_status)`);

    // 5A. DEDICATED CHOICE-FILLING CASES & AMBITIOUS/REALISTIC/SAFER RECOMMENDATIONS
    await run(`CREATE TABLE IF NOT EXISTS choice_filling_cases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        purchase_id INTEGER UNIQUE,
        student_name TEXT NOT NULL,
        student_email TEXT NOT NULL,
        student_phone TEXT NOT NULL,
        exam TEXT DEFAULT 'JEE Main',
        rank INTEGER NOT NULL,
        category TEXT DEFAULT 'OPEN',
        home_state TEXT NOT NULL,
        gender TEXT DEFAULT 'Gender-Neutral',
        counselling_authority TEXT DEFAULT 'UPTAC',
        preferred_colleges TEXT,
        preferred_branches TEXT,
        preferred_locations TEXT,
        college_type_pref TEXT DEFAULT 'Government & Autonomous',
        fee_budget TEXT,
        placement_expectation TEXT,
        career_goals TEXT,
        status TEXT DEFAULT 'reviewing',
        assigned_counsellor_name TEXT DEFAULT 'Senior Guidance Team',
        assigned_counsellor_email TEXT,
        disclaimer_accepted BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (purchase_id) REFERENCES service_purchases(id) ON DELETE CASCADE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS choice_filling_recommendations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        case_id INTEGER NOT NULL,
        version INTEGER DEFAULT 1,
        counsellor_summary TEXT NOT NULL,
        total_choices INTEGER DEFAULT 0,
        ambitious_count INTEGER DEFAULT 0,
        realistic_count INTEGER DEFAULT 0,
        safe_count INTEGER DEFAULT 0,
        is_finalized BOOLEAN DEFAULT 0,
        submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (case_id) REFERENCES choice_filling_cases(id) ON DELETE CASCADE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS choice_filling_colleges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        recommendation_id INTEGER NOT NULL,
        priority_order INTEGER NOT NULL,
        college_name TEXT NOT NULL,
        branch_name TEXT NOT NULL,
        category_tier TEXT NOT NULL,
        closing_rank_trend INTEGER,
        why_recommended TEXT NOT NULL,
        placement_highlights TEXT,
        avg_annual_fee TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (recommendation_id) REFERENCES choice_filling_recommendations(id) ON DELETE CASCADE
    )`);

    // 5. CHOICE FILLING, REPORTING & VIDEO REVIEWS
    await run(`CREATE TABLE IF NOT EXISTS choice_filling_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_name TEXT NOT NULL, student_email TEXT NOT NULL, student_phone TEXT NOT NULL,
        exam TEXT DEFAULT 'JEE Main', rank INTEGER NOT NULL, category TEXT DEFAULT 'OPEN',
        home_state TEXT NOT NULL, preferred_branches TEXT, preferred_colleges TEXT,
        preferred_cities TEXT, college_type_pref TEXT DEFAULT 'Government & Autonomous',
        fee_budget TEXT, placement_expectation TEXT, career_goals TEXT,
        status TEXT DEFAULT 'requested',
        assigned_counsellor TEXT DEFAULT 'Senior Guidance Team',
        assigned_counsellor_email TEXT,
        notes TEXT, final_choice_list TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS counselling_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id INTEGER NOT NULL, sender_role TEXT NOT NULL,
        sender_name TEXT NOT NULL, message TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (request_id) REFERENCES choice_filling_requests(id) ON DELETE CASCADE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS college_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        college_name TEXT NOT NULL, category_tag TEXT NOT NULL, title TEXT NOT NULL,
        description TEXT, video_url TEXT NOT NULL,
        poster_url TEXT DEFAULT '/images/insider_campus.jpg',
        duration_mins INTEGER DEFAULT 12, is_premium BOOLEAN DEFAULT 0,
        uploaded_by_senior TEXT, rating REAL DEFAULT 4.9,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_email TEXT UNIQUE NOT NULL, plan_name TEXT NOT NULL DEFAULT 'Senior Insider',
        amount INTEGER DEFAULT 499, status TEXT DEFAULT 'active',
        payment_id INTEGER,
        started_at DATETIME DEFAULT CURRENT_TIMESTAMP, expires_at DATETIME
    )`);

    // Safe column migrations for existing databases
    try { await run('ALTER TABLE subscriptions ADD COLUMN payment_id INTEGER'); } catch (_) { }
    try { await run('ALTER TABLE senior_bookings ADD COLUMN payment_id INTEGER'); } catch (_) { }
    try { await run('ALTER TABLE senior_bookings ADD COLUMN payment_receipt TEXT'); } catch (_) { }

    await run(`CREATE TABLE IF NOT EXISTS reporting_assistance_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_name TEXT NOT NULL, student_email TEXT NOT NULL, student_phone TEXT NOT NULL,
        allotted_college TEXT NOT NULL, allotted_branch TEXT NOT NULL,
        counselling_round TEXT DEFAULT 'Round 1', expected_reporting_date DATE NOT NULL,
        assigned_senior_id INTEGER, assigned_senior_name TEXT DEFAULT 'Pending Assignment',
        assigned_senior_phone TEXT, status TEXT DEFAULT 'pending',
        checklist_provided BOOLEAN DEFAULT 1, notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // 5B. SENIOR EXPERIENCE VIDEOS (Facilities & Campus Experiences)
    await run(`CREATE TABLE IF NOT EXISTS senior_experience_videos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        college_name TEXT NOT NULL,
        senior_id INTEGER,
        senior_name TEXT NOT NULL,
        senior_email TEXT,
        senior_branch TEXT,
        senior_year TEXT,
        senior_avatar TEXT DEFAULT '/images/mentor_hero.jpg',
        category TEXT NOT NULL,
        description TEXT,
        video_url TEXT NOT NULL,
        video_filename TEXT,
        thumbnail_url TEXT DEFAULT '/images/insider_campus.jpg',
        duration TEXT DEFAULT '08:45',
        views INTEGER DEFAULT 0,
        status TEXT DEFAULT 'approved',
        moderation_notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_sev_college ON senior_experience_videos (college_name)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_sev_category ON senior_experience_videos (category)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_sev_status ON senior_experience_videos (status)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_sev_senior ON senior_experience_videos (senior_id)`);

    // 6. HACKATHONS & MODERATION (PRD §10)
    await run(`CREATE TABLE IF NOT EXISTS hackathons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL, organizer TEXT NOT NULL, category TEXT NOT NULL,
        domain TEXT NOT NULL, description TEXT NOT NULL,
        eligibility TEXT DEFAULT 'Open to All College Students',
        participation_type TEXT DEFAULT 'Team (2-4)', mode TEXT DEFAULT 'Online',
        location TEXT DEFAULT 'Pan India', registration_deadline DATE NOT NULL,
        event_start_date DATE, event_end_date DATE,
        prize_money TEXT DEFAULT 'Cash Prizes + Certificates',
        registration_url TEXT NOT NULL, official_website TEXT,
        status TEXT DEFAULT 'Open', is_featured BOOLEAN DEFAULT 0,
        source_type TEXT DEFAULT 'curated', -- 'curated', 'admin', 'submission', 'external'
        verification_status TEXT DEFAULT 'verified', -- 'verified', 'pending_review', 'rejected'
        submitted_by_email TEXT,
        last_verified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        views_count INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS saved_hackathons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_email TEXT NOT NULL, hackathon_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE
    )`);

    // 6B. UNIFIED MULTI-PLATFORM OPPORTUNITIES (Brabble, Unstop, Devfolio, Internshala)
    try {
        const oppCols = await all("PRAGMA table_info(opportunities)");
        const hasOppType = oppCols.some(c => c.name === 'opportunity_type');
        if (oppCols.length > 0 && !hasOppType) {
            await run("ALTER TABLE opportunities RENAME TO opportunities_legacy");
        }
    } catch (_) { }

    await run(`CREATE TABLE IF NOT EXISTS opportunities (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        organiser TEXT,
        organizer TEXT,
        source_platform TEXT NOT NULL, -- 'Brabble', 'Unstop', 'Multi-Platform (Brabble + Unstop)', etc.
        source_ids TEXT, -- JSON: {"brabble":"...","unstop":"..."}
        source_urls TEXT, -- JSON: {"brabble":"...","unstop":"...","canonical":"..."}
        original_registration_url TEXT NOT NULL,
        opportunity_type TEXT NOT NULL DEFAULT 'Hackathon', -- 'Hackathon', 'Coding Competition', 'Case Competition', 'Student Challenge', 'Innovation Challenge'
        registration_status TEXT NOT NULL DEFAULT 'Open', -- 'Open', 'Closing Soon', 'Closed', 'Upcoming'
        registration_start DATETIME,
        registration_deadline DATETIME,
        event_start_date DATETIME,
        event_end_date DATETIME,
        prize_details TEXT,
        prize TEXT,
        prize_amount INTEGER DEFAULT 0,
        eligibility TEXT,
        team_size TEXT,
        participation_fee TEXT DEFAULT 'Free',
        is_free BOOLEAN DEFAULT 1,
        mode TEXT DEFAULT 'Online', -- 'Online', 'Offline', 'Hybrid'
        city TEXT,
        location TEXT,
        category TEXT,
        skills TEXT, -- JSON array of tags or comma-delimited
        views_count INTEGER DEFAULT 0,
        is_featured BOOLEAN DEFAULT 0,
        featured BOOLEAN DEFAULT 0,
        first_discovered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_synced_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        source_metadata TEXT -- Full JSON payload of raw sources for lossless preservation
    )`);
    try {
        await run(`INSERT OR IGNORE INTO opportunities (id, title, organiser, organizer, category, location, city, mode, registration_deadline, prize_details, prize, is_featured, featured, source_platform, original_registration_url, opportunity_type)
            SELECT CAST(id AS TEXT), title, organizer, organizer, category, location, location, mode, registration_deadline, prize, prize, featured, featured, 'Curated', 'https://unstop.com',
            CASE WHEN LOWER(category) LIKE '%hackathon%' THEN 'Hackathon' ELSE 'Competition' END
            FROM opportunities_legacy`);
    } catch (_) { }
    await run(`CREATE INDEX IF NOT EXISTS idx_opp_type ON opportunities (opportunity_type)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_opp_platform ON opportunities (source_platform)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_opp_status ON opportunities (registration_status)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_opp_deadline ON opportunities (registration_deadline)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_opp_mode ON opportunities (mode)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_opp_free ON opportunities (is_free)`);

    await run(`CREATE TABLE IF NOT EXISTS saved_opportunities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_email TEXT NOT NULL,
        opportunity_id TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
        UNIQUE(student_email, opportunity_id)
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_saved_opp_student ON saved_opportunities (student_email)`);

    // 7. DOCUMENTS & PRIVATE STORAGE (PRD §12)
    await run(`CREATE TABLE IF NOT EXISTS documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_email TEXT NOT NULL,
        doc_type TEXT NOT NULL, -- 'marksheet', 'scorecard', 'identity', 'admission', 'other'
        original_name TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        share_with_counsellor BOOLEAN DEFAULT 1,
        status TEXT DEFAULT 'active', -- 'active', 'deleted'
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_documents_student ON documents (student_email, status)`);

    // 8. PAYMENTS, COUPONS & REFERRALS (PRD §13)
    await run(`CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT UNIQUE NOT NULL,
        idempotency_key TEXT UNIQUE,
        gateway TEXT DEFAULT 'mock',
        gateway_payment_id TEXT,
        student_email TEXT NOT NULL,
        item_type TEXT NOT NULL, -- 'senior_session', 'counselling_service', 'premium_videos'
        item_ref_id TEXT,
        gross_amount INTEGER NOT NULL,
        discount_amount INTEGER DEFAULT 0,
        net_amount INTEGER NOT NULL,
        coupon_code TEXT,
        currency TEXT DEFAULT 'INR',
        status TEXT DEFAULT 'created', -- 'created', 'paid', 'failed', 'refunded', 'partially_refunded'
        refund_amount INTEGER DEFAULT 0,
        refund_reason TEXT,
        receipt_number TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS coupons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL,
        description TEXT,
        discount_type TEXT NOT NULL DEFAULT 'percent', -- 'percent', 'flat'
        discount_value INTEGER NOT NULL,
        min_order_amount INTEGER DEFAULT 0,
        max_discount INTEGER,
        usage_limit INTEGER DEFAULT 100,
        used_count INTEGER DEFAULT 0,
        per_user_limit INTEGER DEFAULT 1,
        applicable_item_type TEXT DEFAULT 'all',
        is_automatic BOOLEAN DEFAULT 0,
        valid_until DATE,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS referrals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        referrer_email TEXT NOT NULL,
        referee_email TEXT UNIQUE NOT NULL,
        referral_code TEXT NOT NULL,
        status TEXT DEFAULT 'signed_up', -- 'signed_up', 'qualified', 'rewarded', 'reversed'
        reward_points INTEGER DEFAULT 100,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        qualified_at DATETIME
    )`);

    // 9. NOTIFICATIONS & PREFERENCES (PRD §14)
    await run(`CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_email TEXT NOT NULL,
        category TEXT NOT NULL, -- 'counselling', 'hackathon', 'booking', 'payment', 'account'
        channel TEXT DEFAULT 'in_app', -- 'in_app', 'email', 'sms', 'whatsapp'
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        action_url TEXT,
        is_read BOOLEAN DEFAULT 0,
        delivery_status TEXT DEFAULT 'delivered',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_email, is_read)`);

    await run(`CREATE TABLE IF NOT EXISTS notification_preferences (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_email TEXT UNIQUE NOT NULL,
        in_app_enabled BOOLEAN DEFAULT 1,
        email_enabled BOOLEAN DEFAULT 1,
        sms_enabled BOOLEAN DEFAULT 0,
        whatsapp_enabled BOOLEAN DEFAULT 0,
        counselling_alerts BOOLEAN DEFAULT 1,
        hackathon_alerts BOOLEAN DEFAULT 1,
        promotional_alerts BOOLEAN DEFAULT 1,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // 10. UNIFIED AI INTERACTIONS, PERSISTENT CHAT CONVERSATIONS & FEEDBACK
    await run(`CREATE TABLE IF NOT EXISTS ai_interactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_email TEXT,
        detected_domain TEXT NOT NULL, -- 'counselling', 'hackathon', 'general'
        prompt TEXT NOT NULL,
        response TEXT NOT NULL,
        sources_json TEXT,
        feedback_rating TEXT, -- 'helpful', 'unhelpful', 'reported'
        feedback_comment TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS chat_conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        user_email TEXT,
        session_key TEXT,
        title TEXT DEFAULT 'MyCollegio AI Guidance',
        domain TEXT DEFAULT 'general',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_chat_conv_user ON chat_conversations (user_id, updated_at DESC)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_chat_conv_session ON chat_conversations (session_key, updated_at DESC)`);

    await run(`CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id INTEGER NOT NULL,
        sender TEXT NOT NULL, -- 'user', 'assistant', 'system'
        message TEXT NOT NULL,
        sources_json TEXT,
        model_used TEXT,
        interaction_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_chat_msgs_conv ON chat_messages (conversation_id, created_at ASC)`);

    // 11. CMS & AUDIT LOGS (PRD §16, §17)
    await run(`CREATE TABLE IF NOT EXISTS cms_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT UNIQUE NOT NULL,
        content_type TEXT NOT NULL, -- 'announcement', 'banner', 'blog', 'faq', 'page'
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        status TEXT DEFAULT 'published', -- 'draft', 'pending_approval', 'scheduled', 'published'
        version INTEGER DEFAULT 1,
        author_email TEXT,
        publish_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_id INTEGER,
        actor_email TEXT,
        actor_role TEXT,
        action TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        outcome TEXT DEFAULT 'success',
        metadata TEXT,
        ip_address TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // 12. AUTOMATED DATA INTEGRATION: UNSTOP & OFFICIAL COUNSELLING (PRD §18)
    await run(`CREATE TABLE IF NOT EXISTS external_sources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_key TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL, -- 'hackathons', 'counselling'
        authority_code TEXT, -- 'JoSAA', 'CSAB', 'UPTAC', 'UNSTOP'
        base_url TEXT NOT NULL,
        api_endpoint TEXT,
        source_type TEXT NOT NULL, -- 'official_api', 'public_feed', 'official_portal_extraction', 'mcp_service'
        auth_type TEXT DEFAULT 'none',
        sync_frequency_hours INTEGER DEFAULT 6,
        last_sync_at DATETIME,
        last_successful_sync_at DATETIME,
        sync_status TEXT DEFAULT 'idle', -- 'idle', 'in_progress', 'success', 'error'
        error_message TEXT,
        is_active BOOLEAN DEFAULT 1,
        health_status TEXT DEFAULT 'healthy', -- 'healthy', 'degraded', 'failing'
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS source_sync_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_id INTEGER,
        source_key TEXT NOT NULL,
        sync_type TEXT NOT NULL, -- 'discovery', 'update', 'historical_import', 'health_check'
        status TEXT NOT NULL, -- 'success', 'partial', 'failed'
        items_discovered INTEGER DEFAULT 0,
        items_updated INTEGER DEFAULT 0,
        items_queued_verification INTEGER DEFAULT 0,
        duplicates_skipped INTEGER DEFAULT 0,
        errors_count INTEGER DEFAULT 0,
        log_details TEXT,
        duration_ms INTEGER DEFAULT 0,
        triggered_by TEXT DEFAULT 'scheduled_cron',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_sync_logs_key ON source_sync_logs (source_key, created_at DESC)`);

    await run(`CREATE TABLE IF NOT EXISTS hackathon_source_mappings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        hackathon_id INTEGER NOT NULL,
        source_id INTEGER,
        source_key TEXT NOT NULL,
        external_id TEXT NOT NULL,
        source_url TEXT NOT NULL,
        checksum TEXT,
        raw_payload TEXT,
        last_synced_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(source_key, external_id)
    )`);

    await run(`CREATE TABLE IF NOT EXISTS counselling_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authority_code TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        notice_date DATE NOT NULL,
        category TEXT DEFAULT 'general', -- 'schedule', 'cutoff', 'seat_matrix', 'eligibility', 'revised_notice', 'general'
        is_revised_schedule BOOLEAN DEFAULT 0,
        pdf_url TEXT,
        official_source_url TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        verification_status TEXT DEFAULT 'verified',
        verified_at DATETIME,
        verified_by_email TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_counselling_notices ON counselling_notifications (authority_code, academic_year, notice_date DESC)`);

    await run(`CREATE TABLE IF NOT EXISTS counselling_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authority_code TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        round_number INTEGER DEFAULT 1,
        event_name TEXT NOT NULL,
        start_time DATETIME NOT NULL,
        end_time DATETIME NOT NULL,
        is_revised BOOLEAN DEFAULT 0,
        revision_notes TEXT,
        official_source_url TEXT NOT NULL,
        verification_status TEXT DEFAULT 'verified',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS counselling_seat_matrices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authority_code TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        college_name TEXT NOT NULL,
        branch_name TEXT NOT NULL,
        category TEXT DEFAULT 'OPEN',
        quota TEXT DEFAULT 'AI',
        seat_capacity INTEGER NOT NULL,
        vacant_seats INTEGER DEFAULT 0,
        round_number INTEGER DEFAULT 1,
        official_source_url TEXT NOT NULL,
        verification_status TEXT DEFAULT 'verified',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS data_verification_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_type TEXT NOT NULL, -- 'hackathon', 'counselling_notice', 'counselling_schedule', 'counselling_cutoff', 'seat_matrix'
        source_key TEXT NOT NULL,
        external_id TEXT,
        title TEXT NOT NULL,
        extracted_data TEXT NOT NULL,
        original_source_url TEXT NOT NULL,
        confidence_score REAL DEFAULT 0.90,
        uncertainty_reason TEXT,
        status TEXT DEFAULT 'pending', -- 'pending', 'approved', 'rejected', 'edited_and_approved'
        reviewed_by_email TEXT,
        admin_notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        reviewed_at DATETIME
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_verif_queue ON data_verification_queue (status, entity_type)`);

    // 8. NATIONAL AND STATE-LEVEL ADMISSIONS & EXAMINATIONS ARCHITECTURE
    await run(`CREATE TABLE IF NOT EXISTS entrance_exams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam_code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        conducting_body TEXT NOT NULL,
        category TEXT NOT NULL, -- 'Engineering', 'Medical', 'University UG', 'University PG'
        level TEXT NOT NULL DEFAULT 'National', -- 'National', 'State', 'University'
        official_website TEXT NOT NULL,
        description TEXT,
        frequency TEXT,
        mode TEXT,
        scoring_system TEXT,
        qualifying_criteria TEXT,
        participating_institutions_count INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_entrance_exams_cat ON entrance_exams (category, level)`);

    await run(`CREATE TABLE IF NOT EXISTS exam_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam_code TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        notice_date DATE NOT NULL,
        category TEXT DEFAULT 'general', -- 'registration', 'admit_card', 'answer_key', 'result', 'eligibility', 'bulletin', 'general'
        pdf_url TEXT,
        official_source_url TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (exam_code) REFERENCES entrance_exams(exam_code) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_exam_notices ON exam_notifications (exam_code, academic_year, notice_date DESC)`);

    await run(`CREATE TABLE IF NOT EXISTS exam_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam_code TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        session_name TEXT DEFAULT 'Session 1',
        event_name TEXT NOT NULL,
        start_date DATETIME NOT NULL,
        end_date DATETIME NOT NULL,
        is_revised BOOLEAN DEFAULT 0,
        revision_notes TEXT,
        official_source_url TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (exam_code) REFERENCES entrance_exams(exam_code) ON DELETE CASCADE
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_exam_schedules ON exam_schedules (exam_code, academic_year)`);

    await run(`CREATE TABLE IF NOT EXISTS exam_results_information (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam_code TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        session_name TEXT,
        announcement_date DATE,
        total_candidates INTEGER,
        cutoffs_json TEXT,
        rank_system_details TEXT,
        scorecard_portal_url TEXT,
        official_source_url TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (exam_code) REFERENCES entrance_exams(exam_code) ON DELETE CASCADE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS counselling_processes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authority_code TEXT NOT NULL,
        process_code TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        stream TEXT NOT NULL, -- 'Engineering', 'Medical', 'University'
        quota_type TEXT NOT NULL, -- 'All India Quota (15%)', 'State Quota (85%)', 'Central/Deemed Universities', 'Institutional Quota'
        exam_codes TEXT NOT NULL, -- JSON array e.g. ["JEE_MAIN"], ["NEET_UG"]
        rounds_count INTEGER DEFAULT 6,
        choice_filling_rules TEXT,
        seat_allotment_rules TEXT,
        reporting_rules TEXT,
        stray_vacancy_rules TEXT,
        official_portal_url TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_counselling_proc ON counselling_processes (authority_code, stream)`);

    await run(`CREATE TABLE IF NOT EXISTS participating_institutions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authority_code TEXT NOT NULL,
        institution_name TEXT NOT NULL,
        institution_type TEXT NOT NULL, -- 'IIT', 'NIT', 'IIIT', 'GFTI', 'Govt Medical College', 'Private Medical College', 'Central University', 'State Govt Autonomous'
        state TEXT NOT NULL,
        city TEXT,
        official_website TEXT,
        intake_capacity INTEGER DEFAULT 0,
        nirf_rank INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_part_inst ON participating_institutions (authority_code, state, institution_type)`);

    await run(`CREATE TABLE IF NOT EXISTS admission_courses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stream TEXT NOT NULL, -- 'Engineering', 'Medical', 'University'
        course_code TEXT UNIQUE NOT NULL,
        course_name TEXT NOT NULL,
        duration_years REAL NOT NULL DEFAULT 4,
        degree_type TEXT NOT NULL, -- 'Undergraduate', 'Postgraduate', 'Integrated'
        eligibility_summary TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS counselling_cutoffs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authority_code TEXT NOT NULL,
        exam_code TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        round_number INTEGER NOT NULL,
        institution_name TEXT NOT NULL,
        course_name TEXT NOT NULL,
        quota TEXT NOT NULL DEFAULT 'AI', -- 'AI', 'HS', 'OS', 'State Quota 85%', 'AIQ 15%'
        category TEXT NOT NULL DEFAULT 'OPEN', -- 'OPEN', 'EWS', 'OBC-NCL', 'SC', 'ST', 'PwD'
        opening_rank INTEGER,
        closing_rank INTEGER NOT NULL,
        seat_pool TEXT DEFAULT 'Gender-Neutral',
        official_source_url TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_counselling_cutoffs ON counselling_cutoffs (authority_code, academic_year, round_number, quota, category)`);

    await run(`CREATE TABLE IF NOT EXISTS university_admissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        university_code TEXT UNIQUE NOT NULL,
        university_name TEXT NOT NULL,
        state TEXT NOT NULL,
        university_type TEXT NOT NULL, -- 'Central University', 'State University', 'Deemed University', 'Private University'
        official_website TEXT NOT NULL,
        admission_portal_url TEXT NOT NULL,
        cuet_mode TEXT NOT NULL DEFAULT 'CUET UG',
        courses_offered_json TEXT,
        cuet_subject_requirements_json TEXT,
        eligibility_criteria TEXT,
        application_deadline DATETIME,
        merit_list_status TEXT DEFAULT 'Upcoming',
        counselling_mode TEXT DEFAULT 'Decentralized University Portal',
        fee_structure_summary TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_univ_adm ON university_admissions (state, university_type)`);

    await run(`CREATE TABLE IF NOT EXISTS official_documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_type TEXT NOT NULL, -- 'exam_bulletin', 'counselling_rules', 'syllabus', 'seat_matrix_pdf', 'cutoff_pdf', 'brochure'
        entity_code TEXT NOT NULL, -- e.g. 'JEE_MAIN', 'JOSAA', 'NEET_UG', 'MCC', 'DU_CSAS'
        title TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        original_document_url TEXT NOT NULL,
        checksum TEXT,
        file_size_bytes INTEGER,
        published_date DATE,
        retrieved_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_off_docs ON official_documents (entity_type, entity_code, academic_year)`);

    // 7. OFFICIAL IMPORTANT ANNOUNCEMENTS & HISTORICAL CUTOFF PIPELINE TABLES
    await run(`CREATE TABLE IF NOT EXISTS official_announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_key TEXT NOT NULL,
        source_name TEXT NOT NULL,
        authority_code TEXT NOT NULL,
        exam_or_counselling TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        announcement_category TEXT NOT NULL DEFAULT 'Engineering Counselling',
        is_important BOOLEAN DEFAULT 1,
        is_urgent_deadline BOOLEAN DEFAULT 0,
        published_date DATE,
        deadline_date DATE,
        official_source_url TEXT NOT NULL,
        checksum TEXT NOT NULL,
        verification_status TEXT NOT NULL DEFAULT 'verified', -- 'verified', 'unverified_fallback'
        source_health TEXT DEFAULT 'online',
        is_expired BOOLEAN DEFAULT 0,
        last_verified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_ann_cat_date ON official_announcements (is_expired, announcement_category, published_date DESC)`);
    await run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_ann_unique_src ON official_announcements (authority_code, official_source_url, title)`);

    await run(`CREATE TABLE IF NOT EXISTS cutoff_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        description TEXT
    )`);

    await run(`CREATE TABLE IF NOT EXISTS cutoff_rounds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authority_code TEXT NOT NULL,
        academic_year INTEGER NOT NULL,
        round_number INTEGER NOT NULL,
        round_name TEXT NOT NULL,
        UNIQUE(authority_code, academic_year, round_number)
    )`);

    await run(`CREATE TABLE IF NOT EXISTS college_fees (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        college_id INTEGER,
        college_name TEXT UNIQUE NOT NULL,
        annual_tuition_fees INTEGER,
        hostel_fees INTEGER,
        total_course_fees INTEGER,
        currency TEXT DEFAULT 'INR',
        scholarship_info TEXT,
        source_url TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL
    )`);

    await run(`CREATE TABLE IF NOT EXISTS college_rankings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        college_id INTEGER,
        college_name TEXT NOT NULL,
        ranking_body TEXT DEFAULT 'NIRF',
        academic_year INTEGER DEFAULT 2025,
        nirf_rank INTEGER,
        accreditation TEXT,
        avg_package_lpa REAL,
        highest_package_lpa REAL,
        placement_summary TEXT,
        source_url TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(college_name, ranking_body, academic_year),
        FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL
    )`);

    await run(`CREATE TABLE IF NOT EXISTS cutoff_import_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        import_date DATETIME DEFAULT CURRENT_TIMESTAMP,
        source_name TEXT NOT NULL,
        source_url TEXT,
        examination TEXT NOT NULL,
        academic_year INTEGER,
        total_records INTEGER DEFAULT 0,
        successful_records INTEGER DEFAULT 0,
        failed_records INTEGER DEFAULT 0,
        duplicate_records INTEGER DEFAULT 0,
        verification_status TEXT DEFAULT 'verified',
        notes TEXT,
        triggered_by TEXT DEFAULT 'system_seed',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_cutoff_import_logs_date ON cutoff_import_logs (created_at DESC)`);

    // 8. PERSISTENT HACKATHONS & COMPETITIONS API CACHE (Brabble.ai + API.sh, 12-Hour Sync Control)
    await run(`CREATE TABLE IF NOT EXISTS hackathons_competitions_cache (
        id TEXT PRIMARY KEY,
        source_api_name TEXT NOT NULL, -- 'brabble' | 'apish' | 'unstop_public'
        original_api_record_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        registration_link TEXT,
        event_website TEXT,
        registration_start_date DATETIME,
        registration_deadline DATETIME,
        event_start_date DATETIME,
        event_end_date DATETIME,
        organization_name TEXT,
        eligibility_criteria TEXT,
        prize_information TEXT,
        category TEXT,
        mode TEXT DEFAULT 'Online',
        location TEXT,
        raw_response_json TEXT NOT NULL,
        first_fetched_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        data_expiry_time DATETIME,
        is_active BOOLEAN DEFAULT 1,
        UNIQUE(source_api_name, original_api_record_id)
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_hcc_source_active ON hackathons_competitions_cache (source_api_name, is_active)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_hcc_deadline ON hackathons_competitions_cache (registration_deadline)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_hcc_expiry ON hackathons_competitions_cache (data_expiry_time)`);

    await run(`CREATE TABLE IF NOT EXISTS provider_sync_state (
        provider_key TEXT PRIMARY KEY, -- 'brabble' | 'apish'
        display_name TEXT NOT NULL,
        last_successful_sync_at TEXT, -- ISO-8601 UTC timestamp
        next_eligible_sync_at TEXT,   -- ISO-8601 UTC (last_successful_sync_at + 12h)
        last_attempt_at TEXT,
        last_result TEXT DEFAULT 'never_run', -- 'success' | 'failed' | 'in_progress' | 'never_run'
        last_error TEXT,
        total_api_requests INTEGER DEFAULT 0,
        failed_attempts INTEGER DEFAULT 0,
        consecutive_failures INTEGER DEFAULT 0,
        retry_after_at TEXT,
        total_cached_records INTEGER DEFAULT 0,
        last_new_count INTEGER DEFAULT 0,
        last_updated_count INTEGER DEFAULT 0,
        last_expired_count INTEGER DEFAULT 0,
        lock_owner TEXT,
        lock_acquired_at TEXT,
        lock_expires_at TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS opportunity_expiry_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        record_id TEXT NOT NULL,
        source_table TEXT NOT NULL,
        title TEXT NOT NULL,
        provider TEXT,
        registration_deadline TEXT NOT NULL,
        grace_period_expired_at TEXT NOT NULL,
        deleted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        sync_run_id TEXT,
        reason TEXT DEFAULT 'deadline_passed_48h'
    )`);
    await run(`CREATE INDEX IF NOT EXISTS idx_opp_expiry_audit_record ON opportunity_expiry_audit_logs (record_id, source_table)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_opp_expiry_audit_deleted ON opportunity_expiry_audit_logs (deleted_at)`);

    // Safe column migrations for existing DBs
    await ensureColumns('users', [
        ['password_hash', 'TEXT'],
        ['email_verified', 'BOOLEAN DEFAULT 0'],
        ['verification_token_hash', 'TEXT'],
        ['verification_expires_at', 'DATETIME'],
        ['reset_token_hash', 'TEXT'],
        ['reset_expires_at', 'DATETIME'],
        ['last_login_at', 'DATETIME'],
        ['username', 'TEXT'],
        ['student_id', 'TEXT'],
        ['mentor_id', 'TEXT'],
        ['failed_login_attempts', 'INTEGER DEFAULT 0'],
        ['locked_until', 'DATETIME'],
        ['two_factor_enabled', 'BOOLEAN DEFAULT 0'],
        ['approval_status', "TEXT DEFAULT 'approved'"],
        ['assigned_mentor_id', 'INTEGER']
    ]);
    await ensureColumns('student_profiles', [
        ['dream_college', "TEXT DEFAULT ''"]
    ]);
    await ensureColumns('seniors', [
        ['user_id', 'INTEGER'],
        ['mentor_code', 'TEXT']
    ]);
    await ensureColumns('counselling_services', [
        ['usps', 'TEXT'],
        ['session_info', 'TEXT'],
        ['support_duration', 'TEXT']
    ]);
    await ensureColumns('user_sessions', [
        ['last_activity_at', 'DATETIME'],
        ['remember_me', 'BOOLEAN DEFAULT 0'],
        ['csrf_token_hash', 'TEXT']
    ]);
    await run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_uniq ON users (username) WHERE username IS NOT NULL`);
    await run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_student_id_uniq ON users (student_id) WHERE student_id IS NOT NULL`);
    await run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_mentor_id_uniq ON users (mentor_id) WHERE mentor_id IS NOT NULL`);
    await ensureColumns('opportunities', [
        ['competition_type', 'TEXT'],
        ['official_website', 'TEXT'],
        ['banner_image', 'TEXT'],
        ['event_date', 'DATETIME'],
        ['prize_pool', 'TEXT'],
        ['source_name', 'TEXT'],
        ['source_url', 'TEXT'],
        ['created_at', 'DATETIME'],
        ['updated_at', 'DATETIME'],
        ['last_verified_at', 'DATETIME'],
        ['is_active', 'BOOLEAN DEFAULT 1'],
        ['data_quality_flag', 'TEXT']
    ]);
    await run(`CREATE INDEX IF NOT EXISTS idx_opp_active_deadline ON opportunities (is_active, registration_deadline)`);
    await run(`CREATE INDEX IF NOT EXISTS idx_opp_type_cat ON opportunities (opportunity_type, category)`);
    await ensureColumns('colleges', [
        ['short_name', 'TEXT'], ['code', 'TEXT'], ['university', 'TEXT'], ['city', 'TEXT'],
        ['college_type', "TEXT DEFAULT 'State Govt Autonomous'"], ['nirf_rank', 'INTEGER'],
        ['website', 'TEXT'], ['logo_url', 'TEXT'], ['rating', 'REAL DEFAULT 4.5'],
        ['campus_video_url', 'TEXT'], ['placement_video_url', 'TEXT'], ['hostel_video_url', 'TEXT']
    ]);
    await ensureColumns('hackathons', [
        ['source_type', "TEXT DEFAULT 'curated'"],
        ['verification_status', "TEXT DEFAULT 'verified'"],
        ['submitted_by_email', 'TEXT'],
        ['last_verified_at', 'DATETIME'],
        ['external_id', 'TEXT'],
        ['source_key', "TEXT DEFAULT 'curated'"],
        ['prize_pool', 'TEXT'],
        ['rewards', 'TEXT'],
        ['team_size', 'TEXT'],
        ['registration_fee', "TEXT DEFAULT 'Free'"],
        ['skills_categories', 'TEXT'],
        ['problem_statements', 'TEXT'],
        ['source_url', 'TEXT'],
        ['banner_url', 'TEXT'],
        ['thumbnail_url', 'TEXT'],
        ['last_updated_date', 'DATETIME']
    ]);
    await ensureColumns('choice_filling_requests', [
        ['assigned_counsellor_email', 'TEXT']
    ]);
    await ensureColumns('cutoff_records', [
        ['status', "TEXT DEFAULT 'published'"],
        ['version', 'INTEGER DEFAULT 1'],
        ['institute_id', 'TEXT'],
        ['exam_type', "TEXT DEFAULT 'JEE Main'"],
        ['exam_code', "TEXT DEFAULT 'JEE_MAIN'"],
        ['course_name', 'TEXT'],
        ['degree_type', "TEXT DEFAULT 'B.Tech'"],
        ['city', 'TEXT'],
        ['state', 'TEXT'],
        ['college_type', 'TEXT'],
        ['opening_score', 'REAL'],
        ['closing_score', 'REAL'],
        ['closing_percentile', 'REAL'],
        ['seat_availability', 'INTEGER'],
        ['allotment_status', 'TEXT'],
        ['source_attribution', 'TEXT'],
        ['source_url', "TEXT DEFAULT 'https://josaa.nic.in'"],
        ['confidence_level', "TEXT DEFAULT 'Verified Historical'"],
        ['annual_tuition_fees', 'INTEGER'],
        ['hostel_fees', 'INTEGER'],
        ['total_course_fees', 'INTEGER'],
        ['avg_package_lpa', 'REAL'],
        ['highest_package_lpa', 'REAL'],
        ['nirf_rank', 'INTEGER'],
        ['accreditation', 'TEXT']
    ]);
    await run(`CREATE INDEX IF NOT EXISTS idx_cutoffs_exam_year ON cutoff_records (exam_code, academic_year, authority_code, category)`);
    await ensureColumns('data_sources', [
        ['status', "TEXT DEFAULT 'active'"],
        ['version', 'INTEGER DEFAULT 1']
    ]);
    await ensureColumns('external_sources', [
        ['module', "TEXT DEFAULT 'counselling'"],
        ['integration_type', "TEXT DEFAULT 'official_portal'"],
        ['sync_frequency_minutes', 'INTEGER DEFAULT 360'],
        ['last_synced_at', 'DATETIME'],
        ['last_sync_status', "TEXT DEFAULT 'idle'"],
        ['total_items_discovered', 'INTEGER DEFAULT 0'],
        ['total_items_updated', 'INTEGER DEFAULT 0'],
        ['config', 'TEXT']
    ]);
    await ensureColumns('counselling_authorities', [
        ['state', "TEXT DEFAULT 'Central'"],
        ['stream', "TEXT DEFAULT 'Engineering'"],
        ['level', "TEXT DEFAULT 'National'"],
        ['quota_scope', "TEXT DEFAULT 'All India'"],
        ['exam_codes', 'TEXT'],
        ['participating_inst_count', 'INTEGER DEFAULT 0'],
        ['contact_helpline', 'TEXT']
    ]);
    await ensureColumns('counselling_notifications', [
        ['exam_code', 'TEXT'],
        ['state', 'TEXT'],
        ['stream', "TEXT DEFAULT 'Engineering'"]
    ]);
    await ensureColumns('counselling_schedules', [
        ['exam_code', 'TEXT'],
        ['state', 'TEXT'],
        ['stream', "TEXT DEFAULT 'Engineering'"],
        ['process_code', 'TEXT']
    ]);
    await ensureColumns('counselling_seat_matrices', [
        ['exam_code', 'TEXT'],
        ['state', 'TEXT'],
        ['course_code', 'TEXT']
    ]);
    await run("UPDATE cutoff_records SET status = 'published' WHERE status IS NULL OR status = ''");

    if (shouldRunStartupSeed()) {
        await seedDatabase();
    } else {
        console.log('[Seed] Skipping automatic startup seeding (set RUN_STARTUP_SEED=true or run `npm run seed` to seed explicitly).');
    }
}

async function seedDatabase() {
    // Seed RBAC Roles & Permissions
    const roleCount = await get('SELECT COUNT(*) as count FROM roles');
    if (!roleCount || roleCount.count === 0) {
        const defaultRoles = [
            ['student', 'Student', 'Registered college aspirant/student with access to predictor, counselling & competitions'],
            ['senior', 'Mentor', 'Approved senior mentor with access to mentorship availability, bookings, and campus experience uploads'],
            ['counsellor', 'Counsellor', 'Certified admissions specialist managing choice-filling desks'],
            ['admin', 'Administrator', 'Platform administrator managing users, mentor approvals, cutoffs, and security logs'],
            ['super_admin', 'Super Administrator', 'Full platform owner with role and security governance access']
        ];
        for (const r of defaultRoles) {
            await run('INSERT OR IGNORE INTO roles (code, display_name, description) VALUES (?, ?, ?)', r);
        }
        const defaultPerms = [
            ['student:dashboard', 'Access student dashboard, shortlist, and bookings'],
            ['mentor:dashboard', 'Access mentor dashboard, slots, and videos'],
            ['admin:users', 'Manage users, statuses, roles, and login logs'],
            ['admin:mentors', 'Approve or reject mentor registration requests'],
            ['admin:platform', 'Manage cutoffs, competitions, sync jobs, and monitoring']
        ];
        for (const p of defaultPerms) {
            await run('INSERT OR IGNORE INTO permissions (code, description) VALUES (?, ?)', p);
        }
        const grants = [
            ['student', 'student:dashboard'],
            ['senior', 'student:dashboard'],
            ['senior', 'mentor:dashboard'],
            ['admin', 'admin:users'],
            ['admin', 'admin:mentors'],
            ['admin', 'admin:platform'],
            ['super_admin', 'admin:users'],
            ['super_admin', 'admin:mentors'],
            ['super_admin', 'admin:platform']
        ];
        for (const g of grants) {
            await run('INSERT OR IGNORE INTO role_permissions (role_code, permission_code) VALUES (?, ?)', g);
        }
    }

    // Seed Users (4 RBAC Roles)
    const userCount = await get('SELECT COUNT(*) as count FROM users');
    if (userCount && userCount.count === 0) {
        const seedUsers = [
            ['Aarav Sharma', 'student@mycollegio.in', '+919876500000', 'student', 'Uttar Pradesh', 'JEE Main', 45000, 'OPEN', 'MC-STU-101', 150],
            ['Rahul Sharma', 'rahul.sharma@ietlucknow.ac.in', '+919876543210', 'senior', 'Uttar Pradesh', 'JEE Main', 32000, 'OPEN', 'MC-SEN-201', 300],
            ['Dr. Meera Verma', 'counsellor@mycollegio.in', '+919876500002', 'counsellor', 'Uttar Pradesh', null, null, 'OPEN', 'MC-CNS-301', 0],
            ['Platform Admin', 'admin@mycollegio.in', '+919876500009', 'admin', 'Uttar Pradesh', null, null, 'OPEN', 'MC-ADM-999', 0]
        ];
        for (const u of seedUsers) {
            await run(
                `INSERT OR IGNORE INTO users (name, email, phone, role, home_state, exam, rank, category, referral_code, reward_points, profile_completion, email_verified, approval_status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 75, 1, 'approved')`,
                u
            );
        }
    }

    // Seed Authorities
    const authCount = await get('SELECT COUNT(*) as count FROM counselling_authorities');
    if (authCount && authCount.count === 0) {
        for (const a of authorities) {
            await run('INSERT INTO counselling_authorities (code, name, description, official_website) VALUES (?, ?, ?, ?)',
                [a.code, a.name, a.description, a.website]);
        }
    }

    // Seed Colleges
    const colCount = await get('SELECT COUNT(*) as count FROM colleges WHERE college_type IS NOT NULL');
    if (colCount && colCount.count <= 8) {
        for (const c of collegesData) {
            await run(
                `INSERT OR REPLACE INTO colleges (name, short_name, code, university, state, city, college_type, nirf_rank, website, logo_url, rating, chance, insider, campus_video_url, placement_video_url, hostel_video_url)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'high', true, ?, ?, ?)`,
                [c.name, c.short_name, c.code, c.university, c.state, c.city, c.college_type, c.nirf_rank, c.website, c.logo_url, c.rating, c.campus_video_url, c.placement_video_url, c.hostel_video_url]
            );
        }
    }

    // Seed Branches
    const brCount = await get('SELECT COUNT(*) as count FROM branches');
    if (brCount && brCount.count === 0) {
        for (const b of branchesData) {
            await run('INSERT INTO branches (code, name) VALUES (?, ?)', [b.code, b.name]);
        }
    }

    // Seed Cutoffs
    const cutCount = await get('SELECT COUNT(*) as count FROM cutoff_records');
    if (cutCount && cutCount.count === 0) {
        const records = buildCutoffRecords();
        for (const r of records) {
            await run(
                `INSERT INTO cutoff_records (authority_code, academic_year, college_name, branch_code, branch_name, category, gender_pool, quota, round_number, round_name, opening_rank, closing_rank, data_source)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [r.authority, r.year, r.college, r.branch_code, r.branch_name, r.category, r.gender, r.quota, r.round, r.round_name, r.or, r.cr, r.source]
            );
        }
        await run(`INSERT INTO data_sources (authority_code, academic_year, source_name, source_url, file_name, record_count, status)
                   VALUES ('JoSAA', 2024, 'Official JoSAA Opening and Closing Rank Dataset', 'https://josaa.nic.in', 'josaa_round6_2024.csv', 80, 'active')`);
        await run(`INSERT INTO data_sources (authority_code, academic_year, source_name, source_url, file_name, record_count, status)
                   VALUES ('UPTAC', 2024, 'Official UPTAC State Counselling Allotment List', 'https://uptac.admissions.nic.in', 'uptac_cutoffs_2024.csv', 120, 'active')`);
    }

    // Seed Seniors & Slots
    const senCount = await get('SELECT COUNT(*) as count FROM seniors');
    if (senCount && Number(senCount.count) === 0) {
        for (const s of verifiedSeniors) {
            await run(
                `INSERT INTO seniors (name, email, phone, college_name, university, branch, year_of_study, bio, expertise, languages, avatar_url, session_duration, session_price, is_verified, rating, review_count)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [s.name, s.email, s.phone, s.college_name, s.university, s.branch, s.year_of_study, s.bio, s.expertise, s.languages, s.avatar_url, s.session_duration, s.session_price, Boolean(s.is_verified), s.rating, s.review_count]
            );
        }
        const seniors = await all('SELECT id FROM seniors');
        const slotTimes = [
            { start: '10:00 AM', end: '10:30 AM' },
            { start: '11:30 AM', end: '12:00 PM' },
            { start: '03:00 PM', end: '03:30 PM' },
            { start: '05:00 PM', end: '05:30 PM' }
        ];
        const today = new Date();
        for (let i = 1; i <= 7; i++) {
            const nextDay = new Date(today);
            nextDay.setDate(today.getDate() + i);
            const dateStr = nextDay.toISOString().split('T')[0];
            for (const s of seniors) {
                for (const st of slotTimes) {
                    await run('INSERT INTO senior_availability (senior_id, available_date, start_time, end_time, slot_duration, is_booked) VALUES (?, ?, ?, ?, 30, (1 = 0))',
                        [s.id, dateStr, st.start, st.end]);
                }
            }
        }
    }

    // Seed Hackathons
    const hackCount = await get('SELECT COUNT(*) as count FROM hackathons');
    if (hackCount && Number(hackCount.count) === 0) {
        for (const h of hackathonsData) {
            await run(
                `INSERT INTO hackathons (title, organizer, category, domain, description, eligibility, participation_type, mode, location, registration_deadline, event_start_date, event_end_date, prize_money, registration_url, official_website, status, is_featured, source_type, verification_status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'curated', 'verified')`,
                [h.title, h.organizer, h.category, h.domain, h.description, h.eligibility, h.participation_type, h.mode, h.location, h.registration_deadline, h.event_start_date, h.event_end_date, h.prize_money, h.registration_url, h.official_website, h.status, Boolean(h.is_featured)]
            );
        }
    }

    // Seed College Reviews
    const revCount = await get('SELECT COUNT(*) as count FROM college_reviews');
    if (revCount && Number(revCount.count) === 0) {
        for (const r of collegeReviewsData) {
            await run(
                `INSERT INTO college_reviews (college_name, category_tag, title, description, video_url, poster_url, duration_mins, is_premium, uploaded_by_senior, rating)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [r.college_name, r.category_tag, r.title, r.description, r.video_url, r.poster_url, r.duration_mins, Boolean(r.is_premium), r.uploaded_by_senior, r.rating]
            );
        }
    }

    // Seed Senior Experience Videos (Campus Experiences & Facility Walkthroughs)
    const expVidCount = await get('SELECT COUNT(*) as count FROM senior_experience_videos');
    if (expVidCount && Number(expVidCount.count) === 0) {
        const seedExperienceVideos = [
            {
                title: 'IIT Kanpur: Hall 1 to Hall 12 Hostel Reality, Room Tour & Mess Food',
                college_name: 'Indian Institute of Technology Kanpur (IIT Kanpur)',
                senior_id: 1,
                senior_name: 'Rahul Sharma',
                senior_email: 'rahul.sharma@ietlucknow.ac.in',
                senior_branch: 'Computer Science and Engineering',
                senior_year: '3rd Year',
                senior_avatar: '/images/guided_boy.jpg',
                category: 'Hostel Facilities & Accommodation',
                description: 'Unfiltered ground walk-through of IIT Kanpur Hall of Residence. Room size, single vs double occupancy, Wi-Fi speeds, washing machines, nighttime canteen, and mess hygiene truth.',
                video_url: '',
                thumbnail_url: '/images/insider_hostel.jpg',
                duration: '11:20',
                views: 1420,
                status: 'approved'
            },
            {
                title: 'IIT Kanpur: Academic Area, PK Kelkar Library & Airstrip Campus Tour',
                college_name: 'Indian Institute of Technology Kanpur (IIT Kanpur)',
                senior_id: 9,
                senior_name: 'Harsh Dubey',
                senior_email: 'harsh.dubey@mycollegio.in',
                senior_branch: 'Computer Science and Engineering',
                senior_year: 'Alumnus & Mentor',
                senior_avatar: '/images/founder.jpg',
                category: 'Campus Infrastructure & Facilities',
                description: 'Detailed walk across the lush 1055-acre campus of IITK. Covers lecture hall complex (LHC), open air theatre, 24/7 PK Kelkar Library, and student activity center.',
                video_url: '',
                thumbnail_url: '/images/insider_campus.jpg',
                duration: '14:45',
                views: 2890,
                status: 'approved'
            },
            {
                title: 'IIT Kanpur: Day 1 HFT & Big Tech Placements Preparation Breakdown',
                college_name: 'Indian Institute of Technology Kanpur (IIT Kanpur)',
                senior_id: 4,
                senior_name: 'Sneha Gupta',
                senior_email: 'sneha.gupta@hbtu.ac.in',
                senior_branch: 'Computer Science and Engineering',
                senior_year: 'Final Year',
                senior_avatar: '/images/guided_girl.jpg',
                category: 'Placement & Internship Experiences',
                description: 'How seniors prepare for quantitative finance (HFT) and Tier-1 product companies. Shortlisting criteria, CPI cutoffs, coding test rounds, and mock interview tips.',
                video_url: '',
                thumbnail_url: '/images/insider_placements.jpg',
                duration: '18:10',
                views: 3120,
                status: 'approved'
            },
            {
                title: 'IET Lucknow: Central Grounds, Main Academic Block & Branch Labs',
                college_name: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
                senior_id: 1,
                senior_name: 'Rahul Sharma',
                senior_email: 'rahul.sharma@ietlucknow.ac.in',
                senior_branch: 'Computer Science and Engineering',
                senior_year: '3rd Year',
                senior_avatar: '/images/mentor_hero.jpg',
                category: 'Library & Laboratories',
                description: 'Hands-on look at IET Lucknow computer labs, electronics research labs, IoT center, and central university library resource sections.',
                video_url: '',
                thumbnail_url: '/images/insider_labs.jpg',
                duration: '12:35',
                views: 1850,
                status: 'approved'
            },
            {
                title: 'IET Lucknow: Raman & Bhabha Hostels Room Truth & Curfew Rules',
                college_name: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
                senior_id: 1,
                senior_name: 'Rahul Sharma',
                senior_email: 'rahul.sharma@ietlucknow.ac.in',
                senior_branch: 'Computer Science and Engineering',
                senior_year: '3rd Year',
                senior_avatar: '/images/mentor_hero.jpg',
                category: 'Hostel Facilities & Accommodation',
                description: 'Honest hostel walk-through: 1st year triple-sharing allotment vs final year singles, water coolers, washrooms cleanliness, and warden curfew enforcement.',
                video_url: '',
                thumbnail_url: '/images/insider_hostel.jpg',
                duration: '10:40',
                views: 2410,
                status: 'approved'
            },
            {
                title: 'IET Lucknow: Nescafe Point, Night Canteen & Student Mess Review',
                college_name: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
                senior_id: 1,
                senior_name: 'Rahul Sharma',
                senior_email: 'rahul.sharma@ietlucknow.ac.in',
                senior_branch: 'Computer Science and Engineering',
                senior_year: '3rd Year',
                senior_avatar: '/images/mentor_hero.jpg',
                category: 'Canteen & Food Facilities',
                description: 'Reviewing breakfast, lunch, and dinner menus at hostel messes. Plus late-night snacks at the campus Nescafe and Maggi joints during exams.',
                video_url: '',
                thumbnail_url: '/images/insider_mess.jpg',
                duration: '09:15',
                views: 1620,
                status: 'approved'
            },
            {
                title: 'IET Lucknow: Lecture Hall Complex, Smart Classrooms & Teaching Methods',
                college_name: 'Institute of Engineering and Technology Lucknow (IET Lucknow)',
                senior_id: 1,
                senior_name: 'Rahul Sharma',
                senior_email: 'rahul.sharma@ietlucknow.ac.in',
                senior_branch: 'Computer Science and Engineering',
                senior_year: '3rd Year',
                senior_avatar: '/images/mentor_hero.jpg',
                category: 'Classrooms & Academic Facilities',
                description: 'Detailed look at modern LHC smart screens, projector systems, acoustics, professor interaction, and assignment workflows.',
                video_url: '',
                thumbnail_url: '/images/insider_academics.jpg',
                duration: '09:40',
                views: 1470,
                status: 'approved'
            },
            {
                title: 'KNIT Sultanpur: Gargi Girls Hostel Security, In-time & Room Tour',
                college_name: 'Kamla Nehru Institute of Technology Sultanpur (KNIT Sultanpur)',
                senior_id: 2,
                senior_name: 'Priya Verma',
                senior_email: 'priya.verma@knit.ac.in',
                senior_branch: 'Electronics and Communication Engineering',
                senior_year: '4th Year',
                senior_avatar: '/images/guided_girl.jpg',
                category: 'Hostel Facilities & Accommodation',
                description: 'Detailed security and facility guide for Gargi and Maitreyi Bhawans. Guard check-ins, biometric logs, common room amenities, and study halls.',
                video_url: '',
                thumbnail_url: '/images/insider_hostel.jpg',
                duration: '13:00',
                views: 1190,
                status: 'approved'
            },
            {
                title: 'BIET Jhansi: Active Hackathon Clubs, Coding Cultures & Tech Fests',
                college_name: 'Bundelkhand Institute of Engineering and Technology Jhansi (BIET Jhansi)',
                senior_id: 3,
                senior_name: 'Arjun Singh',
                senior_email: 'arjun.singh@bietjhs.ac.in',
                senior_branch: 'Information Technology',
                senior_year: '3rd Year',
                senior_avatar: '/images/guided_boy.jpg',
                category: 'College Events & Festivals',
                description: 'How students from BIET Jhansi build teams for national hackathons, win Smart India Hackathon awards, and organize the annual Utsav tech fest.',
                video_url: '',
                thumbnail_url: '/images/insider_clubs.jpg',
                duration: '11:50',
                views: 980,
                status: 'approved'
            },
            {
                title: 'HBTU Kanpur: East vs West Campus Placement Statistics & Package Split',
                college_name: 'Harcourt Butler Technical University Kanpur (HBTU Kanpur)',
                senior_id: 4,
                senior_name: 'Sneha Gupta',
                senior_email: 'sneha.gupta@hbtu.ac.in',
                senior_branch: 'Computer Science and Engineering',
                senior_year: 'Final Year',
                senior_avatar: '/images/guided_girl.jpg',
                category: 'Placement & Internship Experiences',
                description: 'On-campus recruitment analysis: Amazon, Samsung, core chemical engineering packages, and how dual-campus travel is managed.',
                video_url: '',
                thumbnail_url: '/images/insider_placements.jpg',
                duration: '15:20',
                views: 2240,
                status: 'approved'
            },
            {
                title: 'MNNIT Allahabad: Gymnasium, Swimming Pool, Cricket Grounds & Sports Culture',
                college_name: 'Motilal Nehru National Institute of Technology Allahabad (MNNIT Allahabad)',
                senior_id: 5,
                senior_name: 'Aman Mishra',
                senior_email: 'aman.mishra@mnnit.ac.in',
                senior_branch: 'Computer Science and Engineering',
                senior_year: '3rd Year',
                senior_avatar: '/images/mentor_hero.jpg',
                category: 'Sports Facilities & Grounds',
                description: 'Complete tour of MNNIT sports complex: Olympic-size swimming pool, floodlit basketball and tennis courts, gymnasium equipment, and inter-NIT sports meet prep.',
                video_url: '',
                thumbnail_url: '/images/insider_sports.jpg',
                duration: '10:05',
                views: 1350,
                status: 'approved'
            },
            {
                title: 'IIT Delhi: BRCA Clubs, Rendezvous Fest, Street Food & Daily Student Routine',
                college_name: 'Indian Institute of Technology Delhi (IIT Delhi)',
                senior_id: 6,
                senior_name: 'Divya Saxena',
                senior_email: 'divya.saxena@iiitl.ac.in',
                senior_branch: 'Information Technology',
                senior_year: '4th Year',
                senior_avatar: '/images/guided_girl.jpg',
                category: 'Campus Life & Student Culture',
                description: 'A day in the life of an engineering student at IIT Delhi: morning lectures, Chai Point breaks, club meetings at SAC, and night walks around Hauz Khas gate.',
                video_url: '',
                thumbnail_url: '/images/hero_campus.jpg',
                duration: '16:40',
                views: 3450,
                status: 'approved'
            },
            {
                title: 'BITS Pilani: 0% Attendance Policy Truth, Dual Degree & Senior Review',
                college_name: 'Birla Institute of Technology and Science Pilani (BITS Pilani)',
                senior_id: 7,
                senior_name: 'Vikramaditya Roy',
                senior_email: 'vikram.roy@nitt.edu',
                senior_branch: 'Computer Science and Engineering',
                senior_year: '3rd Year',
                senior_avatar: '/images/mentor_hero.jpg',
                category: 'Personal College Experiences & Reviews',
                description: 'The real reality behind the famous zero attendance policy: self-discipline requirements, Practice School (PS-1 & PS-2) internships, and dual degree CGPA cutoffs.',
                video_url: '',
                thumbnail_url: '/images/hero_campus.jpg',
                duration: '17:15',
                views: 2980,
                status: 'approved'
            },
            {
                title: 'JSS Noida: Metro Connectivity (Sector 62), Bus Routes & Day-Scholar Commute',
                college_name: 'JSS Academy of Technical Education Noida',
                senior_id: 8,
                senior_name: 'Ananya Deshmukh',
                senior_email: 'ananya.deshmukh@jssaten.ac.in',
                senior_branch: 'Computer Science and Engineering',
                senior_year: '4th Year',
                senior_avatar: '/images/guided_girl.jpg',
                category: 'Transportation & Campus Transit',
                description: 'How day scholars travel to college: Blue Line Metro to Electronic City station, sharing autos, campus parking for two-wheelers, and college chartered buses.',
                video_url: '',
                thumbnail_url: '/images/campus_path.jpg',
                duration: '08:30',
                views: 1120,
                status: 'approved'
            }
        ];

        for (const v of seedExperienceVideos) {
            await run(`
                INSERT INTO senior_experience_videos
                (title, college_name, senior_id, senior_name, senior_email, senior_branch, senior_year, senior_avatar, category, description, video_url, thumbnail_url, duration, views, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                v.title, v.college_name, v.senior_id, v.senior_name, v.senior_email,
                v.senior_branch, v.senior_year, v.senior_avatar, v.category,
                v.description, v.video_url, v.thumbnail_url, v.duration, v.views, v.status
            ]);
        }
    }

    // Seed Counselling Services Marketplace
    const svcCount = await get('SELECT COUNT(*) as count FROM counselling_services');
    if (svcCount && Number(svcCount.count) === 0) {
        const seedServices = [
            {
                service_code: 'choice_filling_pro',
                title: 'Personalized Choice-Filling Assistance',
                tagline: 'Official Algorithm & Counsellor Curated JoSAA/UPTAC/CSAB Order',
                description: 'Comprehensive choice-filling assistance where a senior counsellor analyzes your rank, quota, home state, and career goals to construct an optimal priority list designed to maximize your admission chances without risking disqualification.',
                what_is_included: JSON.stringify(['1-on-1 Rank & Category Analysis', 'Custom Choice List (Ambitious, Realistic, Safe)', 'Branch Preference Strategy', 'Round-by-Round Freeze/Float/Slide Advisory', 'Live Clarification Messaging with Expert']),
                who_should_purchase: 'Students qualified in JEE Main, UPTAC, or state entrances who want to ensure their choices are ordered strategically to avoid missing better colleges.',
                expected_deliverables: 'PDF & CSV Choice-Filling Order List ready to upload to counselling portal, Category eligibility report, Direct counsellor review notes.',
                price: 999,
                original_price: 1999,
                estimated_completion_days: 2,
                assigned_expert_type: 'Senior Admissions Counsellor',
                display_order: 1
            },
            {
                service_code: 'rank_prediction_analysis',
                title: 'JEE Rank & College Prediction Deep Dive',
                tagline: 'Data-Backed Historical Analysis & Safe Bet Identification',
                description: 'An exhaustive statistical report comparing your actual percentile/rank against 3 years of opening and closing ranks across JoSAA, CSAB, and state counselling rounds.',
                what_is_included: JSON.stringify(['Percentile to Closing Rank Mapping', 'Top 25 Accessible Colleges & Branches', 'Quota & Category Cutoff Comparisons', 'Risk vs Reward Probability Matrix']),
                who_should_purchase: 'Aspirants with declared percentiles who want to know exactly which colleges and branches are within their realistic reach.',
                expected_deliverables: 'Comprehensive 12-page College Prediction Dossier with verified historical cutoff trends.',
                price: 299,
                original_price: 699,
                estimated_completion_days: 1,
                assigned_expert_type: 'Cutoff Data Analyst',
                display_order: 2
            },
            {
                service_code: 'college_selection_guidance',
                title: 'Personalized College Selection Assistance',
                tagline: 'Find Your Perfect College Match Beyond Generic Rankings',
                description: 'One-on-one personalized college selection assistance factoring in campus culture, placement records, faculty strength, hostel infrastructure, and total 4-year financial budget.',
                what_is_included: JSON.stringify(['Personalized College Shortlist (Top 10)', 'Budget & Fee Structure Breakdown', 'Hostel & Campus Facility Reality Check', 'ROI & Placement Package Analysis']),
                who_should_purchase: 'Students deciding between multiple colleges or universities and seeking unbiased guidance.',
                expected_deliverables: 'Tailored College Shortlist Report with pros, cons, and return-on-investment comparisons.',
                price: 499,
                original_price: 999,
                estimated_completion_days: 2,
                assigned_expert_type: 'Senior College Guidance Mentor',
                display_order: 3
            },
            {
                service_code: 'branch_comparison_advisory',
                title: 'College & Branch Comparison Masterclass',
                tagline: 'CSE vs Core Branches, Tier-1 vs Tier-2 Reality',
                description: 'Resolve the classic dilemma: should you take a lower branch at a top IIT/NIT, or Computer Science at a top State Autonomous College? Get data-backed insights from industry and senior mentors.',
                what_is_included: JSON.stringify(['Curriculum & Tech Career Comparison', 'Placement Eligibility Across Branches', 'Branch Change / Dual Degree Rules', 'Higher Studies & GATE/CAT Exposure']),
                who_should_purchase: 'Confused candidates debating between branch priority and college brand value.',
                expected_deliverables: 'Branch Tradeoff Analysis Matrix and 1-on-1 Guidance Session.',
                price: 399,
                original_price: 799,
                estimated_completion_days: 1,
                assigned_expert_type: 'Senior Tech Alumnus & Mentor',
                display_order: 4
            },
            {
                service_code: 'round_strategy_guidance',
                title: 'Counselling Round Strategy Advisory',
                tagline: 'Master Freeze, Float, Slide & Special Rounds',
                description: 'Strategic guidance on managing seat allocations across JoSAA Rounds 1 through 5 and transition into CSAB Special Rounds or UPTAC Internal Sliding without losing deposited fees.',
                what_is_included: JSON.stringify(['Seat Acceptance & Dual Seat Rules', 'Freeze vs Float vs Slide Decision Tree', 'CSAB Special Round Eligibility Strategy', 'Seat Withdrawal & Refund Timing Guidance']),
                who_should_purchase: 'Students who have been allotted a seat and need strategic advice on whether to accept, float, or wait for spot rounds.',
                expected_deliverables: 'Step-by-step Counselling Round Action Plan with cutoff margin predictions.',
                price: 499,
                original_price: 899,
                estimated_completion_days: 1,
                assigned_expert_type: 'Chief Admissions Counsellor',
                display_order: 5
            },
            {
                service_code: 'document_verification_assist',
                title: 'Document Verification & Category Certificate Audit',
                tagline: 'Zero-Rejection Guarantee on Admission Desk',
                description: 'Pre-counselling audit of your category certificates (OBC-NCL, EWS, SC/ST), medical fitness certificates, domicile documents, and mark sheets to prevent rejection during online verification.',
                what_is_included: JSON.stringify(['Certificate Validity & Issuing Authority Check', 'Central vs State Format Audit', 'Discrepancy Rectification Advice', 'Official Checklist Verification']),
                who_should_purchase: 'Reserved category and state-quota candidates requiring reassurance that certificates meet official counselling guidelines.',
                expected_deliverables: 'Verified Document Readiness Certificate and correction checklist.',
                price: 249,
                original_price: 499,
                estimated_completion_days: 1,
                assigned_expert_type: 'Verification Specialist',
                display_order: 6
            },
            {
                service_code: 'physical_reporting_support',
                title: 'Admission & On-Campus Physical Reporting Assistance',
                tagline: 'Hassle-Free Campus Reporting with Enrolled Seniors',
                description: 'Paired with an enrolled verified senior mentor at your allotted college who guides you through on-campus document submission, hostel room allotment, fee deposition, and campus orientation.',
                what_is_included: JSON.stringify(['Hostel Room Allotment Guidance', 'Campus Navigation & Counter Assistance', 'Senior Mentor On-Ground Contact', 'First-Year Survival Guide']),
                who_should_purchase: 'Freshers and parents traveling to a new city for on-campus physical admission reporting.',
                expected_deliverables: 'Dedicated Senior Mentor Pairing and Reporting Assistance Dossier.',
                price: 699,
                original_price: 1499,
                estimated_completion_days: 3,
                assigned_expert_type: 'On-Campus Senior Mentor',
                display_order: 7
            },
            {
                service_code: 'one_on_one_expert_session',
                title: 'One-to-One 45-Min Expert Counselling Session',
                tagline: 'Dedicated Live Video Consultation with Lead Counsellor',
                description: 'An intensive 45-minute private Zoom consultation with our lead admissions counsellor to review your options, answer parents questions, and address critical admission decisions.',
                what_is_included: JSON.stringify(['45-Minute Private Zoom Session', 'Full Candidate Portfolio Review', 'Parent & Student Q&A', 'Session Recording & Follow-up Notes']),
                who_should_purchase: 'Students and families seeking comprehensive, live dialogue with an admissions specialist.',
                expected_deliverables: 'Live Consultation, Audio/Video Recording, and Post-Session Action Plan.',
                price: 799,
                original_price: 1599,
                estimated_completion_days: 1,
                assigned_expert_type: 'Lead Admissions Counsellor',
                display_order: 8
            },
            {
                service_code: 'personalized_counselling_guidance',
                title: 'Complete End-to-End Counselling Mentorship Pass',
                tagline: 'All-Inclusive Support from Application to Final Allotment',
                description: 'The ultimate counselling support pass covering unlimited choice filling updates, continuous round strategy, document audits, and direct priority WhatsApp access to your assigned counsellor.',
                what_is_included: JSON.stringify(['Unlimited Choice List Revisions', 'Access Across JoSAA, CSAB, and State Portals', 'Priority 24/7 WhatsApp Support', 'Emergency Escalation Line']),
                who_should_purchase: 'Families looking for end-to-end guidance from qualified counsellors throughout the entire admissions season.',
                expected_deliverables: 'All-Access VIP Counselling Pass with dedicated counsellor assignment.',
                price: 2499,
                original_price: 4999,
                estimated_completion_days: 30,
                assigned_expert_type: 'Chief Admissions Director',
                display_order: 9
            }
        ];

        for (const s of seedServices) {
            await run(`
                INSERT INTO counselling_services
                (service_code, title, tagline, description, what_is_included, who_should_purchase, expected_deliverables, price, original_price, estimated_completion_days, assigned_expert_type, display_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                s.service_code, s.title, s.tagline, s.description, s.what_is_included,
                s.who_should_purchase, s.expected_deliverables, s.price, s.original_price,
                s.estimated_completion_days, s.assigned_expert_type, s.display_order
            ]);
        }
    }

    // Seed Multi-criteria Mentor Reviews
    const revCountCheck = await get('SELECT COUNT(*) as count FROM mentor_reviews');
    if (revCountCheck && revCountCheck.count === 0) {
        const seedReviews = [
            {
                session_id: 1,
                senior_id: 1,
                student_name: 'Aditya Srivastava',
                student_email: 'student@mycollegio.in',
                overall_rating: 5,
                communication_rating: 5,
                knowledge_rating: 5,
                helpfulness_rating: 5,
                review_text: 'Rahul bhaiya gave me complete ground reality about IET Lucknow CSE vs IT. He explained the placement package split clearly and helped me finalize my UPTAC choice order.',
                session_date: '2026-11-20',
                is_verified_session: 1,
                moderation_status: 'published'
            },
            {
                session_id: 2,
                senior_id: 2,
                student_name: 'Ananya Sharma',
                student_email: 'ananya.student@gmail.com',
                overall_rating: 5,
                communication_rating: 4,
                knowledge_rating: 5,
                helpfulness_rating: 5,
                review_text: 'Priya didi walked me through the KNIT Sultanpur girls hostel curfew, food quality, and lab practical strictness. Super helpful and patient!',
                session_date: '2026-11-22',
                is_verified_session: 1,
                moderation_status: 'published'
            },
            {
                session_id: 3,
                senior_id: 4,
                student_name: 'Rohan Gupta',
                student_email: 'rohan.gupta@outlook.com',
                overall_rating: 5,
                communication_rating: 5,
                knowledge_rating: 5,
                helpfulness_rating: 4,
                review_text: 'Sneha gave me clear guidance on HBTU Kanpur chemical vs CSE placement reality. Truly unfiltered advice without any sugarcoating.',
                session_date: '2026-11-24',
                is_verified_session: 1,
                moderation_status: 'published'
            }
        ];

        for (const r of seedReviews) {
            try {
                await run(`
                    INSERT INTO mentor_reviews
                    (session_id, senior_id, student_name, student_email, overall_rating, communication_rating, knowledge_rating, helpfulness_rating, review_text, session_date, is_verified_session, moderation_status)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    r.session_id, r.senior_id, r.student_name, r.student_email,
                    r.overall_rating, r.communication_rating, r.knowledge_rating,
                    r.helpfulness_rating, r.review_text, r.session_date,
                    r.is_verified_session, r.moderation_status
                ]);
            } catch (_) { }
        }
    }

    // Seed Coupons
    const couponCount = await get('SELECT COUNT(*) as count FROM coupons');
    if (couponCount && couponCount.count === 0) {
        await run(`INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, max_discount, usage_limit, valid_until)
                   VALUES ('WELCOME20', '20% off for new students on any session or pass', 'percent', 20, 49, 150, 500, '2027-12-31')`);
        await run(`INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, max_discount, usage_limit, valid_until)
                   VALUES ('INSIDER100', 'Flat ₹100 off on Senior Insider Video Pass', 'flat', 100, 399, 100, 200, '2027-12-31')`);
        await run(`INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, max_discount, usage_limit, valid_until)
                   VALUES ('COLLEGIO50', '50% off up to ₹250 on all guidance services', 'percent', 50, 99, 250, 500, '2027-12-31')`);
        await run(`INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, max_discount, usage_limit, valid_until)
                   VALUES ('FIRST100', 'Flat ₹100 off on any session or pass', 'flat', 100, 99, 100, 500, '2027-12-31')`);
    }

    // Seed CMS items
    const cmsCount = await get('SELECT COUNT(*) as count FROM cms_items');
    if (cmsCount && cmsCount.count === 0) {
        await run(`INSERT INTO cms_items (slug, content_type, title, body, status, author_email)
                   VALUES ('josaa-uptac-2026-alert', 'announcement', 'JoSAA & UPTAC 2026 Counselling Calendar Live', 'Check updated round dates, document checklists, and verified 2024 cutoff archives in the Counselling Hub.', 'published', 'admin@mycollegio.in')`);
        await run(`INSERT INTO cms_items (slug, content_type, title, body, status, author_email)
                   VALUES ('faq-predictor-accuracy', 'faq', 'How accurate is the College Predictor?', 'Predictions are based on historical official JoSAA, CSAB, and UPTAC opening/closing ranks. They are guidance estimates, not admission guarantees.', 'published', 'admin@mycollegio.in')`);
    }

    // Seed sample Notifications for student@mycollegio.in
    const notifCount = await get('SELECT COUNT(*) as count FROM notifications');
    if (notifCount && notifCount.count === 0) {
        await run(`INSERT INTO notifications (user_email, category, title, message, action_url)
                   VALUES ('student@mycollegio.in', 'counselling', 'UPTAC Cutoff Dataset Updated', 'Official Round 1-3 cutoff records are ready in the College Predictor.', '/predictor.html')`);
        await run(`INSERT INTO notifications (user_email, category, title, message, action_url)
                   VALUES ('student@mycollegio.in', 'hackathon', 'SIH 2026 Deadline Approaching', 'Smart India Hackathon registration closes soon. Check team rules and apply.', '/hackathons.html')`);
    }

    // Seed Data Integration Sources
    const sourceCount = await get('SELECT COUNT(*) as count FROM external_sources');
    if (sourceCount && sourceCount.count === 0) {
        const defaultSources = [
            {
                source_key: 'unstop_hackathons',
                name: 'Unstop Competitions & Hackathons',
                module: 'hackathons',
                category: 'hackathons',
                integration_type: 'api',
                base_url: 'https://unstop.com/hackathons',
                api_endpoint: 'https://unstop.com/api/public/opportunity/search-result',
                sync_frequency_minutes: 360, // 6 hours
                is_active: 1
            },
            {
                source_key: 'josaa_official',
                name: 'JoSAA Official Admission Portal',
                module: 'counselling',
                category: 'counselling_authority',
                integration_type: 'official_portal',
                base_url: 'https://josaa.nic.in',
                sync_frequency_minutes: 360,
                is_active: 1
            },
            {
                source_key: 'csab_official',
                name: 'CSAB Special Rounds Portal',
                module: 'counselling',
                category: 'counselling_authority',
                integration_type: 'official_portal',
                base_url: 'https://csab.nic.in',
                sync_frequency_minutes: 360,
                is_active: 1
            },
            {
                source_key: 'uptac_official',
                name: 'UPTAC Engineering Counselling Portal',
                module: 'counselling',
                category: 'counselling_authority',
                integration_type: 'official_portal',
                base_url: 'https://uptac.admissions.nic.in',
                sync_frequency_minutes: 360,
                is_active: 1
            }
        ];

        for (const s of defaultSources) {
            await run(`
                INSERT INTO external_sources
                (source_key, name, module, category, integration_type, source_type, base_url, api_endpoint, sync_frequency_minutes, is_active, last_sync_status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'success')
            `, [s.source_key, s.name, s.module, s.category, s.integration_type, s.integration_type, s.base_url, s.api_endpoint || null, s.sync_frequency_minutes, s.is_active]);
        }
    }

    // Seed Verified Official Counselling Notifications
    const noticeCount = await get('SELECT COUNT(*) as count FROM counselling_notifications');
    if (noticeCount && noticeCount.count === 0) {
        const defaultNotices = [
            {
                authority_code: 'JoSAA',
                title: 'JoSAA 2026 Business Rules & Online Registration Schedule Released',
                description: 'Official schedule for Joint Seat Allocation 2026 covering 121 institutes including 23 IITs, 32 NITs, 26 IIITs, and 40 GFTIs. Candidate registration & choice filling begins June 10, 2026.',
                notice_date: '2026-06-01',
                category: 'schedule',
                is_revised_schedule: 0,
                pdf_url: 'https://josaa.nic.in/document/josaa-2026-business-rules.pdf',
                official_source_url: 'https://josaa.nic.in',
                academic_year: 2026
            },
            {
                authority_code: 'JoSAA',
                title: 'IMPORTANT: Revised Schedule for JoSAA 2026 Round 1 Seat Allotment',
                description: 'Attention Candidates: Due to system maintenance, Round 1 seat allotment announcement time is updated to 18:00 IST on June 20, 2026. Document verification window extended till June 25.',
                notice_date: '2026-06-19',
                category: 'revised_notice',
                is_revised_schedule: 1,
                pdf_url: 'https://josaa.nic.in/document/round-1-revised-timeline.pdf',
                official_source_url: 'https://josaa.nic.in',
                academic_year: 2026
            },
            {
                authority_code: 'CSAB',
                title: 'CSAB 2026 Special Round Guidelines & Tentative Vacancy Seat Matrix',
                description: 'Central Seat Allocation Board announces 2 special rounds for vacant seats across NITs, IIITs, and IIEST Shibpur. Eligibility criteria and participation fees detailed.',
                notice_date: '2026-07-25',
                category: 'seat_matrix',
                is_revised_schedule: 0,
                pdf_url: 'https://csab.nic.in/document/csab-special-rounds-info-2026.pdf',
                official_source_url: 'https://csab.nic.in',
                academic_year: 2026
            },
            {
                authority_code: 'UPTAC',
                title: 'UPTAC 2026 B.Tech Candidate Registration & Choice Locking Schedule',
                description: 'Dr. A.P.J. Abdul Kalam Technical University invites JEE Main qualified students for state engineering counselling. Round 1 choice filling opens July 15, 2026.',
                notice_date: '2026-07-05',
                category: 'schedule',
                is_revised_schedule: 0,
                pdf_url: 'https://uptac.admissions.nic.in/document/uptac-schedule-2026.pdf',
                official_source_url: 'https://uptac.admissions.nic.in',
                academic_year: 2026
            }
        ];

        for (const n of defaultNotices) {
            await run(`
                INSERT INTO counselling_notifications
                (authority_code, title, description, notice_date, category, is_revised_schedule, pdf_url, official_source_url, academic_year, verification_status, verified_at, verified_by_email)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', CURRENT_TIMESTAMP, 'counselling_admin@mycollegio.in')
            `, [n.authority_code, n.title, n.description, n.notice_date, n.category, n.is_revised_schedule, n.pdf_url, n.official_source_url, n.academic_year]);
        }
    }

    // Seed Counselling Schedules
    const schedCount = await get('SELECT COUNT(*) as count FROM counselling_schedules');
    if (schedCount && schedCount.count === 0) {
        const defaultSchedules = [
            {
                authority_code: 'JoSAA',
                academic_year: 2026,
                round_number: 1,
                event_name: 'Online Registration and Choice Filling for Academic Programs',
                start_time: '2026-06-10 10:00:00',
                end_time: '2026-06-18 17:00:00',
                is_revised: 0,
                official_source_url: 'https://josaa.nic.in'
            },
            {
                authority_code: 'JoSAA',
                academic_year: 2026,
                round_number: 1,
                event_name: 'Round 1 Seat Allocation Announcement & Acceptance Fee Payment',
                start_time: '2026-06-20 18:00:00',
                end_time: '2026-06-25 17:00:00',
                is_revised: 1,
                revision_notes: 'Allotment time revised from 10:00 to 18:00 IST; verification window extended by 24h.',
                official_source_url: 'https://josaa.nic.in'
            },
            {
                authority_code: 'CSAB',
                academic_year: 2026,
                round_number: 1,
                event_name: 'CSAB Special Round 1 Registration, Choice Filling & Fee Payment',
                start_time: '2026-07-28 10:00:00',
                end_time: '2026-08-01 17:00:00',
                is_revised: 0,
                official_source_url: 'https://csab.nic.in'
            },
            {
                authority_code: 'UPTAC',
                academic_year: 2026,
                round_number: 1,
                event_name: 'UPTAC Online Registration, Document Upload & Choice Filling',
                start_time: '2026-07-15 10:00:00',
                end_time: '2026-07-22 23:59:00',
                is_revised: 0,
                official_source_url: 'https://uptac.admissions.nic.in'
            }
        ];

        for (const sc of defaultSchedules) {
            await run(`
                INSERT INTO counselling_schedules
                (authority_code, academic_year, round_number, event_name, start_time, end_time, is_revised, revision_notes, official_source_url, verification_status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified')
            `, [sc.authority_code, sc.academic_year, sc.round_number, sc.event_name, sc.start_time, sc.end_time, sc.is_revised, sc.revision_notes || null, sc.official_source_url]);
        }
    }

    // Seed Counselling Seat Matrices
    const seatCount = await get('SELECT COUNT(*) as count FROM counselling_seat_matrices');
    if (seatCount && seatCount.count === 0) {
        const defaultSeats = [
            { authority_code: 'JoSAA', academic_year: 2026, college_name: 'IIT Kanpur', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'AI', seat_capacity: 120, vacant_seats: 0, round_number: 1, official_source_url: 'https://josaa.nic.in' },
            { authority_code: 'JoSAA', academic_year: 2026, college_name: 'IIT Kanpur', branch_name: 'Electrical Engineering', category: 'OPEN', quota: 'AI', seat_capacity: 140, vacant_seats: 4, round_number: 1, official_source_url: 'https://josaa.nic.in' },
            { authority_code: 'UPTAC', academic_year: 2026, college_name: 'IET Lucknow', branch_name: 'Computer Science and Engineering', category: 'OPEN', quota: 'HS', seat_capacity: 60, vacant_seats: 0, round_number: 1, official_source_url: 'https://uptac.admissions.nic.in' },
            { authority_code: 'UPTAC', academic_year: 2026, college_name: 'IET Lucknow', branch_name: 'Information Technology', category: 'OPEN', quota: 'HS', seat_capacity: 60, vacant_seats: 2, round_number: 1, official_source_url: 'https://uptac.admissions.nic.in' }
        ];

        for (const sm of defaultSeats) {
            await run(`
                INSERT INTO counselling_seat_matrices
                (authority_code, academic_year, college_name, branch_name, category, quota, seat_capacity, vacant_seats, round_number, official_source_url, verification_status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified')
            `, [sm.authority_code, sm.academic_year, sm.college_name, sm.branch_name, sm.category, sm.quota, sm.seat_capacity, sm.vacant_seats, sm.round_number, sm.official_source_url]);
        }
    }

    // Seed Unstop Hackathons
    const unstopHackCount = await get("SELECT COUNT(*) as count FROM hackathons WHERE source_type = 'unstop'");
    if (unstopHackCount && unstopHackCount.count === 0) {
        const unstopHacks = [
            {
                title: 'Flipkart GRiD 7.0 - Robotics & Tech Challenge',
                organizer: 'Flipkart',
                category: 'Engineering & Tech',
                domain: 'AI/ML & Robotics',
                description: 'Flipkart flagship engineering campus challenge for engineering students across India. Solve autonomous robotics and real-world supply chain challenges.',
                eligibility: 'B.Tech / B.E. / M.Tech Students (Batches 2025-2028)',
                participation_type: 'Team (2-3 members)',
                mode: 'Online',
                location: 'Pan India (Virtual Finals)',
                registration_deadline: '2026-07-20',
                event_start_date: '2026-07-25',
                event_end_date: '2026-08-30',
                prize_money: '₹15,00,000 + PPI Opportunities',
                prize_pool: '₹15 Lakhs',
                rewards: 'PPIs for SDE Roles + Certificates + Winner Trophies',
                team_size: '2 - 3 Members',
                registration_fee: 'Free',
                skills_categories: 'Robotics, Computer Vision, DSA, Python, C++',
                official_website: 'https://unstop.com/hackathons/flipkart-grid-70',
                registration_url: 'https://unstop.com/hackathons/flipkart-grid-70',
                status: 'Open',
                is_featured: 1,
                source_type: 'unstop',
                source_key: 'unstop_hackathons',
                external_id: 'unstop_grid_70',
                source_url: 'https://unstop.com/hackathons/flipkart-grid-70',
                verification_status: 'verified'
            },
            {
                title: 'Tata Crucible Campus Hackathon 2026',
                organizer: 'Tata Sons',
                category: 'Corporate Challenge',
                domain: 'Cloud & AI Innovation',
                description: 'Pioneer next-generation enterprise solutions using generative AI and sustainable tech architecture. Compete against top engineering colleges nationally.',
                eligibility: 'All Enrolled College Students (UG/PG)',
                participation_type: 'Team (1-3 members)',
                mode: 'Online',
                location: 'Pan India',
                registration_deadline: '2026-06-30',
                event_start_date: '2026-07-10',
                event_end_date: '2026-07-28',
                prize_money: '₹5,00,000 Cash Prize',
                prize_pool: '₹5 Lakhs',
                rewards: 'Direct Tata Group Interview Invites & Mentorship',
                team_size: '1 - 3 Members',
                registration_fee: 'Free',
                skills_categories: 'Generative AI, Cloud Computing, Full Stack, Problem Solving',
                official_website: 'https://unstop.com/hackathons/tata-crucible-2026',
                registration_url: 'https://unstop.com/hackathons/tata-crucible-2026',
                status: 'Open',
                is_featured: 1,
                source_type: 'unstop',
                source_key: 'unstop_hackathons',
                external_id: 'unstop_tata_crucible_2026',
                source_url: 'https://unstop.com/hackathons/tata-crucible-2026',
                verification_status: 'verified'
            }
        ];

        for (const uh of unstopHacks) {
            const res = await run(`
                INSERT INTO hackathons
                (title, organizer, category, domain, description, eligibility, participation_type, mode, location, registration_deadline, event_start_date, event_end_date, prize_money, prize_pool, rewards, team_size, registration_fee, skills_categories, official_website, registration_url, status, is_featured, source_type, source_key, external_id, source_url, verification_status, last_verified_at, last_updated_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            `, [
                uh.title, uh.organizer, uh.category, uh.domain, uh.description, uh.eligibility,
                uh.participation_type, uh.mode, uh.location, uh.registration_deadline, uh.event_start_date,
                uh.event_end_date, uh.prize_money, uh.prize_pool, uh.rewards, uh.team_size,
                uh.registration_fee, uh.skills_categories, uh.official_website, uh.registration_url,
                uh.status, uh.is_featured, uh.source_type, uh.source_key, uh.external_id,
                uh.source_url, uh.verification_status
            ]);

            await run(`
                INSERT OR IGNORE INTO hackathon_source_mappings
                (hackathon_id, source_key, external_id, source_url, checksum, raw_payload)
                VALUES (?, ?, ?, ?, ?, ?)
            `, [res.lastID, uh.source_key, uh.external_id, uh.source_url, 'initial_seed', JSON.stringify(uh)]);
        }
    }

    // Seed National & State-Level Admission and Counselling Data
    const { seedNationalAdmissionsData } = require('./seed_admissions_data');
    await seedNationalAdmissionsData(run, get);

    // Seed Official Announcements & Multi-Year Historical Cutoff Pipeline
    const announcementsService = require('../services/announcements_service');
    await announcementsService.seedBaselineAnnouncements();

    const cutoffIngestionService = require('../services/cutoff_ingestion_service');
    await cutoffIngestionService.seedHistoricalCutoffsAndMetadata();

    await backfillPermanentIdsAndPackageDetails();
}

function formatPermanentCode(prefix, year, num) {
    return `${prefix}-${year}-${String(num).padStart(4, '0')}`;
}

async function backfillPermanentIdsAndPackageDetails() {
    const year = new Date().getFullYear();

    // 1. Backfill Student Enrollment IDs permanently
    const missingStuUsers = await all("SELECT id, target_college FROM users WHERE role = 'student' AND (student_id IS NULL OR student_id = '') ORDER BY id ASC");
    for (const stu of missingStuUsers) {
        let code = formatPermanentCode('MC-STU', year, stu.id);
        const collision = await get('SELECT id FROM users WHERE student_id = ? AND id != ?', [code, stu.id]);
        if (collision) {
            code = `${formatPermanentCode('MC-STU', year, stu.id)}-${stu.id}`;
        }
        await run('UPDATE users SET student_id = ? WHERE id = ?', [code, stu.id]);
        await run('UPDATE student_profiles SET student_id = ? WHERE user_id = ? AND (student_id IS NULL OR student_id = \'\')', [code, stu.id]);
    }
    await run("UPDATE student_profiles SET dream_college = COALESCE(NULLIF(dream_college, ''), college_university) WHERE dream_college IS NULL OR dream_college = ''");

    // 2. Backfill Mentor IDs permanently & sync seniors.mentor_code
    const missingMenUsers = await all("SELECT id, email FROM users WHERE role = 'senior' AND (mentor_id IS NULL OR mentor_id = '') ORDER BY id ASC");
    for (const men of missingMenUsers) {
        let code = formatPermanentCode('MC-MNT', year, men.id);
        const collision = await get('SELECT id FROM users WHERE mentor_id = ? AND id != ?', [code, men.id]);
        if (collision) {
            code = `${formatPermanentCode('MC-MNT', year, men.id)}-${men.id}`;
        }
        await run('UPDATE users SET mentor_id = ? WHERE id = ?', [code, men.id]);
        await run('UPDATE mentor_profiles SET employee_mentor_id = ? WHERE user_id = ? AND (employee_mentor_id IS NULL OR employee_mentor_id = \'\')', [code, men.id]);
        await run('UPDATE seniors SET user_id = COALESCE(user_id, ?), mentor_code = ? WHERE (user_id = ? OR LOWER(email) = LOWER(?)) AND (mentor_code IS NULL OR mentor_code = \'\')', [men.id, code, men.id, men.email]);
    }

    // Link existing senior rows by email if user_id is missing, and mirror mentor_id -> mentor_code
    await run(`UPDATE seniors
               SET user_id = (SELECT u.id FROM users u WHERE LOWER(u.email) = LOWER(seniors.email) AND u.role = 'senior' LIMIT 1)
               WHERE user_id IS NULL`);
    const allSeniors = await all('SELECT s.id, s.user_id, s.mentor_code, u.mentor_id FROM seniors s LEFT JOIN users u ON s.user_id = u.id');
    for (const s of allSeniors) {
        if (s.mentor_id && s.mentor_code !== s.mentor_id) {
            await run('UPDATE seniors SET mentor_code = ? WHERE id = ?', [s.mentor_id, s.id]);
        } else if (!s.mentor_code) {
            const code = formatPermanentCode('MC-MNT', year, 1000 + s.id);
            await run('UPDATE seniors SET mentor_code = ? WHERE id = ?', [code, s.id]);
        }
    }

    // 3. Populate grounded USPs, Session Info, and Support Duration on Counselling Packages
    const packageMetadata = {
        choice_filling_pro: {
            usps: [
                'Curated priority order aligned with JoSAA, UPTAC & CSAB counselling rules',
                '1-on-1 rank, home-state & category eligibility analysis',
                'Live clarification messaging with your Senior Admissions Counsellor'
            ],
            session_info: '1-on-1 Analysis & Expert Clarification',
            support_duration: '2 Days Turnaround + Round Clarification'
        },
        rank_prediction_analysis: {
            usps: [
                '3-year historical opening & closing rank benchmarking',
                'Covers JoSAA, CSAB & state counselling cutoff rounds',
                'Risk vs Reward probability matrix across top 25 accessible options'
            ],
            session_info: 'Async Statistical Dossier Review',
            support_duration: '1 Day Report Delivery'
        },
        college_selection_guidance: {
            usps: [
                'Personalized Top-10 shortlist tailored to rank & 4-year financial budget',
                'Hostel, campus infrastructure, faculty & placement ROI reality check',
                'Unbiased guidance from a Senior College Guidance Mentor'
            ],
            session_info: '1-on-1 Personalized Shortlist Review',
            support_duration: '2 Days Turnaround'
        },
        branch_comparison_advisory: {
            usps: [
                'Data-backed CSE vs Core & Tier-1 vs Tier-2 branch tradeoff comparison',
                'Covers placement eligibility, branch-change rules & GATE/CAT scope',
                'Guided directly by a Senior Tech Alumnus & Mentor'
            ],
            session_info: '1-on-1 Guidance Session & Matrix',
            support_duration: '1 Day Turnaround'
        },
        round_strategy_guidance: {
            usps: [
                'Clear Freeze vs Float vs Slide decision tree across counselling rounds',
                'Covers CSAB Special Rounds & UPTAC internal sliding rules',
                'Seat withdrawal & fee-protection timing advice from Chief Admissions Counsellor'
            ],
            session_info: 'Round-Wise Advisory Plan',
            support_duration: '1 Day Turnaround'
        },
        document_verification_assist: {
            usps: [
                'Pre-counselling audit of OBC-NCL, EWS, SC/ST, medical & domicile documents',
                'Central vs State certificate format compliance verification',
                'Actionable discrepancy rectification checklist by Verification Specialist'
            ],
            session_info: 'Pre-Counselling Certificate Audit',
            support_duration: '1 Day Verification Turnaround'
        },
        physical_reporting_support: {
            usps: [
                'Paired with an enrolled verified senior mentor at your allotted campus',
                'On-campus document counter, fee deposition & hostel allotment navigation',
                'Includes practical First-Year Campus Survival Guide'
            ],
            session_info: 'Dedicated On-Campus Senior Mentor Pairing',
            support_duration: '3 Days Reporting Support'
        },
        one_on_one_expert_session: {
            usps: [
                'Dedicated 45-minute private live Zoom consultation with Lead Counsellor',
                'Full candidate portfolio review welcoming both student & parent Q&A',
                'Includes session recording & written post-session action plan'
            ],
            session_info: '45-Min Live 1-on-1 Zoom Session',
            support_duration: '1 Day Consultation Scheduling'
        },
        personalized_counselling_guidance: {
            usps: [
                'End-to-end season coverage across JoSAA, CSAB & state portals',
                'Unlimited choice list revisions & continuous round strategy updates',
                'Priority WhatsApp support & escalation line with Chief Admissions Director'
            ],
            session_info: 'Priority WhatsApp + Ongoing Reviews',
            support_duration: '30 Days Full Admission Season'
        }
    };

    for (const [code, meta] of Object.entries(packageMetadata)) {
        await run(
            `UPDATE counselling_services
             SET usps = COALESCE(NULLIF(usps, ''), ?),
                 session_info = COALESCE(NULLIF(session_info, ''), ?),
                 support_duration = COALESCE(NULLIF(support_duration, ''), ?)
             WHERE service_code = ?`,
            [JSON.stringify(meta.usps), meta.session_info, meta.support_duration, code]
        );
    }

    // Seed provider_sync_state rows cleanly for independent Brabble.ai and API.sh caching
    await run(
        `INSERT OR IGNORE INTO provider_sync_state (provider_key, display_name, last_result)
         VALUES ('brabble', 'Brabble.ai', 'never_run')`
    );
    await run(
        `INSERT OR IGNORE INTO provider_sync_state (provider_key, display_name, last_result)
         VALUES ('apish', 'API.sh', 'never_run')`
    );

    // Backfill hackathons_competitions_cache & sync timestamps cleanly when existing DB already holds synced API items
    const cacheCountRow = await get('SELECT COUNT(*) as count FROM hackathons_competitions_cache');
    const existingSyncedOpps = await get("SELECT COUNT(*) as count, MAX(last_synced_at) as latest_sync FROM opportunities WHERE source_metadata IS NOT NULL AND id NOT LIKE 'opp_seed_%'");
    if (cacheCountRow && cacheCountRow.count === 0 && existingSyncedOpps && existingSyncedOpps.count >= 20) {
        const oppRows = await all("SELECT * FROM opportunities WHERE id NOT LIKE 'opp_seed_%'");
        const rawSync = existingSyncedOpps.latest_sync;
        const isoSync = rawSync ? new Date(String(rawSync).includes('T') ? rawSync : String(rawSync).replace(' ', 'T') + 'Z').toISOString() : new Date().toISOString();
        const expiryIso = new Date(Date.parse(isoSync) + 12 * 60 * 60 * 1000).toISOString();

        let brblCnt = 0;
        let apishCnt = 0;
        for (const o of oppRows) {
            let sourceIds = {};
            try { sourceIds = JSON.parse(o.source_ids || '{}'); } catch (_) { }
            const isBrabble = Boolean(sourceIds.brabble) || String(o.source_platform || '').toLowerCase().includes('brabble') || String(o.id || '').includes('brbl');
            const provKey = isBrabble ? 'brabble' : 'apish';
            const origId = sourceIds[provKey] || sourceIds.unstop || o.id;
            if (isBrabble) brblCnt++;
            else apishCnt++;

            await run(
                `INSERT OR IGNORE INTO hackathons_competitions_cache
                 (id, source_api_name, original_api_record_id, name, description, registration_link, event_website,
                  registration_start_date, registration_deadline, event_start_date, event_end_date, organization_name,
                  eligibility_criteria, prize_information, category, mode, location, raw_response_json,
                  first_fetched_at, last_updated_at, data_expiry_time, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    `hcc_${provKey}_${String(origId).slice(0, 64)}`,
                    provKey,
                    String(origId),
                    o.title,
                    o.description || '',
                    o.original_registration_url || o.official_website || '',
                    o.official_website || o.original_registration_url || '',
                    o.registration_start || null,
                    o.registration_deadline || null,
                    o.event_start_date || null,
                    o.event_end_date || null,
                    o.organiser || o.organizer || 'Official Host',
                    o.eligibility || null,
                    o.prize_details || o.prize_pool || null,
                    o.category || o.opportunity_type || 'Hackathon',
                    o.mode || 'Online',
                    o.city || o.location || 'Online',
                    o.source_metadata || JSON.stringify(o),
                    o.first_discovered_at || isoSync,
                    o.last_synced_at || isoSync,
                    expiryIso,
                    o.is_active !== undefined ? o.is_active : 1
                ]
            );
        }

        if (brblCnt > 0) {
            await run(
                `UPDATE provider_sync_state
                 SET last_successful_sync_at = COALESCE(last_successful_sync_at, ?),
                     next_eligible_sync_at = COALESCE(next_eligible_sync_at, ?),
                     last_result = CASE WHEN last_result = 'never_run' THEN 'success' ELSE last_result END,
                     total_cached_records = ?
                 WHERE provider_key = 'brabble'`,
                [isoSync, expiryIso, brblCnt]
            );
        }
        if (apishCnt > 0) {
            await run(
                `UPDATE provider_sync_state
                 SET last_successful_sync_at = COALESCE(last_successful_sync_at, ?),
                     next_eligible_sync_at = COALESCE(next_eligible_sync_at, ?),
                     last_result = CASE WHEN last_result = 'never_run' THEN 'success' ELSE last_result END,
                     total_cached_records = ?
                 WHERE provider_key = 'apish'`,
                [isoSync, expiryIso, apishCnt]
            );
        }
    }
}

module.exports = { getDb, run, get, all, initDB, seedDatabase, shouldRunStartupSeed, usePostgres };
