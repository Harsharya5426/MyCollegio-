-- Migration: Create platform_feedback table for authenticated student & mentor feedback
-- Target: Supabase PostgreSQL (DO NOT run automatically without owner approval)

CREATE TABLE IF NOT EXISTS public.platform_feedback (
    id BIGSERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    user_role TEXT NOT NULL CHECK (user_role IN ('student', 'senior')),
    category TEXT NOT NULL CHECK (category IN ('general', 'bug_report', 'feature_request', 'ux', 'performance', 'content', 'other')),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    subject TEXT NOT NULL,
    description TEXT NOT NULL,
    suggestions TEXT DEFAULT '',
    page_or_feature TEXT DEFAULT '',
    submission_fingerprint TEXT,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_review', 'resolved', 'closed')),
    admin_response TEXT DEFAULT '',
    reviewed_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_platform_feedback_user_id ON public.platform_feedback (user_id);
CREATE INDEX IF NOT EXISTS idx_platform_feedback_user_role ON public.platform_feedback (user_role);
CREATE INDEX IF NOT EXISTS idx_platform_feedback_category ON public.platform_feedback (category);
CREATE INDEX IF NOT EXISTS idx_platform_feedback_rating ON public.platform_feedback (rating);
CREATE INDEX IF NOT EXISTS idx_platform_feedback_status ON public.platform_feedback (status);
CREATE INDEX IF NOT EXISTS idx_platform_feedback_created_at ON public.platform_feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_feedback_fingerprint ON public.platform_feedback (submission_fingerprint);

-- Enable Row Level Security (backend connects via PostgreSQL/service role; policies protect direct PostgREST access)
ALTER TABLE public.platform_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_feedback_service_all ON public.platform_feedback;
CREATE POLICY platform_feedback_service_all
    ON public.platform_feedback
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS platform_feedback_owner_select ON public.platform_feedback;
CREATE POLICY platform_feedback_owner_select
    ON public.platform_feedback
    FOR SELECT
    TO authenticated
    USING (user_id::text = current_setting('request.jwt.claim.sub', true));

DROP POLICY IF EXISTS platform_feedback_owner_insert ON public.platform_feedback;
CREATE POLICY platform_feedback_owner_insert
    ON public.platform_feedback
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id::text = current_setting('request.jwt.claim.sub', true));
