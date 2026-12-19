-- ============================================================================
-- KURD RESET (کورد ڕیسێت) - Complete PostgreSQL Schema & Security Policies
-- Migration 1 of 3: 20261031_kurd_reset_init.sql
-- Execute FIRST in Supabase SQL Editor on a fresh PostgreSQL project.
-- Non-destructive & idempotent.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------------------------
-- 1. USER PROFILES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  first_name text NOT NULL DEFAULT '',
  last_name text DEFAULT '',
  age_category text CHECK (age_category IN ('under_18', '18_24', '25_35', 'over_35')) DEFAULT '18_24',
  is_adult_verified boolean NOT NULL DEFAULT false,
  avatar_url text,
  streak_days integer NOT NULL DEFAULT 0 CHECK (streak_days >= 0),
  best_streak integer NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  total_checkins integer NOT NULL DEFAULT 0 CHECK (total_checkins >= 0),
  last_checkin_date date,
  current_challenge_id text,
  onboarding_completed boolean NOT NULL DEFAULT false,
  daily_reminder boolean NOT NULL DEFAULT true,
  reminder_time text NOT NULL DEFAULT '21:30',
  anonymous_in_community boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. USER ROLES (Strict RBAC: 'user' | 'moderator' | 'admin')
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  role text NOT NULL CHECK (role IN ('user', 'moderator', 'admin')) DEFAULT 'user',
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- ----------------------------------------------------------------------------
-- 3. CLOSED BETA ACCESS APPROVALS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.beta_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  email text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')) DEFAULT 'pending',
  approved_at timestamptz,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 4. USER GOALS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, goal_key)
);

-- ----------------------------------------------------------------------------
-- 5. HABIT ITEMS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.habits (
  id text PRIMARY KEY,
  title_ku text NOT NULL,
  description_ku text NOT NULL,
  icon_name text NOT NULL,
  category text NOT NULL CHECK (category IN ('mind', 'body', 'focus', 'environment')),
  is_system_default boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 6. DAILY CHECKINS & 5-INDICATOR RECOVERY TRACKING
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date date NOT NULL,
  mood text NOT NULL CHECK (mood IN ('great', 'good', 'neutral', 'struggling', 'stressed')) DEFAULT 'good',
  mood_score integer NOT NULL DEFAULT 3 CHECK (mood_score BETWEEN 1 AND 5),
  energy_score integer NOT NULL DEFAULT 3 CHECK (energy_score BETWEEN 1 AND 5),
  focus_score integer NOT NULL DEFAULT 3 CHECK (focus_score BETWEEN 1 AND 5),
  sleep_score integer NOT NULL DEFAULT 3 CHECK (sleep_score BETWEEN 1 AND 5),
  control_score integer NOT NULL DEFAULT 3 CHECK (control_score BETWEEN 1 AND 5),
  clean_day boolean NOT NULL DEFAULT true,
  urge_intensity integer NOT NULL DEFAULT 0 CHECK (urge_intensity BETWEEN 0 AND 10),
  completed_habits text[] NOT NULL DEFAULT '{}',
  reflection text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, date)
);

-- ----------------------------------------------------------------------------
-- 7. CHALLENGES & STRUCTURED PROGRAMS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.challenges (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  title_ku text NOT NULL,
  badge_ku text NOT NULL,
  summary_ku text NOT NULL,
  duration_days integer NOT NULL CHECK (duration_days > 0),
  stage_count integer NOT NULL DEFAULT 1 CHECK (stage_count > 0),
  is_premium boolean NOT NULL DEFAULT false,
  is_age_gated boolean NOT NULL DEFAULT false,
  enrolled_count integer NOT NULL DEFAULT 0 CHECK (enrolled_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.challenge_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id text NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
  day_number integer NOT NULL CHECK (day_number > 0),
  title_ku text NOT NULL,
  concept_ku text NOT NULL,
  action_ku text NOT NULL,
  reflection_question_ku text,
  estimated_minutes integer NOT NULL DEFAULT 5 CHECK (estimated_minutes > 0),
  UNIQUE (challenge_id, day_number)
);

CREATE TABLE IF NOT EXISTS public.user_challenge_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  challenge_id text NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
  completed_days integer[] NOT NULL DEFAULT '{}',
  status text NOT NULL CHECK (status IN ('active', 'paused', 'completed')) DEFAULT 'active',
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (user_id, challenge_id)
);

-- ----------------------------------------------------------------------------
-- 8. RESET ACADEMY (Courses & Lessons)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.courses (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  title_ku text NOT NULL,
  summary_ku text NOT NULL,
  category text NOT NULL CHECK (category IN ('dopamine', 'psychology', 'digital_wellness', 'habits', 'relationships')),
  category_ku text NOT NULL,
  read_time_minutes integer NOT NULL DEFAULT 5,
  is_premium boolean NOT NULL DEFAULT false,
  is_age_gated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lessons (
  id text PRIMARY KEY,
  course_id text NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  title_ku text NOT NULL,
  key_takeaway_ku text NOT NULL,
  content_ku text[] NOT NULL DEFAULT '{}',
  suggested_action_ku text NOT NULL,
  audio_duration_minutes integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lesson_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lesson_id text NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  is_bookmarked boolean NOT NULL DEFAULT false,
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  UNIQUE (user_id, lesson_id)
);

-- ----------------------------------------------------------------------------
-- 9. MODERATED COMMUNITY FEED
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_alias text NOT NULL,
  category text NOT NULL CHECK (category IN ('celebration', 'reflection', 'question', 'encouragement')),
  category_ku text NOT NULL,
  content_ku text NOT NULL CHECK (char_length(trim(content_ku)) >= 5),
  streak_day_at_post integer NOT NULL DEFAULT 0,
  likes_count integer NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  is_flagged boolean NOT NULL DEFAULT false,
  is_adult_section boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.community_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_alias text NOT NULL,
  content_ku text NOT NULL CHECK (char_length(trim(content_ku)) >= 1),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  reported_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason_ku text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'resolved', 'dismissed')) DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 10. ADMIN AUDIT TRAIL
-- Note: IQD payment & admin-controlled membership tables are created in 20261103_iraqi_payments.sql
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_ku text NOT NULL,
  admin_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_username text,
  target_ku text,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- HELPER FUNCTIONS & TRIGGERS (SECURITY DEFINER + EXPLICIT search_path)
-- ============================================================================

-- Check if current authenticated user has verified 'admin' role in user_roles
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  );
$$;

-- Base access check (until 20261108 replaces it with full onboarding, payment, and membership checks)
CREATE OR REPLACE FUNCTION public.is_beta_approved()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT public.is_admin();
$$;

-- Check if current user is adult-verified
CREATE OR REPLACE FUNCTION public.is_current_user_adult_verified()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT coalesce(
    (SELECT is_adult_verified FROM public.profiles WHERE id = auth.uid()),
    false
  );
$$;

-- Remove legacy self-service adult verification if it existed
DROP FUNCTION IF EXISTS public.verify_current_user_adult();

-- Admin-only adult 18+ verification RPC (normal users CANNOT self-verify)
CREATE OR REPLACE FUNCTION public.admin_set_adult_verification(
  p_target_user_id uuid,
  p_verified boolean,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid;
  v_admin_name text;
  v_profile record;
BEGIN
  IF NOT (
    auth.role() = 'service_role'
    OR (auth.uid() IS NOT NULL AND public.is_admin())
  ) THEN
    RAISE EXCEPTION 'Forbidden: Authorized administrator or service_role required';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_target_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  IF p_verified AND v_profile.age_category = 'under_18' THEN
    RAISE EXCEPTION 'Cannot verify adult status for under_18 profile';
  END IF;

  v_admin_id := auth.uid();
  IF v_admin_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(trim(first_name), ''), email, 'Admin')
    INTO v_admin_name
    FROM public.profiles
    WHERE id = v_admin_id;
  END IF;
  v_admin_name := COALESCE(v_admin_name, 'System Admin');

  UPDATE public.profiles
  SET is_adult_verified = p_verified, updated_at = now()
  WHERE id = p_target_user_id;

  INSERT INTO public.admin_audit_logs (action_ku, admin_user_id, admin_username, target_ku, details)
  VALUES (
    CASE WHEN p_verified
      THEN 'پەسەندکردنی تەمەنی سەروو ١٨ ساڵ لەلایەن سەرپەرشتیارەوە'
      ELSE 'لابردنی پەسەندکردنی تەمەنی سەروو ١٨ ساڵ لەلایەن سەرپەرشتیارەوە'
    END,
    v_admin_id,
    v_admin_name,
    COALESCE(NULLIF(v_profile.first_name, ''), v_profile.email, p_target_user_id::text),
    jsonb_build_object(
      'action', 'set_adult_verification',
      'target_user_id', p_target_user_id,
      'previous_verified', v_profile.is_adult_verified,
      'new_verified', p_verified,
      'reason', p_reason
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'target_user_id', p_target_user_id,
    'is_adult_verified', p_verified
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_adult_verification(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_adult_verification(uuid, boolean, text) TO authenticated, service_role;

-- Defense-in-depth trigger protecting system-managed and age-gating columns on public.profiles
-- NOTE: SECURITY INVOKER so current_user reflects 'authenticated'/'anon' on direct API calls,
-- while SECURITY DEFINER triggers/RPCs owned by postgres run as 'postgres'.
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND NOT public.is_admin() THEN
    IF NEW.is_adult_verified IS DISTINCT FROM OLD.is_adult_verified THEN
      RAISE EXCEPTION 'Forbidden: Cannot directly modify is_adult_verified';
    END IF;
    IF NEW.age_category IS DISTINCT FROM OLD.age_category THEN
      RAISE EXCEPTION 'Forbidden: Cannot directly modify age_category';
    END IF;
    IF NEW.onboarding_completed IS DISTINCT FROM OLD.onboarding_completed THEN
      RAISE EXCEPTION 'Forbidden: onboarding_completed is system-controlled';
    END IF;
    IF NEW.streak_days IS DISTINCT FROM OLD.streak_days
       OR NEW.best_streak IS DISTINCT FROM OLD.best_streak
       OR NEW.total_checkins IS DISTINCT FROM OLD.total_checkins
       OR NEW.last_checkin_date IS DISTINCT FROM OLD.last_checkin_date THEN
      RAISE EXCEPTION 'Forbidden: streak and check-in counters are system-controlled';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_columns();

-- Automatically recalculate streak_days, best_streak, total_checkins, last_checkin_date
-- strictly from actual daily_checkins rows using Asia/Baghdad calendar date
CREATE OR REPLACE FUNCTION public.sync_profile_checkin_stats()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_baghdad_today date;
  v_total integer;
  v_last_date date;
  v_current_streak integer := 0;
  v_expected_date date;
  v_existing_best integer := 0;
  v_rec record;
BEGIN
  v_user_id := COALESCE(NEW.user_id, OLD.user_id);
  v_baghdad_today := (now() AT TIME ZONE 'Asia/Baghdad')::date;

  SELECT COUNT(*)::integer, MAX(date)
  INTO v_total, v_last_date
  FROM public.daily_checkins
  WHERE user_id = v_user_id;

  SELECT COALESCE(best_streak, 0) INTO v_existing_best
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_last_date IS NOT NULL AND v_last_date >= (v_baghdad_today - 1) THEN
    v_expected_date := v_last_date;
    FOR v_rec IN
      SELECT date, clean_day
      FROM public.daily_checkins
      WHERE user_id = v_user_id
      ORDER BY date DESC
    LOOP
      IF v_rec.date = v_expected_date THEN
        IF v_rec.clean_day THEN
          v_current_streak := v_current_streak + 1;
          v_expected_date := v_expected_date - 1;
        ELSE
          EXIT;
        END IF;
      ELSIF v_rec.date < v_expected_date THEN
        EXIT;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.profiles
  SET
    total_checkins = COALESCE(v_total, 0),
    last_checkin_date = v_last_date,
    streak_days = v_current_streak,
    best_streak = GREATEST(v_existing_best, v_current_streak),
    updated_at = now()
  WHERE id = v_user_id;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_daily_checkins_sync_profile ON public.daily_checkins;
CREATE TRIGGER trg_daily_checkins_sync_profile
  AFTER INSERT OR UPDATE OR DELETE ON public.daily_checkins
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_checkin_stats();

-- Automatically create profile, default 'user' role, and 'pending' beta application
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  normalized_email text;
  clean_full_name text;
BEGIN
  normalized_email := lower(trim(coalesce(new.email, '')));
  clean_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'first_name'), ''),
    split_part(normalized_email, '@', 1)
  );

  INSERT INTO public.profiles (id, email, first_name, last_name, age_category)
  VALUES (
    new.id,
    normalized_email,
    clean_full_name,
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    coalesce(new.raw_user_meta_data->>'age_category', '18_24')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (new.id, 'user')
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.beta_access (user_id, email, status)
  VALUES (new.id, normalized_email, 'pending')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Secure Administrative Initialization Procedure
-- SECURITY: Executable ONLY by service_role / database owner in SQL Editor.
-- Does NOT mark admin as adult-verified or having made a real payment.
CREATE OR REPLACE FUNCTION public.initialize_admin(admin_email text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_id uuid;
  clean_email text;
BEGIN
  IF auth.role() IN ('anon', 'authenticated') OR auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Forbidden: initialize_admin is restricted to service_role or SQL Editor owner';
  END IF;

  clean_email := lower(trim(admin_email));
  SELECT id INTO target_id FROM auth.users WHERE lower(email) = clean_email;

  IF target_id IS NULL THEN
    RETURN 'User with specified email not found in auth.users';
  END IF;

  INSERT INTO public.user_roles (user_id, role, granted_at)
  VALUES (target_id, 'admin', now())
  ON CONFLICT (user_id) DO UPDATE SET role = 'admin', granted_at = now();

  INSERT INTO public.admin_audit_logs (action_ku, admin_user_id, admin_username, target_ku, details)
  VALUES (
    'دەستنیشانکردنی سەرپەرشتیاری سەرەکی لە بنکەدراوەوە',
    target_id,
    'System Init',
    clean_email,
    jsonb_build_object('role', 'admin', 'method', 'initialize_admin')
  );

  RETURN 'Administrator initialized successfully for: ' || clean_email;
END;
$$;

REVOKE ALL ON FUNCTION public.initialize_admin(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.initialize_admin(text) TO service_role;

-- ============================================================================
-- TABLE & COLUMN PERMISSIONS (LEAST PRIVILEGE + RLS)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- PROFILES: Authenticated users can SELECT, and UPDATE ONLY safe personal preference columns
-- (age_category and is_adult_verified are NOT editable by authenticated users)
REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (
  first_name,
  last_name,
  avatar_url,
  current_challenge_id,
  daily_reminder,
  reminder_time,
  anonymous_in_community,
  updated_at
) ON public.profiles TO authenticated;

-- USER ROLES & BETA ACCESS: Read-own / admin-managed
REVOKE ALL ON public.user_roles FROM anon, authenticated;
GRANT SELECT ON public.user_roles TO authenticated;

REVOKE ALL ON public.beta_access FROM anon, authenticated;
GRANT SELECT ON public.beta_access TO authenticated;
GRANT INSERT, UPDATE ON public.beta_access TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_goals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_checkins TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_challenge_progress TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lesson_progress TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_posts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_comments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reports TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.habits TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.challenges TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.challenge_days TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.courses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lessons TO authenticated;
GRANT SELECT, INSERT ON public.admin_audit_logs TO authenticated;

GRANT SELECT ON public.habits TO anon;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.beta_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.habits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_challenge_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- PROFILES
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can view their own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (auth.uid() = id OR public.is_admin());

-- USER ROLES (Only admins via service_role/is_admin can assign or modify roles)
DROP POLICY IF EXISTS "Users can view their own role" ON public.user_roles;
CREATE POLICY "Users can view their own role"
  ON public.user_roles FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Only admins can insert or update roles" ON public.user_roles;
CREATE POLICY "Only admins can insert or update roles"
  ON public.user_roles FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- BETA ACCESS
DROP POLICY IF EXISTS "Users can view their own beta access status" ON public.beta_access;
CREATE POLICY "Users can view their own beta access status"
  ON public.beta_access FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Only admins can insert beta access" ON public.beta_access;
CREATE POLICY "Only admins can insert beta access"
  ON public.beta_access FOR INSERT
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins can update beta access status" ON public.beta_access;
CREATE POLICY "Only admins can update beta access status"
  ON public.beta_access FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- USER GOALS
DROP POLICY IF EXISTS "Users can manage their own goals" ON public.user_goals;
CREATE POLICY "Users can manage their own goals"
  ON public.user_goals FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- HABITS
DROP POLICY IF EXISTS "Habits are viewable by approved users" ON public.habits;
CREATE POLICY "Habits are viewable by approved users"
  ON public.habits FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Only admins can modify system habits" ON public.habits;
CREATE POLICY "Only admins can modify system habits"
  ON public.habits FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- DAILY CHECKINS (Strictly private to the owner; admins do NOT read private reflections)
DROP POLICY IF EXISTS "Users can manage their own daily checkins" ON public.daily_checkins;
CREATE POLICY "Users can manage their own daily checkins"
  ON public.daily_checkins FOR ALL
  USING (auth.uid() = user_id AND public.is_beta_approved())
  WITH CHECK (auth.uid() = user_id AND public.is_beta_approved());

-- CHALLENGES & DAYS
DROP POLICY IF EXISTS "Challenges are viewable by beta approved users" ON public.challenges;
CREATE POLICY "Challenges are viewable by beta approved users"
  ON public.challenges FOR SELECT
  USING (public.is_beta_approved());

DROP POLICY IF EXISTS "Challenge days viewable by beta approved users" ON public.challenge_days;
CREATE POLICY "Challenge days viewable by beta approved users"
  ON public.challenge_days FOR SELECT
  USING (public.is_beta_approved());

DROP POLICY IF EXISTS "Only admins can manage challenges" ON public.challenges;
CREATE POLICY "Only admins can manage challenges"
  ON public.challenges FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins can manage challenge days" ON public.challenge_days;
CREATE POLICY "Only admins can manage challenge days"
  ON public.challenge_days FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- USER CHALLENGE PROGRESS
DROP POLICY IF EXISTS "Users can view and track their own challenge progress" ON public.user_challenge_progress;
CREATE POLICY "Users can view and track their own challenge progress"
  ON public.user_challenge_progress FOR ALL
  USING (auth.uid() = user_id AND public.is_beta_approved())
  WITH CHECK (auth.uid() = user_id AND public.is_beta_approved());

-- ACADEMY (Courses & Lessons)
DROP POLICY IF EXISTS "Courses viewable by beta approved users" ON public.courses;
CREATE POLICY "Courses viewable by beta approved users"
  ON public.courses FOR SELECT
  USING (public.is_beta_approved());

DROP POLICY IF EXISTS "Lessons content viewable with age verification gating" ON public.lessons;
CREATE POLICY "Lessons content viewable with age verification gating"
  ON public.lessons FOR SELECT
  USING (
    public.is_beta_approved() AND (
      NOT EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND c.is_age_gated)
      OR public.is_current_user_adult_verified()
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS "Only admins can manage courses and lessons" ON public.courses;
CREATE POLICY "Only admins can manage courses and lessons"
  ON public.courses FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins can manage lessons" ON public.lessons;
CREATE POLICY "Only admins can manage lessons"
  ON public.lessons FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- LESSON PROGRESS
DROP POLICY IF EXISTS "Users can manage their own lesson progress" ON public.lesson_progress;
CREATE POLICY "Users can manage their own lesson progress"
  ON public.lesson_progress FOR ALL
  USING (auth.uid() = user_id AND public.is_beta_approved())
  WITH CHECK (auth.uid() = user_id AND public.is_beta_approved());

-- COMMUNITY POSTS
DROP POLICY IF EXISTS "Community posts viewable by beta approved users" ON public.community_posts;
CREATE POLICY "Community posts viewable by beta approved users"
  ON public.community_posts FOR SELECT
  USING (
    public.is_beta_approved()
    AND NOT is_flagged
    AND (NOT is_adult_section OR public.is_current_user_adult_verified() OR public.is_admin())
  );

DROP POLICY IF EXISTS "Users can create community posts" ON public.community_posts;
CREATE POLICY "Users can create community posts"
  ON public.community_posts FOR INSERT
  WITH CHECK (
    auth.uid() = author_id
    AND public.is_beta_approved()
    AND (NOT is_adult_section OR public.is_current_user_adult_verified())
  );

DROP POLICY IF EXISTS "Authors or admins can delete community posts" ON public.community_posts;
CREATE POLICY "Authors or admins can delete community posts"
  ON public.community_posts FOR DELETE
  USING (auth.uid() = author_id OR public.is_admin());

-- COMMUNITY COMMENTS
DROP POLICY IF EXISTS "Comments viewable by beta approved users" ON public.community_comments;
CREATE POLICY "Comments viewable by beta approved users"
  ON public.community_comments FOR SELECT
  USING (public.is_beta_approved());

DROP POLICY IF EXISTS "Users can create comments" ON public.community_comments;
CREATE POLICY "Users can create comments"
  ON public.community_comments FOR INSERT
  WITH CHECK (auth.uid() = author_id AND public.is_beta_approved());

-- REPORTS
DROP POLICY IF EXISTS "Users can create reports" ON public.reports;
CREATE POLICY "Users can create reports"
  ON public.reports FOR INSERT
  WITH CHECK (auth.uid() = reported_by AND public.is_beta_approved());

DROP POLICY IF EXISTS "Only admins can view and resolve reports" ON public.reports;
CREATE POLICY "Only admins can view and resolve reports"
  ON public.reports FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Only admins can update reports" ON public.reports;
CREATE POLICY "Only admins can update reports"
  ON public.reports FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ADMIN AUDIT LOGS
DROP POLICY IF EXISTS "Only admins can view audit logs" ON public.admin_audit_logs;
CREATE POLICY "Only admins can view audit logs"
  ON public.admin_audit_logs FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can append audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins can append audit logs"
  ON public.admin_audit_logs FOR INSERT
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- INITIAL SEED DATA FOR SYSTEM HABITS & CHALLENGES
-- ----------------------------------------------------------------------------
INSERT INTO public.habits (id, title_ku, description_ku, icon_name, category) VALUES
  ('habit_screen_sleep', 'دوورکەوتنەوە لە شاشە ١ کاتژمێر پێش خەو', 'تەلەفۆن و کۆمپیوتەر لە ژووری خەو دووربخەرەوە بۆ ئارامی مێشک.', 'Moon', 'environment'),
  ('habit_mindfulness', '٥ خولەک تێڕامان و هەناسەدانی هێمن', 'دانیشتن لە شوێنێکی بێدەنگ و چاودێریکردنی هەناسە.', 'Sparkles', 'mind'),
  ('habit_cold_water', 'شۆردنی دەموچاو بە ئاوی سارد لە کاتی تەنگژە', 'سیستەمی دەماری پاراسیمپاسێتیک چالاک دەکات و شەپۆلی ئارەزوو دەکوژێتەوە.', 'Droplets', 'body'),
  ('habit_journaling', 'تۆمارکردنی هەستەکان و پێزانین', 'نووسینی سێ شت کە پێی دڵخۆشیت یان شرۆڤەکردنی ئەو هۆکارانەی هانت دەدەن بۆ هەڵە.', 'BookOpen', 'mind'),
  ('habit_physical_exercise', '٢٠ خولەک جوڵەی جەستەیی یان وەرزش', 'ڕێکردن لە هەوای کراوە یان پۆش-ئەپ بۆ بەتاڵکردنەوەی وزەی پەنگخواردوو.', 'Activity', 'body')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.challenges (id, slug, title_ku, badge_ku, summary_ku, duration_days, stage_count, is_premium, is_age_gated) VALUES
  ('challenge_7_day', 'starter-7-day', 'بەرنامەی دەستپێکی ٧ ڕۆژە: فۆکەس و ژینگەی پاک', 'دەستپێک', 'هەنگاوی یەکەم بۆ هەر کەسێک کە دەیەوێت بە کۆنترۆڵکردنی مۆبایل و پاراستنی فۆکەس دەستپێبکات.', 7, 1, false, false),
  ('challenge_30_day', 'reset-30-day', 'بەرنامەی سەرەکی ٣٠ ڕۆژەی ڕیسێت (RESET 30)', 'پێشنیارکراو', 'بەرنامەی ٤ قۆناغی: خۆناسین، ژینگە، بەڕێوەبردنی ئارەزوو، و خووپێوەگرتنی هەمیشەیی.', 30, 4, false, true),
  ('challenge_90_day', 'advanced-90-day', 'بەرنامەی پێشکەوتووی ٩٠ ڕۆژە: پەرەپێدانی باڵا', 'پێشکەوتوو', 'چاکسازیی دەماریی تەواو (Rebooting)، ئازادبوونی یەکجاری و دروستکردنی شێوازێکی ژیانی ئاستبەرز.', 90, 6, true, true)
ON CONFLICT (id) DO NOTHING;
