-- MyCollegio PostgreSQL (Supabase) Source Schema Export
-- Source: repository database/supabase_schema.sql (84 tables, 1000 columns, 26 FKs, 80 BIGSERIAL/SERIAL sequences)
-- Note: Live Supabase database was NOT queried; this is a sanitized repository DDL export.

-- ===================================================================
-- MYCOLLEGIO: Complete Supabase PostgreSQL Architecture
-- Auto-synchronized DDL covering Auth, RBAC, Counselling, Cutoffs & Announcements
-- ===================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS predictions (
        id BIGSERIAL PRIMARY KEY,
        exam TEXT, rank INTEGER, category TEXT, state TEXT, branch TEXT,
        timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS live_sessions (
        id BIGSERIAL PRIMARY KEY,
        college TEXT, senior_name TEXT, senior_branch TEXT, senior_avatar TEXT,
        topic TEXT, session_date TEXT, session_time TEXT,
        total_slots INTEGER DEFAULT 25, booked_slots INTEGER DEFAULT 0,
        price TEXT DEFAULT '₹99', platform TEXT DEFAULT 'Google Meet', highlights TEXT
    );

CREATE TABLE IF NOT EXISTS slot_bookings (
        id BIGSERIAL PRIMARY KEY,
        session_id INTEGER, student_name TEXT, student_phone TEXT,
        student_email TEXT, student_rank TEXT, student_doubt TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS users (
        id BIGSERIAL PRIMARY KEY,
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
        consent_accepted BOOLEAN DEFAULT TRUE,
        profile_completion INTEGER DEFAULT 25,
        referral_code TEXT UNIQUE,
        referred_by TEXT,
        reward_points INTEGER DEFAULT 0,
        status TEXT DEFAULT 'active', -- 'active', 'suspended', 'deleted'
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS otp_verifications (
        id BIGSERIAL PRIMARY KEY,
        phone TEXT NOT NULL,
        otp_hash TEXT NOT NULL,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        attempts INTEGER DEFAULT 0,
        verified BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS user_sessions (
        id BIGSERIAL PRIMARY KEY,
        token_jti TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL,
        revoked BOOLEAN DEFAULT FALSE,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        remember_me BOOLEAN DEFAULT FALSE,
        csrf_token_hash TEXT,
        ip_address TEXT,
        user_agent TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS student_profiles (
        id BIGSERIAL PRIMARY KEY,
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
        mobile_verified BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS mentor_profiles (
        id BIGSERIAL PRIMARY KEY,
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
        reviewed_at TIMESTAMP WITH TIME ZONE,
        rejection_reason TEXT,
        mobile_verified BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS admin_profiles (
        id BIGSERIAL PRIMARY KEY,
        user_id INTEGER UNIQUE NOT NULL,
        username TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        department TEXT DEFAULT 'Platform Administration',
        two_factor_method TEXT DEFAULT 'email_otp', -- 'email_otp', 'totp'
        two_factor_secret TEXT,
        last_2fa_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS roles (
        id BIGSERIAL PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        description TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS permissions (
        id BIGSERIAL PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        description TEXT
    );

CREATE TABLE IF NOT EXISTS role_permissions (
        role_code TEXT NOT NULL,
        permission_code TEXT NOT NULL,
        PRIMARY KEY (role_code, permission_code)
    );

CREATE TABLE IF NOT EXISTS email_verification_tokens (
        id BIGSERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        email TEXT NOT NULL,
        token_hash TEXT UNIQUE NOT NULL,
        otp_hash TEXT,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        consumed_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id BIGSERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        email TEXT NOT NULL,
        token_hash TEXT UNIQUE NOT NULL,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        used_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS two_factor_challenges (
        id BIGSERIAL PRIMARY KEY,
        challenge_id TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL,
        otp_hash TEXT NOT NULL,
        method TEXT DEFAULT 'email_otp',
        attempts INTEGER DEFAULT 0,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        verified BOOLEAN DEFAULT FALSE,
        ip_address TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS login_activity_logs (
        id BIGSERIAL PRIMARY KEY,
        user_id INTEGER,
        identifier TEXT,
        role TEXT,
        event_type TEXT NOT NULL, -- 'login_success', 'login_failed', 'account_locked', '2fa_sent', '2fa_failed', '2fa_verified', 'logout', 'mentor_approved', 'mentor_rejected', 'status_changed'
        status TEXT NOT NULL, -- 'success', 'failure', 'blocked'
        reason TEXT,
        ip_address TEXT,
        user_agent TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS counselling_authorities (
        id BIGSERIAL PRIMARY KEY,
        code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT,
        official_website TEXT, is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS colleges (
        id BIGSERIAL PRIMARY KEY,
        name TEXT NOT NULL, short_name TEXT, code TEXT, university TEXT,
        state TEXT NOT NULL, city TEXT,
        college_type TEXT NOT NULL DEFAULT 'State Govt Autonomous',
        nirf_rank INTEGER, website TEXT, logo_url TEXT, rating REAL DEFAULT 4.5,
        chance TEXT, insider BOOLEAN DEFAULT TRUE,
        campus_video_url TEXT, placement_video_url TEXT, hostel_video_url TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS branches (
        id BIGSERIAL PRIMARY KEY,
        code TEXT NOT NULL, name TEXT NOT NULL, degree TEXT DEFAULT 'B.Tech',
        duration_years INTEGER DEFAULT 4, created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS cutoff_records (
        id BIGSERIAL PRIMARY KEY,
        authority_code TEXT NOT NULL, academic_year INTEGER NOT NULL,
        college_name TEXT NOT NULL, branch_code TEXT NOT NULL, branch_name TEXT NOT NULL,
        category TEXT NOT NULL, gender_pool TEXT DEFAULT 'Gender-Neutral',
        quota TEXT NOT NULL, round_number INTEGER NOT NULL, round_name TEXT DEFAULT 'Round 1',
        opening_rank INTEGER, closing_rank INTEGER NOT NULL,
        seat_type TEXT DEFAULT 'General', data_source TEXT NOT NULL,
        verified_date DATE DEFAULT (CURRENT_DATE), is_verified BOOLEAN DEFAULT TRUE,
        version INTEGER DEFAULT 1, status TEXT DEFAULT 'published',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS data_sources (
        id BIGSERIAL PRIMARY KEY,
        authority_code TEXT NOT NULL, academic_year INTEGER NOT NULL,
        source_name TEXT NOT NULL, source_url TEXT, file_name TEXT,
        record_count INTEGER DEFAULT 0, version INTEGER DEFAULT 1,
        status TEXT DEFAULT 'active', uploaded_by TEXT DEFAULT 'Admin',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS student_predictions (
        id BIGSERIAL PRIMARY KEY,
        student_email TEXT, exam TEXT NOT NULL, rank INTEGER NOT NULL,
        category TEXT NOT NULL, gender TEXT DEFAULT 'Gender-Neutral',
        home_state TEXT NOT NULL, quota TEXT DEFAULT 'AI',
        preferred_branch TEXT, results_count INTEGER DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS saved_colleges (
        id BIGSERIAL PRIMARY KEY,
        student_email TEXT NOT NULL, college_name TEXT NOT NULL, branch_name TEXT NOT NULL,
        chance_level TEXT, notes TEXT, created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS seniors (
        id BIGSERIAL PRIMARY KEY,
        user_id INTEGER,
        name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT,
        college_name TEXT NOT NULL, university TEXT, branch TEXT NOT NULL,
        year_of_study TEXT NOT NULL, bio TEXT, expertise TEXT,
        achievements TEXT,
        languages TEXT DEFAULT 'English, Hindi',
        avatar_url TEXT DEFAULT '/images/mentor_hero.jpg',
        session_duration INTEGER DEFAULT 30, session_price INTEGER DEFAULT 99,
        is_verified BOOLEAN DEFAULT FALSE, rating REAL DEFAULT 4.9,
        review_count INTEGER DEFAULT 0, status TEXT DEFAULT 'active',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS senior_availability (
        id BIGSERIAL PRIMARY KEY,
        senior_id INTEGER NOT NULL, available_date DATE NOT NULL,
        start_time TEXT NOT NULL, end_time TEXT NOT NULL,
        slot_duration INTEGER DEFAULT 30, is_booked BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS senior_bookings (
        id BIGSERIAL PRIMARY KEY,
        booking_code TEXT UNIQUE NOT NULL, senior_id INTEGER NOT NULL,
        student_name TEXT NOT NULL, student_email TEXT NOT NULL, student_phone TEXT NOT NULL,
        student_rank TEXT, student_category TEXT, student_state TEXT,
        topics_to_discuss TEXT NOT NULL, session_date DATE NOT NULL, session_time TEXT NOT NULL,
        duration_minutes INTEGER DEFAULT 30, price INTEGER DEFAULT 99,
        payment_status TEXT DEFAULT 'paid',
        status TEXT DEFAULT 'confirmed', zoom_meeting_id TEXT, zoom_join_url TEXT,
        zoom_passcode TEXT, notes TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS zoom_meetings (
        id BIGSERIAL PRIMARY KEY,
        booking_id INTEGER, meeting_id TEXT NOT NULL, topic TEXT NOT NULL,
        start_time TEXT, duration INTEGER NOT NULL, join_url TEXT NOT NULL,
        start_url TEXT, password TEXT, status TEXT DEFAULT 'scheduled',
        is_manual BOOLEAN DEFAULT FALSE, created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (booking_id) REFERENCES senior_bookings(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS session_feedback (
        id BIGSERIAL PRIMARY KEY,
        booking_id INTEGER, senior_id INTEGER NOT NULL,
        student_name TEXT NOT NULL, student_email TEXT,
        rating INTEGER NOT NULL, feedback_text TEXT,
        is_verified_session BOOLEAN DEFAULT TRUE,
        moderation_status TEXT DEFAULT 'published',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS counsellor_feedback (
        id BIGSERIAL PRIMARY KEY,
        request_id INTEGER, counsellor_email TEXT NOT NULL,
        student_name TEXT NOT NULL, student_email TEXT NOT NULL,
        rating INTEGER NOT NULL, feedback_text TEXT,
        is_private BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS mentor_reviews (
        id BIGSERIAL PRIMARY KEY,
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
        is_verified_session BOOLEAN DEFAULT TRUE,
        moderation_status TEXT DEFAULT 'published',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (senior_id) REFERENCES seniors(id) ON DELETE CASCADE,
        FOREIGN KEY (session_id) REFERENCES senior_bookings(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS counselling_services (
        id BIGSERIAL PRIMARY KEY,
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
        is_active BOOLEAN DEFAULT TRUE,
        display_order INTEGER DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS service_purchases (
        id BIGSERIAL PRIMARY KEY,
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
        intake_submitted BOOLEAN DEFAULT FALSE,
        deliverables_url TEXT,
        student_notes TEXT,
        internal_admin_notes TEXT,
        completed_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (service_id) REFERENCES counselling_services(id)
    );

CREATE TABLE IF NOT EXISTS choice_filling_cases (
        id BIGSERIAL PRIMARY KEY,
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
        disclaimer_accepted BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (purchase_id) REFERENCES service_purchases(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS choice_filling_recommendations (
        id BIGSERIAL PRIMARY KEY,
        case_id INTEGER NOT NULL,
        version INTEGER DEFAULT 1,
        counsellor_summary TEXT NOT NULL,
        total_choices INTEGER DEFAULT 0,
        ambitious_count INTEGER DEFAULT 0,
        realistic_count INTEGER DEFAULT 0,
        safe_count INTEGER DEFAULT 0,
        is_finalized BOOLEAN DEFAULT FALSE,
        submitted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (case_id) REFERENCES choice_filling_cases(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS choice_filling_colleges (
        id BIGSERIAL PRIMARY KEY,
        recommendation_id INTEGER NOT NULL,
        priority_order INTEGER NOT NULL,
        college_name TEXT NOT NULL,
        branch_name TEXT NOT NULL,
        category_tier TEXT NOT NULL,
        closing_rank_trend INTEGER,
        why_recommended TEXT NOT NULL,
        placement_highlights TEXT,
        avg_annual_fee TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (recommendation_id) REFERENCES choice_filling_recommendations(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS choice_filling_requests (
        id BIGSERIAL PRIMARY KEY,
        student_name TEXT NOT NULL, student_email TEXT NOT NULL, student_phone TEXT NOT NULL,
        exam TEXT DEFAULT 'JEE Main', rank INTEGER NOT NULL, category TEXT DEFAULT 'OPEN',
        home_state TEXT NOT NULL, preferred_branches TEXT, preferred_colleges TEXT,
        preferred_cities TEXT, college_type_pref TEXT DEFAULT 'Government & Autonomous',
        fee_budget TEXT, placement_expectation TEXT, career_goals TEXT,
        status TEXT DEFAULT 'requested',
        assigned_counsellor TEXT DEFAULT 'Senior Guidance Team',
        assigned_counsellor_email TEXT,
        notes TEXT, final_choice_list TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS counselling_messages (
        id BIGSERIAL PRIMARY KEY,
        request_id INTEGER NOT NULL, sender_role TEXT NOT NULL,
        sender_name TEXT NOT NULL, message TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (request_id) REFERENCES choice_filling_requests(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS college_reviews (
        id BIGSERIAL PRIMARY KEY,
        college_name TEXT NOT NULL, category_tag TEXT NOT NULL, title TEXT NOT NULL,
        description TEXT, video_url TEXT NOT NULL,
        poster_url TEXT DEFAULT '/images/insider_campus.jpg',
        duration_mins INTEGER DEFAULT 12, is_premium BOOLEAN DEFAULT FALSE,
        uploaded_by_senior TEXT, rating REAL DEFAULT 4.9,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS subscriptions (
        id BIGSERIAL PRIMARY KEY,
        student_email TEXT UNIQUE NOT NULL, plan_name TEXT NOT NULL DEFAULT 'Senior Insider',
        amount INTEGER DEFAULT 499, status TEXT DEFAULT 'active',
        payment_id INTEGER,
        started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP, expires_at TIMESTAMP WITH TIME ZONE
    );

CREATE TABLE IF NOT EXISTS reporting_assistance_requests (
        id BIGSERIAL PRIMARY KEY,
        student_name TEXT NOT NULL, student_email TEXT NOT NULL, student_phone TEXT NOT NULL,
        allotted_college TEXT NOT NULL, allotted_branch TEXT NOT NULL,
        counselling_round TEXT DEFAULT 'Round 1', expected_reporting_date DATE NOT NULL,
        assigned_senior_id INTEGER, assigned_senior_name TEXT DEFAULT 'Pending Assignment',
        assigned_senior_phone TEXT, status TEXT DEFAULT 'pending',
        checklist_provided BOOLEAN DEFAULT TRUE, notes TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS senior_experience_videos (
        id BIGSERIAL PRIMARY KEY,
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
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS hackathons (
        id BIGSERIAL PRIMARY KEY,
        title TEXT NOT NULL, organizer TEXT NOT NULL, category TEXT NOT NULL,
        domain TEXT NOT NULL, description TEXT NOT NULL,
        eligibility TEXT DEFAULT 'Open to All College Students',
        participation_type TEXT DEFAULT 'Team (2-4)', mode TEXT DEFAULT 'Online',
        location TEXT DEFAULT 'Pan India', registration_deadline DATE NOT NULL,
        event_start_date DATE, event_end_date DATE,
        prize_money TEXT DEFAULT 'Cash Prizes + Certificates',
        registration_url TEXT NOT NULL, official_website TEXT,
        status TEXT DEFAULT 'Open', is_featured BOOLEAN DEFAULT FALSE,
        source_type TEXT DEFAULT 'curated', -- 'curated', 'admin', 'submission', 'external'
        verification_status TEXT DEFAULT 'verified', -- 'verified', 'pending_review', 'rejected'
        submitted_by_email TEXT,
        last_verified_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        views_count INTEGER DEFAULT 0, created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS saved_hackathons (
        id BIGSERIAL PRIMARY KEY,
        student_email TEXT NOT NULL, hackathon_id INTEGER NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS opportunities (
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
        registration_start TIMESTAMP WITH TIME ZONE,
        registration_deadline TIMESTAMP WITH TIME ZONE,
        event_start_date TIMESTAMP WITH TIME ZONE,
        event_end_date TIMESTAMP WITH TIME ZONE,
        prize_details TEXT,
        prize TEXT,
        prize_amount INTEGER DEFAULT 0,
        eligibility TEXT,
        team_size TEXT,
        participation_fee TEXT DEFAULT 'Free',
        is_free BOOLEAN DEFAULT TRUE,
        mode TEXT DEFAULT 'Online', -- 'Online', 'Offline', 'Hybrid'
        city TEXT,
        location TEXT,
        category TEXT,
        skills TEXT, -- JSON array of tags or comma-delimited
        views_count INTEGER DEFAULT 0,
        is_featured BOOLEAN DEFAULT FALSE,
        featured BOOLEAN DEFAULT FALSE,
        first_discovered_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        last_updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        last_synced_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        source_metadata TEXT -- Full JSON payload of raw sources for lossless preservation
    );

CREATE TABLE IF NOT EXISTS saved_opportunities (
        id BIGSERIAL PRIMARY KEY,
        student_email TEXT NOT NULL,
        opportunity_id TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
        UNIQUE(student_email, opportunity_id)
    );

CREATE TABLE IF NOT EXISTS documents (
        id BIGSERIAL PRIMARY KEY,
        student_email TEXT NOT NULL,
        doc_type TEXT NOT NULL, -- 'marksheet', 'scorecard', 'identity', 'admission', 'other'
        original_name TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        share_with_counsellor BOOLEAN DEFAULT TRUE,
        status TEXT DEFAULT 'active', -- 'active', 'deleted'
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS payments (
        id BIGSERIAL PRIMARY KEY,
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
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS coupons (
        id BIGSERIAL PRIMARY KEY,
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
        is_automatic BOOLEAN DEFAULT FALSE,
        valid_until DATE,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS referrals (
        id BIGSERIAL PRIMARY KEY,
        referrer_email TEXT NOT NULL,
        referee_email TEXT UNIQUE NOT NULL,
        referral_code TEXT NOT NULL,
        status TEXT DEFAULT 'signed_up', -- 'signed_up', 'qualified', 'rewarded', 'reversed'
        reward_points INTEGER DEFAULT 100,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        qualified_at TIMESTAMP WITH TIME ZONE
    );

CREATE TABLE IF NOT EXISTS notifications (
        id BIGSERIAL PRIMARY KEY,
        user_email TEXT NOT NULL,
        category TEXT NOT NULL, -- 'counselling', 'hackathon', 'booking', 'payment', 'account'
        channel TEXT DEFAULT 'in_app', -- 'in_app', 'email', 'sms', 'whatsapp'
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        action_url TEXT,
        is_read BOOLEAN DEFAULT FALSE,
        delivery_status TEXT DEFAULT 'delivered',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS notification_preferences (
        id BIGSERIAL PRIMARY KEY,
        user_email TEXT UNIQUE NOT NULL,
        in_app_enabled BOOLEAN DEFAULT TRUE,
        email_enabled BOOLEAN DEFAULT TRUE,
        sms_enabled BOOLEAN DEFAULT FALSE,
        whatsapp_enabled BOOLEAN DEFAULT FALSE,
        counselling_alerts BOOLEAN DEFAULT TRUE,
        hackathon_alerts BOOLEAN DEFAULT TRUE,
        promotional_alerts BOOLEAN DEFAULT TRUE,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS ai_interactions (
        id BIGSERIAL PRIMARY KEY,
        user_email TEXT,
        detected_domain TEXT NOT NULL, -- 'counselling', 'hackathon', 'general'
        prompt TEXT NOT NULL,
        response TEXT NOT NULL,
        sources_json TEXT,
        feedback_rating TEXT, -- 'helpful', 'unhelpful', 'reported'
        feedback_comment TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS chat_conversations (
        id BIGSERIAL PRIMARY KEY,
        user_id INTEGER,
        user_email TEXT,
        session_key TEXT,
        title TEXT DEFAULT 'MyCollegio AI Guidance',
        domain TEXT DEFAULT 'general',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

CREATE TABLE IF NOT EXISTS chat_messages (
        id BIGSERIAL PRIMARY KEY,
        conversation_id INTEGER NOT NULL,
        sender TEXT NOT NULL, -- 'user', 'assistant', 'system'
        message TEXT NOT NULL,
        sources_json TEXT,
        model_used TEXT,
        interaction_id INTEGER,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS cms_items (
        id BIGSERIAL PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        content_type TEXT NOT NULL, -- 'announcement', 'banner', 'blog', 'faq', 'page'
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        status TEXT DEFAULT 'published', -- 'draft', 'pending_approval', 'scheduled', 'published'
        version INTEGER DEFAULT 1,
        author_email TEXT,
        publish_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS audit_logs (
        id BIGSERIAL PRIMARY KEY,
        actor_id INTEGER,
        actor_email TEXT,
        actor_role TEXT,
        action TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        outcome TEXT DEFAULT 'success',
        metadata TEXT,
        ip_address TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS external_sources (
        id BIGSERIAL PRIMARY KEY,
        source_key TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL, -- 'hackathons', 'counselling'
        authority_code TEXT, -- 'JoSAA', 'CSAB', 'UPTAC', 'UNSTOP'
        base_url TEXT NOT NULL,
        api_endpoint TEXT,
        source_type TEXT NOT NULL, -- 'official_api', 'public_feed', 'official_portal_extraction', 'mcp_service'
        auth_type TEXT DEFAULT 'none',
        sync_frequency_hours INTEGER DEFAULT 6,
        last_sync_at TIMESTAMP WITH TIME ZONE,
        last_successful_sync_at TIMESTAMP WITH TIME ZONE,
        sync_status TEXT DEFAULT 'idle', -- 'idle', 'in_progress', 'success', 'error'
        error_message TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        health_status TEXT DEFAULT 'healthy', -- 'healthy', 'degraded', 'failing'
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS source_sync_logs (
        id BIGSERIAL PRIMARY KEY,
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
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS hackathon_source_mappings (
        id BIGSERIAL PRIMARY KEY,
        hackathon_id INTEGER NOT NULL,
        source_id INTEGER,
        source_key TEXT NOT NULL,
        external_id TEXT NOT NULL,
        source_url TEXT NOT NULL,
        checksum TEXT,
        raw_payload TEXT,
        last_synced_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(source_key, external_id)
    );

CREATE TABLE IF NOT EXISTS counselling_notifications (
        id BIGSERIAL PRIMARY KEY,
        authority_code TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        notice_date DATE NOT NULL,
        category TEXT DEFAULT 'general', -- 'schedule', 'cutoff', 'seat_matrix', 'eligibility', 'revised_notice', 'general'
        is_revised_schedule BOOLEAN DEFAULT FALSE,
        pdf_url TEXT,
        official_source_url TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        verification_status TEXT DEFAULT 'verified',
        verified_at TIMESTAMP WITH TIME ZONE,
        verified_by_email TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS counselling_schedules (
        id BIGSERIAL PRIMARY KEY,
        authority_code TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        round_number INTEGER DEFAULT 1,
        event_name TEXT NOT NULL,
        start_time TIMESTAMP WITH TIME ZONE NOT NULL,
        end_time TIMESTAMP WITH TIME ZONE NOT NULL,
        is_revised BOOLEAN DEFAULT FALSE,
        revision_notes TEXT,
        official_source_url TEXT NOT NULL,
        verification_status TEXT DEFAULT 'verified',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS counselling_seat_matrices (
        id BIGSERIAL PRIMARY KEY,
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
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS data_verification_queue (
        id BIGSERIAL PRIMARY KEY,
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
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        reviewed_at TIMESTAMP WITH TIME ZONE
    );

CREATE TABLE IF NOT EXISTS entrance_exams (
        id BIGSERIAL PRIMARY KEY,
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
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS exam_notifications (
        id BIGSERIAL PRIMARY KEY,
        exam_code TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        notice_date DATE NOT NULL,
        category TEXT DEFAULT 'general', -- 'registration', 'admit_card', 'answer_key', 'result', 'eligibility', 'bulletin', 'general'
        pdf_url TEXT,
        official_source_url TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (exam_code) REFERENCES entrance_exams(exam_code) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS exam_schedules (
        id BIGSERIAL PRIMARY KEY,
        exam_code TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        session_name TEXT DEFAULT 'Session 1',
        event_name TEXT NOT NULL,
        start_date TIMESTAMP WITH TIME ZONE NOT NULL,
        end_date TIMESTAMP WITH TIME ZONE NOT NULL,
        is_revised BOOLEAN DEFAULT FALSE,
        revision_notes TEXT,
        official_source_url TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (exam_code) REFERENCES entrance_exams(exam_code) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS exam_results_information (
        id BIGSERIAL PRIMARY KEY,
        exam_code TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        session_name TEXT,
        announcement_date DATE,
        total_candidates INTEGER,
        cutoffs_json TEXT,
        rank_system_details TEXT,
        scorecard_portal_url TEXT,
        official_source_url TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (exam_code) REFERENCES entrance_exams(exam_code) ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS counselling_processes (
        id BIGSERIAL PRIMARY KEY,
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
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS participating_institutions (
        id BIGSERIAL PRIMARY KEY,
        authority_code TEXT NOT NULL,
        institution_name TEXT NOT NULL,
        institution_type TEXT NOT NULL, -- 'IIT', 'NIT', 'IIIT', 'GFTI', 'Govt Medical College', 'Private Medical College', 'Central University', 'State Govt Autonomous'
        state TEXT NOT NULL,
        city TEXT,
        official_website TEXT,
        intake_capacity INTEGER DEFAULT 0,
        nirf_rank INTEGER,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS admission_courses (
        id BIGSERIAL PRIMARY KEY,
        stream TEXT NOT NULL, -- 'Engineering', 'Medical', 'University'
        course_code TEXT UNIQUE NOT NULL,
        course_name TEXT NOT NULL,
        duration_years REAL NOT NULL DEFAULT 4,
        degree_type TEXT NOT NULL, -- 'Undergraduate', 'Postgraduate', 'Integrated'
        eligibility_summary TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS counselling_cutoffs (
        id BIGSERIAL PRIMARY KEY,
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
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS university_admissions (
        id BIGSERIAL PRIMARY KEY,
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
        application_deadline TIMESTAMP WITH TIME ZONE,
        merit_list_status TEXT DEFAULT 'Upcoming',
        counselling_mode TEXT DEFAULT 'Decentralized University Portal',
        fee_structure_summary TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS official_documents (
        id BIGSERIAL PRIMARY KEY,
        entity_type TEXT NOT NULL, -- 'exam_bulletin', 'counselling_rules', 'syllabus', 'seat_matrix_pdf', 'cutoff_pdf', 'brochure'
        entity_code TEXT NOT NULL, -- e.g. 'JEE_MAIN', 'JOSAA', 'NEET_UG', 'MCC', 'DU_CSAS'
        title TEXT NOT NULL,
        academic_year INTEGER DEFAULT 2026,
        original_document_url TEXT NOT NULL,
        checksum TEXT,
        file_size_bytes INTEGER,
        published_date DATE,
        retrieved_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS cutoff_categories (
        id BIGSERIAL PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        description TEXT
    );

CREATE TABLE IF NOT EXISTS cutoff_rounds (
        id BIGSERIAL PRIMARY KEY,
        authority_code TEXT NOT NULL,
        academic_year INTEGER NOT NULL,
        round_number INTEGER NOT NULL,
        round_name TEXT NOT NULL,
        UNIQUE(authority_code, academic_year, round_number)
    );

-- ===================================================================
-- 9. IMPORTANT ANNOUNCEMENTS & HISTORICAL CUTOFF PIPELINE
-- ===================================================================
CREATE TABLE IF NOT EXISTS official_announcements (
    id BIGSERIAL PRIMARY KEY,
    source_key VARCHAR(120) NOT NULL,
    source_name VARCHAR(255) NOT NULL,
    authority_code VARCHAR(64) NOT NULL,
    exam_or_counselling VARCHAR(255) NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    announcement_category VARCHAR(120) NOT NULL DEFAULT 'Engineering Counselling',
    is_important BOOLEAN DEFAULT TRUE,
    is_urgent_deadline BOOLEAN DEFAULT FALSE,
    published_date DATE,
    deadline_date DATE,
    official_source_url TEXT NOT NULL,
    checksum VARCHAR(128) NOT NULL,
    verification_status VARCHAR(64) NOT NULL DEFAULT 'verified',
    source_health VARCHAR(64) DEFAULT 'online',
    is_expired BOOLEAN DEFAULT FALSE,
    last_verified_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('Asia/Kolkata', NOW()),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('Asia/Kolkata', NOW()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('Asia/Kolkata', NOW()),
    UNIQUE(authority_code, official_source_url, title)
);

CREATE TABLE IF NOT EXISTS college_fees (
    id BIGSERIAL PRIMARY KEY,
    college_name VARCHAR(255) UNIQUE NOT NULL,
    annual_tuition_fees INTEGER,
    hostel_fees INTEGER,
    total_course_fees INTEGER,
    currency VARCHAR(16) DEFAULT 'INR',
    scholarship_info TEXT,
    source_url TEXT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('Asia/Kolkata', NOW())
);

CREATE TABLE IF NOT EXISTS college_rankings (
    id BIGSERIAL PRIMARY KEY,
    college_name VARCHAR(255) NOT NULL,
    ranking_body VARCHAR(64) DEFAULT 'NIRF',
    academic_year INTEGER DEFAULT 2025,
    nirf_rank INTEGER,
    accreditation VARCHAR(128),
    avg_package_lpa REAL,
    highest_package_lpa REAL,
    placement_summary TEXT,
    source_url TEXT,
    UNIQUE(college_name, ranking_body, academic_year)
);

CREATE TABLE IF NOT EXISTS cutoff_import_logs (
    id BIGSERIAL PRIMARY KEY,
    import_date TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('Asia/Kolkata', NOW()),
    source_name VARCHAR(255) NOT NULL,
    source_url TEXT,
    examination VARCHAR(128) NOT NULL,
    academic_year INTEGER,
    total_records INTEGER DEFAULT 0,
    successful_records INTEGER DEFAULT 0,
    failed_records INTEGER DEFAULT 0,
    duplicate_records INTEGER DEFAULT 0,
    verification_status VARCHAR(64) DEFAULT 'verified',
    notes TEXT,
    triggered_by VARCHAR(128) DEFAULT 'system_seed'
);

-- =========================================================================
-- SECTION 10: PERSISTENT HACKATHONS & COMPETITIONS API CACHE (12-HOUR SYNC)
-- =========================================================================

CREATE TABLE IF NOT EXISTS hackathons_competitions_cache (
    id TEXT PRIMARY KEY,
    source_api_name VARCHAR(64) NOT NULL,
    original_api_record_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    registration_link TEXT,
    event_website TEXT,
    registration_start_date TIMESTAMP WITH TIME ZONE,
    registration_deadline TIMESTAMP WITH TIME ZONE,
    event_start_date TIMESTAMP WITH TIME ZONE,
    event_end_date TIMESTAMP WITH TIME ZONE,
    organization_name TEXT,
    eligibility_criteria TEXT,
    prize_information TEXT,
    category VARCHAR(128),
    mode VARCHAR(32) DEFAULT 'Online',
    location TEXT,
    raw_response_json JSONB NOT NULL,
    first_fetched_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    data_expiry_time TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN DEFAULT TRUE,
    UNIQUE(source_api_name, original_api_record_id)
);

CREATE INDEX IF NOT EXISTS idx_hcc_source_active ON hackathons_competitions_cache (source_api_name, is_active);
CREATE INDEX IF NOT EXISTS idx_hcc_deadline ON hackathons_competitions_cache (registration_deadline);
CREATE INDEX IF NOT EXISTS idx_hcc_expiry ON hackathons_competitions_cache (data_expiry_time);

CREATE TABLE IF NOT EXISTS provider_sync_state (
    provider_key VARCHAR(64) PRIMARY KEY,
    display_name VARCHAR(128) NOT NULL,
    last_successful_sync_at TIMESTAMP WITH TIME ZONE,
    next_eligible_sync_at TIMESTAMP WITH TIME ZONE,
    last_attempt_at TIMESTAMP WITH TIME ZONE,
    last_result VARCHAR(32) DEFAULT 'never_run',
    last_error TEXT,
    total_api_requests INTEGER DEFAULT 0,
    failed_attempts INTEGER DEFAULT 0,
    consecutive_failures INTEGER DEFAULT 0,
    retry_after_at TIMESTAMP WITH TIME ZONE,
    total_cached_records INTEGER DEFAULT 0,
    last_new_count INTEGER DEFAULT 0,
    last_updated_count INTEGER DEFAULT 0,
    last_expired_count INTEGER DEFAULT 0,
    lock_owner TEXT,
    lock_acquired_at TIMESTAMP WITH TIME ZONE,
    lock_expires_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ===================================================================
-- Auth, Temporary Registration & Email-Only OTP Extensions
-- ===================================================================
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_token_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_expires_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_expires_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS student_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mentor_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS approval_status TEXT DEFAULT 'approved';
ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_mentor_id INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mobile_verified INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_version TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_version TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMP WITH TIME ZONE;

CREATE TABLE IF NOT EXISTS pending_registrations (
    id BIGSERIAL PRIMARY KEY,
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
    terms_accepted_at TIMESTAMP WITH TIME ZONE NOT NULL,
    verification_token_hash TEXT UNIQUE NOT NULL,
    otp_hash TEXT NOT NULL,
    otp_expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    attempts INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 5,
    resend_count INTEGER DEFAULT 0,
    last_sent_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    email_verified INTEGER DEFAULT 0,
    email_delivery_status TEXT DEFAULT 'pending',
    brevo_message_id TEXT,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    consumed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pending_reg_email ON pending_registrations (email, consumed_at);
CREATE INDEX IF NOT EXISTS idx_pending_reg_token ON pending_registrations (verification_token_hash);
CREATE INDEX IF NOT EXISTS idx_pending_reg_expires ON pending_registrations (expires_at, consumed_at);

CREATE TABLE IF NOT EXISTS registration_otp_challenges (
    id BIGSERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT 'registration',
    otp_hash TEXT NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    attempts INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 5,
    resend_count INTEGER DEFAULT 0,
    last_sent_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    email_verified INTEGER DEFAULT 0,
    mobile_verified INTEGER DEFAULT 0,
    email_delivery_status TEXT DEFAULT 'pending',
    sms_delivery_status TEXT DEFAULT 'pending',
    consumed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_reg_otp_email ON registration_otp_challenges (email, purpose, consumed_at);
CREATE INDEX IF NOT EXISTS idx_reg_otp_user ON registration_otp_challenges (user_id, consumed_at);

ALTER TABLE counselling_authorities ADD COLUMN IF NOT EXISTS state TEXT;
ALTER TABLE counselling_authorities ADD COLUMN IF NOT EXISTS stream TEXT;
ALTER TABLE counselling_authorities ADD COLUMN IF NOT EXISTS level TEXT;
ALTER TABLE counselling_authorities ADD COLUMN IF NOT EXISTS quota_scope TEXT;
ALTER TABLE counselling_authorities ADD COLUMN IF NOT EXISTS exam_codes TEXT;
ALTER TABLE counselling_authorities ADD COLUMN IF NOT EXISTS participating_inst_count INTEGER;
ALTER TABLE counselling_authorities ADD COLUMN IF NOT EXISTS contact_helpline TEXT;

ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS exam_code TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS exam_type TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS course_name TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS source_attribution TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'published';
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS state TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS stream TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS institute_type TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT TRUE;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS verified_by TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS degree_type TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS gender_pool TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS round_number INTEGER;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS round_name TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS opening_score REAL;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS closing_score REAL;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS closing_percentile REAL;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS seat_availability INTEGER;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS allotment_status TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS college_type TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS nirf_rank INTEGER;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS annual_tuition_fees REAL;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS hostel_fees REAL;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS total_course_fees REAL;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS avg_package_lpa REAL;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS highest_package_lpa REAL;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS accreditation TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS source_url TEXT;
ALTER TABLE cutoff_records ADD COLUMN IF NOT EXISTS confidence_level TEXT;

ALTER TABLE seniors ADD COLUMN IF NOT EXISTS user_id INTEGER;
ALTER TABLE seniors ADD COLUMN IF NOT EXISTS mentor_code TEXT;

ALTER TABLE counselling_services ADD COLUMN IF NOT EXISTS usps TEXT;
ALTER TABLE counselling_services ADD COLUMN IF NOT EXISTS usp_points TEXT;
ALTER TABLE counselling_services ADD COLUMN IF NOT EXISTS session_info TEXT;
ALTER TABLE counselling_services ADD COLUMN IF NOT EXISTS support_duration TEXT;

ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS is_active INTEGER DEFAULT 1;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS data_quality_flag TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS competition_type TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS official_website TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS banner_image TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS event_date TIMESTAMPTZ;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS prize_pool TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS source_name TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS source_url TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMPTZ;
ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS last_updated_date TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE IF NOT EXISTS opportunity_expiry_audit_logs (
    id SERIAL PRIMARY KEY,
    record_id TEXT NOT NULL,
    source_table TEXT NOT NULL,
    title TEXT NOT NULL,
    provider TEXT,
    registration_deadline TEXT NOT NULL,
    grace_period_expired_at TEXT NOT NULL,
    deleted_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    sync_run_id TEXT,
    reason TEXT DEFAULT 'deadline_passed_48h'
);
CREATE INDEX IF NOT EXISTS idx_opp_expiry_audit_record ON opportunity_expiry_audit_logs (record_id, source_table);
CREATE INDEX IF NOT EXISTS idx_opp_expiry_audit_deleted ON opportunity_expiry_audit_logs (deleted_at);
