-- MyCollegio MariaDB 11.4.14 Target Schema
-- Source: repository database/schema.sql (86 InnoDB tables, 1179 columns, 28 FKs, 61 indexes)
-- Note: No production database was created or modified.

-- MyCollegio MariaDB 11.4.14 Schema
-- 86 InnoDB tables, 28 foreign keys, 61 indexes (including coupon_reservations & payment_reconciliations)
-- Target Engine: InnoDB | Charset: utf8mb4 | Collation: utf8mb4_unicode_ci

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `predictions` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    exam TEXT,
    rank INT,
    category TEXT,
    state TEXT,
    branch TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `live_sessions` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    college TEXT,
    senior_name TEXT,
    senior_branch TEXT,
    senior_avatar TEXT,
    topic TEXT,
    session_date TEXT,
    session_time TEXT,
    total_slots INT DEFAULT 25,
    booked_slots INT DEFAULT 0,
    price VARCHAR(500) DEFAULT '₹99',
    platform VARCHAR(500) DEFAULT 'Google Meet',
    highlights TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `slot_bookings` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    session_id INT,
    student_name TEXT,
    student_phone TEXT,
    student_email TEXT,
    student_rank TEXT,
    student_doubt TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name TEXT NOT NULL,
    email VARCHAR(255) UNIQUE,
    phone VARCHAR(255) UNIQUE,
    google_id VARCHAR(255) UNIQUE,
    role VARCHAR(500) NOT NULL DEFAULT 'student',
    avatar_url TEXT,
    home_state TEXT,
    exam TEXT,
    rank INT,
    category VARCHAR(500) DEFAULT 'OPEN',
    target_college TEXT,
    consent_accepted TINYINT(1) DEFAULT 1,
    profile_completion INT DEFAULT 25,
    referral_code VARCHAR(255) UNIQUE,
    referred_by TEXT,
    reward_points INT DEFAULT 0,
    status VARCHAR(500) DEFAULT 'active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    password_hash TEXT,
    email_verified TINYINT(1) DEFAULT 0,
    verification_token_hash TEXT,
    verification_expires_at DATETIME,
    reset_token_hash TEXT,
    reset_expires_at DATETIME,
    last_login_at DATETIME,
    username TEXT,
    student_id TEXT,
    mentor_id TEXT,
    failed_login_attempts INT DEFAULT 0,
    locked_until DATETIME,
    two_factor_enabled TINYINT(1) DEFAULT 0,
    approval_status VARCHAR(500) DEFAULT 'approved',
    assigned_mentor_id INT,
    mobile_verified INT NULL DEFAULT 0,
    terms_accepted INT NULL DEFAULT 0,
    terms_version TEXT NULL,
    privacy_version TEXT NULL,
    terms_accepted_at DATETIME NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `otp_verifications` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    phone TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    expires_at DATETIME NOT NULL,
    attempts INT DEFAULT 0,
    verified TINYINT(1) DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_sessions` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    token_jti VARCHAR(120) UNIQUE NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    revoked TINYINT(1) DEFAULT 0,
    expires_at DATETIME NOT NULL,
    last_activity_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    remember_me TINYINT(1) DEFAULT 0,
    csrf_token_hash TEXT,
    ip_address TEXT,
    user_agent TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `student_profiles` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    student_id VARCHAR(255) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    mobile_number TEXT NOT NULL,
    dream_college VARCHAR(500) DEFAULT '',
    college_university VARCHAR(500) DEFAULT '',
    department VARCHAR(500) DEFAULT '',
    course_degree VARCHAR(500) DEFAULT '',
    year_of_study VARCHAR(500) DEFAULT '',
    mobile_verified TINYINT(1) DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mentor_profiles` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    mobile_number TEXT NOT NULL,
    employee_mentor_id VARCHAR(255) UNIQUE NOT NULL,
    organization_name TEXT NOT NULL,
    department TEXT NOT NULL,
    area_of_expertise TEXT NOT NULL,
    years_of_experience INT NOT NULL DEFAULT 0,
    qualification TEXT NOT NULL,
    approval_status VARCHAR(255) NOT NULL DEFAULT 'pending',
    reviewed_by_admin_id INT,
    reviewed_at DATETIME,
    rejection_reason TEXT,
    mobile_verified TINYINT(1) DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_profiles` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED UNIQUE NOT NULL,
    username VARCHAR(255) UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    department VARCHAR(500) DEFAULT 'Platform Administration',
    two_factor_method VARCHAR(500) DEFAULT 'email_otp',
    two_factor_secret TEXT,
    last_2fa_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `roles` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(255) UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    description TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `permissions` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(255) UNIQUE NOT NULL,
    description TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `role_permissions` (
    role_code VARCHAR(100) NOT NULL,
    permission_code VARCHAR(150) NOT NULL,
    PRIMARY KEY (role_code, permission_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `email_verification_tokens` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    email TEXT NOT NULL,
    token_hash VARCHAR(255) UNIQUE NOT NULL,
    otp_hash TEXT,
    expires_at DATETIME NOT NULL,
    consumed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `registration_otp_challenges` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    email VARCHAR(120) NOT NULL,
    phone VARCHAR(120) NOT NULL,
    purpose VARCHAR(120) NOT NULL DEFAULT 'registration',
    otp_hash TEXT NOT NULL,
    expires_at DATETIME NOT NULL,
    attempts INT DEFAULT 0,
    max_attempts INT DEFAULT 5,
    resend_count INT DEFAULT 0,
    last_sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    email_verified INT DEFAULT 0,
    mobile_verified INT DEFAULT 0,
    email_delivery_status VARCHAR(500) DEFAULT 'pending',
    sms_delivery_status VARCHAR(500) DEFAULT 'pending',
    consumed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pending_registrations` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    role TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email VARCHAR(120) NOT NULL,
    mobile_number TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    dream_college TEXT,
    requested_code TEXT,
    payload_json TEXT,
    terms_accepted INT NOT NULL DEFAULT 0,
    terms_version TEXT NOT NULL,
    privacy_version TEXT NOT NULL,
    terms_accepted_at DATETIME NOT NULL,
    verification_token_hash VARCHAR(255) UNIQUE NOT NULL,
    otp_hash TEXT NOT NULL,
    otp_expires_at DATETIME NOT NULL,
    attempts INT DEFAULT 0,
    max_attempts INT DEFAULT 5,
    resend_count INT DEFAULT 0,
    last_sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    email_verified INT DEFAULT 0,
    email_delivery_status VARCHAR(500) DEFAULT 'pending',
    brevo_message_id TEXT,
    expires_at DATETIME NOT NULL,
    consumed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `password_reset_tokens` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    email TEXT NOT NULL,
    token_hash VARCHAR(255) UNIQUE NOT NULL,
    expires_at DATETIME NOT NULL,
    used_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `two_factor_challenges` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    challenge_id VARCHAR(120) UNIQUE NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    otp_hash TEXT NOT NULL,
    method VARCHAR(500) DEFAULT 'email_otp',
    attempts INT DEFAULT 0,
    expires_at DATETIME NOT NULL,
    verified TINYINT(1) DEFAULT 0,
    ip_address TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `login_activity_logs` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT,
    identifier VARCHAR(120),
    role TEXT,
    event_type TEXT NOT NULL,
    status TEXT NOT NULL,
    reason TEXT,
    ip_address TEXT,
    user_agent TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `counselling_authorities` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(255) UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    official_website TEXT,
    is_active TINYINT(1) DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    state VARCHAR(500) DEFAULT 'Central',
    stream VARCHAR(500) DEFAULT 'Engineering',
    level VARCHAR(500) DEFAULT 'National',
    quota_scope VARCHAR(500) DEFAULT 'All India',
    exam_codes TEXT,
    participating_inst_count INT DEFAULT 0,
    contact_helpline TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `colleges` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name TEXT NOT NULL,
    short_name TEXT,
    code TEXT,
    university TEXT,
    state TEXT NOT NULL,
    city TEXT,
    college_type VARCHAR(500) NOT NULL DEFAULT 'State Govt Autonomous',
    nirf_rank INT,
    website TEXT,
    logo_url TEXT,
    rating DOUBLE DEFAULT 4.5,
    chance TEXT,
    insider TINYINT(1) DEFAULT 1,
    campus_video_url TEXT,
    placement_video_url TEXT,
    hostel_video_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `branches` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    degree VARCHAR(500) DEFAULT 'B.Tech',
    duration_years INT DEFAULT 4,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cutoff_records` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    authority_code VARCHAR(120) NOT NULL,
    academic_year INT NOT NULL,
    college_name VARCHAR(120) NOT NULL,
    branch_code VARCHAR(120) NOT NULL,
    branch_name TEXT NOT NULL,
    category VARCHAR(120) NOT NULL,
    gender_pool VARCHAR(500) DEFAULT 'Gender-Neutral',
    quota VARCHAR(120) NOT NULL,
    round_number INT NOT NULL,
    round_name VARCHAR(500) DEFAULT 'Round 1',
    opening_rank INT,
    closing_rank INT NOT NULL,
    seat_type VARCHAR(500) DEFAULT 'General',
    data_source TEXT NOT NULL,
    verified_date DATE DEFAULT (DATE('now')),
    is_verified TINYINT(1) DEFAULT 1,
    version INT DEFAULT 1,
    status VARCHAR(500) DEFAULT 'published',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    institute_id TEXT,
    exam_type VARCHAR(500) DEFAULT 'JEE Main',
    exam_code VARCHAR(120) DEFAULT 'JEE_MAIN',
    course_name TEXT,
    degree_type VARCHAR(500) DEFAULT 'B.Tech',
    city TEXT,
    state TEXT,
    college_type TEXT,
    opening_score DOUBLE,
    closing_score DOUBLE,
    closing_percentile DOUBLE,
    seat_availability INT,
    allotment_status TEXT,
    source_attribution TEXT,
    source_url VARCHAR(500) DEFAULT 'https://josaa.nic.in',
    confidence_level VARCHAR(500) DEFAULT 'Verified Historical',
    annual_tuition_fees INT,
    hostel_fees INT,
    total_course_fees INT,
    avg_package_lpa DOUBLE,
    highest_package_lpa DOUBLE,
    nirf_rank INT,
    accreditation TEXT,
    stream TEXT NULL,
    institute_type TEXT NULL,
    verified_by TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `data_sources` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    authority_code TEXT NOT NULL,
    academic_year INT NOT NULL,
    source_name TEXT NOT NULL,
    source_url TEXT,
    file_name TEXT,
    record_count INT DEFAULT 0,
    version INT DEFAULT 1,
    status VARCHAR(500) DEFAULT 'active',
    uploaded_by VARCHAR(500) DEFAULT 'Admin',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `student_predictions` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    student_email TEXT,
    exam TEXT NOT NULL,
    rank INT NOT NULL,
    category TEXT NOT NULL,
    gender VARCHAR(500) DEFAULT 'Gender-Neutral',
    home_state TEXT NOT NULL,
    quota VARCHAR(500) DEFAULT 'AI',
    preferred_branch TEXT,
    results_count INT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `saved_colleges` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    student_email TEXT NOT NULL,
    college_name TEXT NOT NULL,
    branch_name TEXT NOT NULL,
    chance_level TEXT,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `seniors` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT,
    name TEXT NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    phone TEXT,
    college_name TEXT NOT NULL,
    university TEXT,
    branch TEXT NOT NULL,
    year_of_study TEXT NOT NULL,
    bio TEXT,
    expertise TEXT,
    achievements TEXT,
    languages VARCHAR(500) DEFAULT 'English, Hindi',
    avatar_url VARCHAR(500) DEFAULT '/images/mentor_hero.jpg',
    session_duration INT DEFAULT 30,
    session_price INT DEFAULT 99,
    is_verified TINYINT(1) DEFAULT 0,
    rating DOUBLE DEFAULT 4.9,
    review_count INT DEFAULT 0,
    status VARCHAR(500) DEFAULT 'active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    mentor_code TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `senior_availability` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    senior_id BIGINT UNSIGNED NOT NULL,
    available_date DATE NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    slot_duration INT DEFAULT 30,
    is_booked TINYINT(1) DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `senior_bookings` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    booking_code VARCHAR(255) UNIQUE NOT NULL,
    senior_id BIGINT UNSIGNED NOT NULL,
    student_name TEXT NOT NULL,
    student_email TEXT NOT NULL,
    student_phone TEXT NOT NULL,
    student_rank TEXT,
    student_category TEXT,
    student_state TEXT,
    topics_to_discuss TEXT NOT NULL,
    session_date DATE NOT NULL,
    session_time VARCHAR(120) NOT NULL,
    duration_minutes INT DEFAULT 30,
    price INT DEFAULT 99,
    payment_status VARCHAR(500) DEFAULT 'paid',
    status VARCHAR(500) DEFAULT 'confirmed',
    zoom_meeting_id TEXT,
    zoom_join_url TEXT,
    zoom_passcode TEXT,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `zoom_meetings` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    booking_id BIGINT UNSIGNED,
    meeting_id TEXT NOT NULL,
    topic TEXT NOT NULL,
    start_time TEXT,
    duration INT NOT NULL,
    join_url TEXT NOT NULL,
    start_url TEXT,
    password TEXT,
    status VARCHAR(500) DEFAULT 'scheduled',
    is_manual TINYINT(1) DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (booking_id) REFERENCES senior_bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `session_feedback` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    booking_id INT,
    senior_id BIGINT UNSIGNED NOT NULL,
    student_name TEXT NOT NULL,
    student_email TEXT,
    rating INT NOT NULL,
    feedback_text TEXT,
    is_verified_session TINYINT(1) DEFAULT 1,
    moderation_status VARCHAR(500) DEFAULT 'published',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `counsellor_feedback` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    request_id INT,
    counsellor_email TEXT NOT NULL,
    student_name TEXT NOT NULL,
    student_email TEXT NOT NULL,
    rating INT NOT NULL,
    feedback_text TEXT,
    is_private TINYINT(1) DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mentor_reviews` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    session_id BIGINT UNSIGNED UNIQUE NOT NULL,
    senior_id BIGINT UNSIGNED NOT NULL,
    student_name TEXT NOT NULL,
    student_email TEXT NOT NULL,
    overall_rating INT NOT NULL,
    communication_rating INT NOT NULL,
    knowledge_rating INT NOT NULL,
    helpfulness_rating INT NOT NULL,
    review_text TEXT,
    session_date DATE NOT NULL,
    is_verified_session TINYINT(1) DEFAULT 1,
    moderation_status VARCHAR(500) DEFAULT 'published',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE,
    FOREIGN KEY (session_id) REFERENCES senior_bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `counselling_services` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    service_code VARCHAR(255) UNIQUE NOT NULL,
    title TEXT NOT NULL,
    tagline TEXT,
    description TEXT NOT NULL,
    what_is_included TEXT NOT NULL,
    who_should_purchase TEXT NOT NULL,
    expected_deliverables TEXT NOT NULL,
    price INT NOT NULL,
    original_price INT,
    estimated_completion_days INT DEFAULT 3,
    assigned_expert_type VARCHAR(500) DEFAULT 'Senior Admissions Counsellor',
    is_active TINYINT(1) DEFAULT 1,
    display_order INT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    usps TEXT,
    session_info TEXT,
    support_duration TEXT,
    usp_points TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `service_purchases` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id VARCHAR(255) UNIQUE NOT NULL,
    service_id BIGINT UNSIGNED NOT NULL,
    student_name TEXT NOT NULL,
    student_email VARCHAR(255) NOT NULL,
    student_phone TEXT NOT NULL,
    amount_paid INT NOT NULL,
    currency VARCHAR(500) DEFAULT 'INR',
    payment_status VARCHAR(500) NOT NULL DEFAULT 'Pending Payment',
    payment_gateway_ref TEXT,
    order_status VARCHAR(255) NOT NULL DEFAULT 'Request Submitted',
    assigned_counsellor_id INT,
    assigned_counsellor_name TEXT,
    assigned_counsellor_email TEXT,
    intake_submitted TINYINT(1) DEFAULT 0,
    deliverables_url TEXT,
    student_notes TEXT,
    internal_admin_notes TEXT,
    completed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (service_id) REFERENCES counselling_services(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `choice_filling_cases` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    purchase_id BIGINT UNSIGNED UNIQUE,
    student_name TEXT NOT NULL,
    student_email TEXT NOT NULL,
    student_phone TEXT NOT NULL,
    exam VARCHAR(500) DEFAULT 'JEE Main',
    rank INT NOT NULL,
    category VARCHAR(500) DEFAULT 'OPEN',
    home_state TEXT NOT NULL,
    gender VARCHAR(500) DEFAULT 'Gender-Neutral',
    counselling_authority VARCHAR(500) DEFAULT 'UPTAC',
    preferred_colleges TEXT,
    preferred_branches TEXT,
    preferred_locations TEXT,
    college_type_pref VARCHAR(500) DEFAULT 'Government & Autonomous',
    fee_budget TEXT,
    placement_expectation TEXT,
    career_goals TEXT,
    status VARCHAR(500) DEFAULT 'reviewing',
    assigned_counsellor_name VARCHAR(500) DEFAULT 'Senior Guidance Team',
    assigned_counsellor_email TEXT,
    disclaimer_accepted TINYINT(1) DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (purchase_id) REFERENCES service_purchases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `choice_filling_recommendations` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    case_id BIGINT UNSIGNED NOT NULL,
    version INT DEFAULT 1,
    counsellor_summary TEXT NOT NULL,
    total_choices INT DEFAULT 0,
    ambitious_count INT DEFAULT 0,
    realistic_count INT DEFAULT 0,
    safe_count INT DEFAULT 0,
    is_finalized TINYINT(1) DEFAULT 0,
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES choice_filling_cases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `choice_filling_colleges` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    recommendation_id BIGINT UNSIGNED NOT NULL,
    priority_order INT NOT NULL,
    college_name TEXT NOT NULL,
    branch_name TEXT NOT NULL,
    category_tier TEXT NOT NULL,
    closing_rank_trend INT,
    why_recommended TEXT NOT NULL,
    placement_highlights TEXT,
    avg_annual_fee TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (recommendation_id) REFERENCES choice_filling_recommendations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `choice_filling_requests` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    student_name TEXT NOT NULL,
    student_email TEXT NOT NULL,
    student_phone TEXT NOT NULL,
    exam VARCHAR(500) DEFAULT 'JEE Main',
    rank INT NOT NULL,
    category VARCHAR(500) DEFAULT 'OPEN',
    home_state TEXT NOT NULL,
    preferred_branches TEXT,
    preferred_colleges TEXT,
    preferred_cities TEXT,
    college_type_pref VARCHAR(500) DEFAULT 'Government & Autonomous',
    fee_budget TEXT,
    placement_expectation TEXT,
    career_goals TEXT,
    status VARCHAR(500) DEFAULT 'requested',
    assigned_counsellor VARCHAR(500) DEFAULT 'Senior Guidance Team',
    assigned_counsellor_email TEXT,
    notes TEXT,
    final_choice_list TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `counselling_messages` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    request_id BIGINT UNSIGNED NOT NULL,
    sender_role TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (request_id) REFERENCES choice_filling_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `college_reviews` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    college_name TEXT NOT NULL,
    category_tag TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    video_url TEXT NOT NULL,
    poster_url VARCHAR(500) DEFAULT '/images/insider_campus.jpg',
    duration_mins INT DEFAULT 12,
    is_premium TINYINT(1) DEFAULT 0,
    uploaded_by_senior TEXT,
    rating DOUBLE DEFAULT 4.9,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `subscriptions` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    student_email VARCHAR(255) UNIQUE NOT NULL,
    plan_name VARCHAR(500) NOT NULL DEFAULT 'Senior Insider',
    amount INT DEFAULT 499,
    status VARCHAR(500) DEFAULT 'active',
    payment_id INT,
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reporting_assistance_requests` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    student_name TEXT NOT NULL,
    student_email TEXT NOT NULL,
    student_phone TEXT NOT NULL,
    allotted_college TEXT NOT NULL,
    allotted_branch TEXT NOT NULL,
    counselling_round VARCHAR(500) DEFAULT 'Round 1',
    expected_reporting_date DATE NOT NULL,
    assigned_senior_id INT,
    assigned_senior_name VARCHAR(500) DEFAULT 'Pending Assignment',
    assigned_senior_phone TEXT,
    status VARCHAR(500) DEFAULT 'pending',
    checklist_provided TINYINT(1) DEFAULT 1,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `senior_experience_videos` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    title TEXT NOT NULL,
    college_name VARCHAR(255) NOT NULL,
    senior_id INT,
    senior_name TEXT NOT NULL,
    senior_email TEXT,
    senior_branch TEXT,
    senior_year TEXT,
    senior_avatar VARCHAR(500) DEFAULT '/images/mentor_hero.jpg',
    category VARCHAR(255) NOT NULL,
    description TEXT,
    video_url TEXT NOT NULL,
    video_filename TEXT,
    thumbnail_url VARCHAR(500) DEFAULT '/images/insider_campus.jpg',
    duration VARCHAR(500) DEFAULT '08:45',
    views INT DEFAULT 0,
    status VARCHAR(255) DEFAULT 'approved',
    moderation_notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hackathons` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    title TEXT NOT NULL,
    organizer TEXT NOT NULL,
    category TEXT NOT NULL,
    domain TEXT NOT NULL,
    description TEXT NOT NULL,
    eligibility VARCHAR(500) DEFAULT 'Open to All College Students',
    participation_type VARCHAR(500) DEFAULT 'Team (2-4)',
    mode VARCHAR(500) DEFAULT 'Online',
    location VARCHAR(500) DEFAULT 'Pan India',
    registration_deadline DATE NOT NULL,
    event_start_date DATE,
    event_end_date DATE,
    prize_money VARCHAR(500) DEFAULT 'Cash Prizes + Certificates',
    registration_url TEXT NOT NULL,
    official_website TEXT,
    status VARCHAR(500) DEFAULT 'Open',
    is_featured TINYINT(1) DEFAULT 0,
    source_type VARCHAR(500) DEFAULT 'curated',
    verification_status VARCHAR(500) DEFAULT 'verified',
    submitted_by_email TEXT,
    last_verified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    views_count INT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    external_id TEXT,
    source_key VARCHAR(500) DEFAULT 'curated',
    prize_pool TEXT,
    rewards TEXT,
    team_size TEXT,
    registration_fee VARCHAR(500) DEFAULT 'Free',
    skills_categories TEXT,
    problem_statements TEXT,
    source_url TEXT,
    banner_url TEXT,
    thumbnail_url TEXT,
    last_updated_date DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `saved_hackathons` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    student_email TEXT NOT NULL,
    hackathon_id BIGINT UNSIGNED NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `opportunities` (
    id VARCHAR(255) PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    organiser TEXT,
    organizer TEXT,
    source_platform VARCHAR(255) NOT NULL,
    source_ids TEXT,
    source_urls TEXT,
    original_registration_url TEXT NOT NULL,
    opportunity_type VARCHAR(120) NOT NULL DEFAULT 'Hackathon',
    registration_status VARCHAR(255) NOT NULL DEFAULT 'Open',
    registration_start DATETIME,
    registration_deadline DATETIME,
    event_start_date DATETIME,
    event_end_date DATETIME,
    prize_details TEXT,
    prize TEXT,
    prize_amount INT DEFAULT 0,
    eligibility TEXT,
    team_size TEXT,
    participation_fee VARCHAR(500) DEFAULT 'Free',
    is_free TINYINT(1) DEFAULT 1,
    mode VARCHAR(255) DEFAULT 'Online',
    city TEXT,
    location TEXT,
    category VARCHAR(120),
    skills TEXT,
    views_count INT DEFAULT 0,
    is_featured TINYINT(1) DEFAULT 0,
    featured TINYINT(1) DEFAULT 0,
    first_discovered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_synced_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    source_metadata TEXT,
    competition_type TEXT,
    official_website TEXT,
    banner_image TEXT,
    event_date DATETIME,
    prize_pool TEXT,
    source_name TEXT,
    source_url TEXT,
    created_at DATETIME,
    updated_at DATETIME,
    last_verified_at DATETIME,
    is_active TINYINT(1) DEFAULT 1,
    data_quality_flag TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `saved_opportunities` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    student_email VARCHAR(255) NOT NULL,
    opportunity_id VARCHAR(255) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
    UNIQUE(student_email, opportunity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `documents` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    student_email VARCHAR(120) NOT NULL,
    doc_type TEXT NOT NULL,
    original_name TEXT NOT NULL,
    stored_filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INT NOT NULL,
    share_with_counsellor TINYINT(1) DEFAULT 1,
    status VARCHAR(120) DEFAULT 'active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payments` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id VARCHAR(255) UNIQUE NOT NULL,
    idempotency_key VARCHAR(255) UNIQUE,
    gateway VARCHAR(500) DEFAULT 'mock',
    gateway_payment_id TEXT,
    student_email TEXT NOT NULL,
    item_type TEXT NOT NULL,
    item_ref_id TEXT,
    gross_amount INT NOT NULL,
    discount_amount INT DEFAULT 0,
    net_amount INT NOT NULL,
    coupon_code TEXT,
    currency VARCHAR(500) DEFAULT 'INR',
    status VARCHAR(500) DEFAULT 'created',
    refund_id VARCHAR(255) NULL,
    refund_status VARCHAR(60) DEFAULT 'none',
    refund_amount INT DEFAULT 0,
    refund_reason TEXT,
    receipt_number TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `coupons` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(255) UNIQUE NOT NULL,
    description TEXT,
    discount_type VARCHAR(500) NOT NULL DEFAULT 'percent',
    discount_value INT NOT NULL,
    min_order_amount INT DEFAULT 0,
    max_discount INT,
    usage_limit INT DEFAULT 100,
    used_count INT DEFAULT 0,
    per_user_limit INT DEFAULT 1,
    applicable_item_type VARCHAR(500) DEFAULT 'all',
    is_automatic TINYINT(1) DEFAULT 0,
    valid_until DATE,
    is_active TINYINT(1) DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `coupon_reservations` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    coupon_id BIGINT UNSIGNED NOT NULL,
    coupon_code VARCHAR(255) NOT NULL,
    student_email VARCHAR(255) NOT NULL,
    order_id VARCHAR(255) UNIQUE NOT NULL,
    idempotency_key VARCHAR(255) NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'reserved',
    expires_at DATETIME NOT NULL,
    redeemed_at DATETIME NULL,
    released_at DATETIME NULL,
    release_reason VARCHAR(255) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_coupon_res_coupon_status (coupon_id, status, expires_at),
    INDEX idx_coupon_res_user (student_email, coupon_code, status, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payment_reconciliations` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id VARCHAR(255) NOT NULL,
    gateway_payment_id VARCHAR(255) NOT NULL,
    student_email VARCHAR(255) NOT NULL,
    coupon_code VARCHAR(255) NULL,
    reservation_id BIGINT UNSIGNED NULL,
    amount INT NOT NULL,
    currency VARCHAR(16) NOT NULL DEFAULT 'INR',
    source VARCHAR(40) NOT NULL,
    reason_code VARCHAR(80) NOT NULL,
    reason_message TEXT NOT NULL,
    reconciliation_status VARCHAR(40) NOT NULL DEFAULT 'pending_refund',
    refund_reference VARCHAR(255) NULL,
    resolved_by VARCHAR(255) NULL,
    resolved_at DATETIME NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_recon_order_payment (order_id, gateway_payment_id),
    INDEX idx_recon_status (reconciliation_status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `referrals` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    referrer_email TEXT NOT NULL,
    referee_email VARCHAR(255) UNIQUE NOT NULL,
    referral_code TEXT NOT NULL,
    status VARCHAR(500) DEFAULT 'signed_up',
    reward_points INT DEFAULT 100,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    qualified_at DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notifications` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_email VARCHAR(120) NOT NULL,
    category TEXT NOT NULL,
    channel VARCHAR(500) DEFAULT 'in_app',
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    action_url TEXT,
    is_read TINYINT(1) DEFAULT 0,
    delivery_status VARCHAR(500) DEFAULT 'delivered',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notification_preferences` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_email VARCHAR(255) UNIQUE NOT NULL,
    in_app_enabled TINYINT(1) DEFAULT 1,
    email_enabled TINYINT(1) DEFAULT 1,
    sms_enabled TINYINT(1) DEFAULT 0,
    whatsapp_enabled TINYINT(1) DEFAULT 0,
    counselling_alerts TINYINT(1) DEFAULT 1,
    hackathon_alerts TINYINT(1) DEFAULT 1,
    promotional_alerts TINYINT(1) DEFAULT 1,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_interactions` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_email TEXT,
    detected_domain TEXT NOT NULL,
    prompt TEXT NOT NULL,
    response TEXT NOT NULL,
    sources_json TEXT,
    feedback_rating TEXT,
    feedback_comment TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chat_conversations` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED,
    user_email TEXT,
    session_key VARCHAR(120),
    title VARCHAR(500) DEFAULT 'MyCollegio AI Guidance',
    domain VARCHAR(500) DEFAULT 'general',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chat_messages` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    conversation_id BIGINT UNSIGNED NOT NULL,
    sender TEXT NOT NULL,
    message TEXT NOT NULL,
    sources_json TEXT,
    model_used TEXT,
    interaction_id INT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cms_items` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(255) UNIQUE NOT NULL,
    content_type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    status VARCHAR(500) DEFAULT 'published',
    version INT DEFAULT 1,
    author_email TEXT,
    publish_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audit_logs` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    actor_id INT,
    actor_email TEXT,
    actor_role TEXT,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    outcome VARCHAR(500) DEFAULT 'success',
    metadata TEXT,
    ip_address TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `external_sources` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    source_key VARCHAR(255) UNIQUE NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    authority_code TEXT,
    base_url TEXT NOT NULL,
    api_endpoint TEXT,
    source_type TEXT NOT NULL,
    auth_type VARCHAR(500) DEFAULT 'none',
    sync_frequency_hours INT DEFAULT 6,
    last_sync_at DATETIME,
    last_successful_sync_at DATETIME,
    sync_status VARCHAR(500) DEFAULT 'idle',
    error_message TEXT,
    is_active TINYINT(1) DEFAULT 1,
    health_status VARCHAR(500) DEFAULT 'healthy',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    module VARCHAR(500) DEFAULT 'counselling',
    integration_type VARCHAR(500) DEFAULT 'official_portal',
    sync_frequency_minutes INT DEFAULT 360,
    last_synced_at DATETIME,
    last_sync_status VARCHAR(500) DEFAULT 'idle',
    total_items_discovered INT DEFAULT 0,
    total_items_updated INT DEFAULT 0,
    config TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `source_sync_logs` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    source_id INT,
    source_key VARCHAR(120) NOT NULL,
    sync_type TEXT NOT NULL,
    status TEXT NOT NULL,
    items_discovered INT DEFAULT 0,
    items_updated INT DEFAULT 0,
    items_queued_verification INT DEFAULT 0,
    duplicates_skipped INT DEFAULT 0,
    errors_count INT DEFAULT 0,
    log_details TEXT,
    duration_ms INT DEFAULT 0,
    triggered_by VARCHAR(500) DEFAULT 'scheduled_cron',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hackathon_source_mappings` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    hackathon_id INT NOT NULL,
    source_id INT,
    source_key VARCHAR(255) NOT NULL,
    external_id VARCHAR(255) NOT NULL,
    source_url TEXT NOT NULL,
    checksum TEXT,
    raw_payload TEXT,
    last_synced_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(source_key, external_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `counselling_notifications` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    authority_code VARCHAR(120) NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    notice_date DATE NOT NULL,
    category VARCHAR(500) DEFAULT 'general',
    is_revised_schedule TINYINT(1) DEFAULT 0,
    pdf_url TEXT,
    official_source_url TEXT NOT NULL,
    academic_year INT DEFAULT 2026,
    verification_status VARCHAR(500) DEFAULT 'verified',
    verified_at DATETIME,
    verified_by_email TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    exam_code TEXT,
    state TEXT,
    stream VARCHAR(500) DEFAULT 'Engineering'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `counselling_schedules` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    authority_code TEXT NOT NULL,
    academic_year INT DEFAULT 2026,
    round_number INT DEFAULT 1,
    event_name TEXT NOT NULL,
    start_time DATETIME NOT NULL,
    end_time DATETIME NOT NULL,
    is_revised TINYINT(1) DEFAULT 0,
    revision_notes TEXT,
    official_source_url TEXT NOT NULL,
    verification_status VARCHAR(500) DEFAULT 'verified',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    exam_code TEXT,
    state TEXT,
    stream VARCHAR(500) DEFAULT 'Engineering',
    process_code TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `counselling_seat_matrices` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    authority_code TEXT NOT NULL,
    academic_year INT DEFAULT 2026,
    college_name TEXT NOT NULL,
    branch_name TEXT NOT NULL,
    category VARCHAR(500) DEFAULT 'OPEN',
    quota VARCHAR(500) DEFAULT 'AI',
    seat_capacity INT NOT NULL,
    vacant_seats INT DEFAULT 0,
    round_number INT DEFAULT 1,
    official_source_url TEXT NOT NULL,
    verification_status VARCHAR(500) DEFAULT 'verified',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    exam_code TEXT,
    state TEXT,
    course_code TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `data_verification_queue` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    entity_type VARCHAR(120) NOT NULL,
    source_key TEXT NOT NULL,
    external_id TEXT,
    title TEXT NOT NULL,
    extracted_data TEXT NOT NULL,
    original_source_url TEXT NOT NULL,
    confidence_score DOUBLE DEFAULT 0.90,
    uncertainty_reason TEXT,
    status VARCHAR(120) DEFAULT 'pending',
    reviewed_by_email TEXT,
    admin_notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    reviewed_at DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `entrance_exams` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    exam_code VARCHAR(120) UNIQUE NOT NULL,
    name TEXT NOT NULL,
    conducting_body TEXT NOT NULL,
    category VARCHAR(120) NOT NULL,
    level VARCHAR(120) NOT NULL DEFAULT 'National',
    official_website TEXT NOT NULL,
    description TEXT,
    frequency TEXT,
    mode TEXT,
    scoring_system TEXT,
    qualifying_criteria TEXT,
    participating_institutions_count INT DEFAULT 0,
    is_active TINYINT(1) DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `exam_notifications` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    exam_code VARCHAR(120) NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    notice_date DATE NOT NULL,
    category VARCHAR(500) DEFAULT 'general',
    pdf_url TEXT,
    official_source_url TEXT NOT NULL,
    academic_year INT DEFAULT 2026,
    is_active TINYINT(1) DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (exam_code) REFERENCES entrance_exams(exam_code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `exam_schedules` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    exam_code VARCHAR(120) NOT NULL,
    academic_year INT DEFAULT 2026,
    session_name VARCHAR(500) DEFAULT 'Session 1',
    event_name TEXT NOT NULL,
    start_date DATETIME NOT NULL,
    end_date DATETIME NOT NULL,
    is_revised TINYINT(1) DEFAULT 0,
    revision_notes TEXT,
    official_source_url TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (exam_code) REFERENCES entrance_exams(exam_code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `exam_results_information` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    exam_code VARCHAR(120) NOT NULL,
    academic_year INT DEFAULT 2026,
    session_name TEXT,
    announcement_date DATE,
    total_candidates INT,
    cutoffs_json TEXT,
    rank_system_details TEXT,
    scorecard_portal_url TEXT,
    official_source_url TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (exam_code) REFERENCES entrance_exams(exam_code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `counselling_processes` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    authority_code VARCHAR(120) NOT NULL,
    process_code VARCHAR(255) UNIQUE NOT NULL,
    title TEXT NOT NULL,
    stream VARCHAR(120) NOT NULL,
    quota_type TEXT NOT NULL,
    exam_codes TEXT NOT NULL,
    rounds_count INT DEFAULT 6,
    choice_filling_rules TEXT,
    seat_allotment_rules TEXT,
    reporting_rules TEXT,
    stray_vacancy_rules TEXT,
    official_portal_url TEXT NOT NULL,
    academic_year INT DEFAULT 2026,
    is_active TINYINT(1) DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `participating_institutions` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    authority_code VARCHAR(120) NOT NULL,
    institution_name TEXT NOT NULL,
    institution_type VARCHAR(120) NOT NULL,
    state VARCHAR(120) NOT NULL,
    city TEXT,
    official_website TEXT,
    intake_capacity INT DEFAULT 0,
    nirf_rank INT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admission_courses` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    stream TEXT NOT NULL,
    course_code VARCHAR(255) UNIQUE NOT NULL,
    course_name TEXT NOT NULL,
    duration_years DOUBLE NOT NULL DEFAULT 4,
    degree_type TEXT NOT NULL,
    eligibility_summary TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `counselling_cutoffs` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    authority_code VARCHAR(120) NOT NULL,
    exam_code TEXT NOT NULL,
    academic_year INT DEFAULT 2026,
    round_number INT NOT NULL,
    institution_name TEXT NOT NULL,
    course_name TEXT NOT NULL,
    quota VARCHAR(120) NOT NULL DEFAULT 'AI',
    category VARCHAR(120) NOT NULL DEFAULT 'OPEN',
    opening_rank INT,
    closing_rank INT NOT NULL,
    seat_pool VARCHAR(500) DEFAULT 'Gender-Neutral',
    official_source_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `university_admissions` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    university_code VARCHAR(255) UNIQUE NOT NULL,
    university_name TEXT NOT NULL,
    state VARCHAR(120) NOT NULL,
    university_type VARCHAR(120) NOT NULL,
    official_website TEXT NOT NULL,
    admission_portal_url TEXT NOT NULL,
    cuet_mode VARCHAR(500) NOT NULL DEFAULT 'CUET UG',
    courses_offered_json TEXT,
    cuet_subject_requirements_json TEXT,
    eligibility_criteria TEXT,
    application_deadline DATETIME,
    merit_list_status VARCHAR(500) DEFAULT 'Upcoming',
    counselling_mode VARCHAR(500) DEFAULT 'Decentralized University Portal',
    fee_structure_summary TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `official_documents` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    entity_type VARCHAR(120) NOT NULL,
    entity_code VARCHAR(120) NOT NULL,
    title TEXT NOT NULL,
    academic_year INT DEFAULT 2026,
    original_document_url TEXT NOT NULL,
    checksum TEXT,
    file_size_bytes INT,
    published_date DATE,
    retrieved_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `official_announcements` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    source_key TEXT NOT NULL,
    source_name TEXT NOT NULL,
    authority_code TEXT NOT NULL,
    exam_or_counselling TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    announcement_category VARCHAR(120) NOT NULL DEFAULT 'Engineering Counselling',
    is_important TINYINT(1) DEFAULT 1,
    is_urgent_deadline TINYINT(1) DEFAULT 0,
    published_date DATE,
    deadline_date DATE,
    official_source_url TEXT NOT NULL,
    checksum TEXT NOT NULL,
    verification_status VARCHAR(500) NOT NULL DEFAULT 'verified',
    source_health VARCHAR(500) DEFAULT 'online',
    is_expired TINYINT(1) DEFAULT 0,
    last_verified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cutoff_categories` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(255) UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    description TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cutoff_rounds` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    authority_code VARCHAR(255) NOT NULL,
    academic_year INT NOT NULL,
    round_number INT NOT NULL,
    round_name TEXT NOT NULL,
    UNIQUE(authority_code, academic_year, round_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `college_fees` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    college_id BIGINT UNSIGNED,
    college_name VARCHAR(255) UNIQUE NOT NULL,
    annual_tuition_fees INT,
    hostel_fees INT,
    total_course_fees INT,
    currency VARCHAR(500) DEFAULT 'INR',
    scholarship_info TEXT,
    source_url TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `college_rankings` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    college_id BIGINT UNSIGNED,
    college_name VARCHAR(255) NOT NULL,
    ranking_body VARCHAR(255) DEFAULT 'NIRF',
    academic_year INT DEFAULT 2025,
    nirf_rank INT,
    accreditation TEXT,
    avg_package_lpa DOUBLE,
    highest_package_lpa DOUBLE,
    placement_summary TEXT,
    source_url TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(college_name, ranking_body, academic_year),
    FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cutoff_import_logs` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    import_date DATETIME DEFAULT CURRENT_TIMESTAMP,
    source_name TEXT NOT NULL,
    source_url TEXT,
    examination TEXT NOT NULL,
    academic_year INT,
    total_records INT DEFAULT 0,
    successful_records INT DEFAULT 0,
    failed_records INT DEFAULT 0,
    duplicate_records INT DEFAULT 0,
    verification_status VARCHAR(500) DEFAULT 'verified',
    notes TEXT,
    triggered_by VARCHAR(500) DEFAULT 'system_seed',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hackathons_competitions_cache` (
    id VARCHAR(255) PRIMARY KEY,
    source_api_name VARCHAR(120) NOT NULL,
    original_api_record_id VARCHAR(255) NOT NULL,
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
    mode VARCHAR(500) DEFAULT 'Online',
    location TEXT,
    raw_response_json TEXT NOT NULL,
    first_fetched_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    data_expiry_time DATETIME,
    is_active TINYINT(1) DEFAULT 1,
    UNIQUE(source_api_name, original_api_record_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `provider_sync_state` (
    provider_key VARCHAR(255) PRIMARY KEY,
    display_name TEXT NOT NULL,
    last_successful_sync_at TEXT,
    next_eligible_sync_at TEXT,
    last_attempt_at TEXT,
    last_result VARCHAR(500) DEFAULT 'never_run',
    last_error TEXT,
    total_api_requests INT DEFAULT 0,
    failed_attempts INT DEFAULT 0,
    consecutive_failures INT DEFAULT 0,
    retry_after_at TEXT,
    total_cached_records INT DEFAULT 0,
    last_new_count INT DEFAULT 0,
    last_updated_count INT DEFAULT 0,
    last_expired_count INT DEFAULT 0,
    lock_owner TEXT,
    lock_acquired_at TEXT,
    lock_expires_at TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `opportunity_expiry_audit_logs` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    record_id VARCHAR(120) NOT NULL,
    source_table VARCHAR(120) NOT NULL,
    title TEXT NOT NULL,
    provider TEXT,
    registration_deadline TEXT NOT NULL,
    grace_period_expired_at TEXT NOT NULL,
    deleted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    sync_run_id TEXT,
    reason VARCHAR(500) DEFAULT 'deadline_passed_48h'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX IF NOT EXISTS `idx_user_sessions_jti` ON `user_sessions` (token_jti, revoked);
CREATE INDEX IF NOT EXISTS `idx_user_sessions_user` ON `user_sessions` (user_id);
CREATE INDEX IF NOT EXISTS `idx_student_profiles_uid` ON `student_profiles` (user_id);
CREATE INDEX IF NOT EXISTS `idx_mentor_profiles_status` ON `mentor_profiles` (approval_status);
CREATE INDEX IF NOT EXISTS `idx_email_ver_hash` ON `email_verification_tokens` (token_hash);
CREATE INDEX IF NOT EXISTS `idx_reg_otp_email` ON `registration_otp_challenges` (email, purpose, consumed_at);
CREATE INDEX IF NOT EXISTS `idx_reg_otp_phone` ON `registration_otp_challenges` (phone, purpose, consumed_at);
CREATE INDEX IF NOT EXISTS `idx_reg_otp_user` ON `registration_otp_challenges` (user_id, consumed_at);
CREATE INDEX IF NOT EXISTS `idx_pending_reg_email` ON `pending_registrations` (email, consumed_at);
CREATE INDEX IF NOT EXISTS `idx_pending_reg_token` ON `pending_registrations` (verification_token_hash);
CREATE INDEX IF NOT EXISTS `idx_pending_reg_expires` ON `pending_registrations` (expires_at, consumed_at);
CREATE INDEX IF NOT EXISTS `idx_pwd_reset_hash` ON `password_reset_tokens` (token_hash);
CREATE INDEX IF NOT EXISTS `idx_2fa_challenge` ON `two_factor_challenges` (challenge_id, verified);
CREATE INDEX IF NOT EXISTS `idx_login_logs_user` ON `login_activity_logs` (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS `idx_login_logs_ident` ON `login_activity_logs` (identifier, created_at DESC);
CREATE INDEX IF NOT EXISTS `idx_cutoffs_query` ON `cutoff_records` (authority_code, category, quota, closing_rank);
CREATE INDEX IF NOT EXISTS `idx_cutoffs_college` ON `cutoff_records` (college_name, branch_code);
CREATE INDEX IF NOT EXISTS `idx_senior_booking_concurrency` ON `senior_bookings` (senior_id, session_date, session_time);
CREATE INDEX IF NOT EXISTS `idx_mentor_reviews_senior` ON `mentor_reviews` (senior_id);
CREATE INDEX IF NOT EXISTS `idx_service_purchases_student` ON `service_purchases` (student_email);
CREATE INDEX IF NOT EXISTS `idx_service_purchases_status` ON `service_purchases` (order_status);
CREATE INDEX IF NOT EXISTS `idx_sev_college` ON `senior_experience_videos` (college_name);
CREATE INDEX IF NOT EXISTS `idx_sev_category` ON `senior_experience_videos` (category);
CREATE INDEX IF NOT EXISTS `idx_sev_status` ON `senior_experience_videos` (status);
CREATE INDEX IF NOT EXISTS `idx_sev_senior` ON `senior_experience_videos` (senior_id);
CREATE INDEX IF NOT EXISTS `idx_opp_type` ON `opportunities` (opportunity_type);
CREATE INDEX IF NOT EXISTS `idx_opp_platform` ON `opportunities` (source_platform);
CREATE INDEX IF NOT EXISTS `idx_opp_status` ON `opportunities` (registration_status);
CREATE INDEX IF NOT EXISTS `idx_opp_deadline` ON `opportunities` (registration_deadline);
CREATE INDEX IF NOT EXISTS `idx_opp_mode` ON `opportunities` (mode);
CREATE INDEX IF NOT EXISTS `idx_opp_free` ON `opportunities` (is_free);
CREATE INDEX IF NOT EXISTS `idx_saved_opp_student` ON `saved_opportunities` (student_email);
CREATE INDEX IF NOT EXISTS `idx_documents_student` ON `documents` (student_email, status);
CREATE INDEX IF NOT EXISTS `idx_notifications_user` ON `notifications` (user_email, is_read);
CREATE INDEX IF NOT EXISTS `idx_chat_conv_user` ON `chat_conversations` (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS `idx_chat_conv_session` ON `chat_conversations` (session_key, updated_at DESC);
CREATE INDEX IF NOT EXISTS `idx_chat_msgs_conv` ON `chat_messages` (conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS `idx_sync_logs_key` ON `source_sync_logs` (source_key, created_at DESC);
CREATE INDEX IF NOT EXISTS `idx_counselling_notices` ON `counselling_notifications` (authority_code, academic_year, notice_date DESC);
CREATE INDEX IF NOT EXISTS `idx_verif_queue` ON `data_verification_queue` (status, entity_type);
CREATE INDEX IF NOT EXISTS `idx_entrance_exams_cat` ON `entrance_exams` (category, level);
CREATE INDEX IF NOT EXISTS `idx_exam_notices` ON `exam_notifications` (exam_code, academic_year, notice_date DESC);
CREATE INDEX IF NOT EXISTS `idx_exam_schedules` ON `exam_schedules` (exam_code, academic_year);
CREATE INDEX IF NOT EXISTS `idx_counselling_proc` ON `counselling_processes` (authority_code, stream);
CREATE INDEX IF NOT EXISTS `idx_part_inst` ON `participating_institutions` (authority_code, state, institution_type);
CREATE INDEX IF NOT EXISTS `idx_counselling_cutoffs` ON `counselling_cutoffs` (authority_code, academic_year, round_number, quota, category);
CREATE INDEX IF NOT EXISTS `idx_univ_adm` ON `university_admissions` (state, university_type);
CREATE INDEX IF NOT EXISTS `idx_off_docs` ON `official_documents` (entity_type, entity_code, academic_year);
CREATE INDEX IF NOT EXISTS `idx_ann_cat_date` ON `official_announcements` (is_expired, announcement_category, published_date DESC);
CREATE INDEX IF NOT EXISTS `idx_cutoff_import_logs_date` ON `cutoff_import_logs` (created_at DESC);
CREATE INDEX IF NOT EXISTS `idx_hcc_source_active` ON `hackathons_competitions_cache` (source_api_name, is_active);
CREATE INDEX IF NOT EXISTS `idx_hcc_deadline` ON `hackathons_competitions_cache` (registration_deadline);
CREATE INDEX IF NOT EXISTS `idx_hcc_expiry` ON `hackathons_competitions_cache` (data_expiry_time);
CREATE INDEX IF NOT EXISTS `idx_opp_expiry_audit_record` ON `opportunity_expiry_audit_logs` (record_id, source_table);
CREATE INDEX IF NOT EXISTS `idx_opp_expiry_audit_deleted` ON `opportunity_expiry_audit_logs` (deleted_at);
CREATE INDEX IF NOT EXISTS `idx_opp_active_deadline` ON `opportunities` (is_active, registration_deadline);
CREATE INDEX IF NOT EXISTS `idx_opp_type_cat` ON `opportunities` (opportunity_type, category);
CREATE INDEX IF NOT EXISTS `idx_cutoffs_exam_year` ON `cutoff_records` (exam_code, academic_year, authority_code, category);

SET FOREIGN_KEY_CHECKS = 1;
