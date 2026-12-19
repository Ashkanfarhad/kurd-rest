-- ============================================================================
-- KURD RESET (کورد ڕیسێت) - Onboarding Questionnaire, Phone Storage,
-- Admin-Controlled Membership Approval & Duration Management Schema
-- Migration 3 of 3: 20261108_user_onboarding_approval_system.sql
-- Execute THIRD in Supabase SQL Editor (after 20261103_iraqi_payments.sql).
-- Non-destructive & idempotent.
-- ============================================================================

-- 1. ADD PHONE NUMBER, APPROVAL WORKFLOW & PASSWORD RECOVERY FLAG TO PROFILES
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone_number text,
  ADD COLUMN IF NOT EXISTS application_status text CHECK (application_status IN ('pending', 'approved', 'rejected', 'suspended')) DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS payment_status text CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'refund_required', 'refunded')) DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

-- Unique constraint for normalized non-empty Iraqi phone numbers
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_phone_number 
  ON public.profiles(phone_number) 
  WHERE phone_number IS NOT NULL AND phone_number <> '';

CREATE INDEX IF NOT EXISTS idx_profiles_application_status 
  ON public.profiles(application_status);

CREATE INDEX IF NOT EXISTS idx_profiles_payment_status 
  ON public.profiles(payment_status);

-- Ensure authenticated users can also update their own phone_number (and ONLY safe columns)
-- NOTE: age_category and is_adult_verified are NOT editable by authenticated users
REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (
  first_name,
  last_name,
  phone_number,
  avatar_url,
  current_challenge_id,
  daily_reminder,
  reminder_time,
  anonymous_in_community,
  updated_at
) ON public.profiles TO authenticated;

-- 2. EXPAND PROFILE SENSITIVE COLUMN PROTECTION TRIGGER (INVOKER)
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
    IF NEW.application_status IS DISTINCT FROM OLD.application_status THEN
      RAISE EXCEPTION 'Forbidden: Only administrators can modify application_status';
    END IF;
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
      RAISE EXCEPTION 'Forbidden: Only verified payment processing or administrators can modify payment_status';
    END IF;
    IF NEW.onboarding_completed IS DISTINCT FROM OLD.onboarding_completed
       OR NEW.onboarding_completed_at IS DISTINCT FROM OLD.onboarding_completed_at THEN
      RAISE EXCEPTION 'Forbidden: onboarding_completed flags are database-controlled';
    END IF;
    IF NEW.must_change_password IS DISTINCT FROM OLD.must_change_password THEN
      RAISE EXCEPTION 'Forbidden: must_change_password is server-controlled';
    END IF;
    IF NEW.streak_days IS DISTINCT FROM OLD.streak_days
       OR NEW.best_streak IS DISTINCT FROM OLD.best_streak
       OR NEW.total_checkins IS DISTINCT FROM OLD.total_checkins
       OR NEW.last_checkin_date IS DISTINCT FROM OLD.last_checkin_date THEN
      RAISE EXCEPTION 'Forbidden: streak and check-in counters are database-controlled';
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

-- Remove any legacy self-service adult verification function
DROP FUNCTION IF EXISTS public.verify_current_user_adult();

-- 3. ATOMIC SIGNUP TRIGGER (Profile + Default User Role + Pending Application)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  normalized_email text;
  clean_full_name text;
  clean_phone text;
BEGIN
  normalized_email := lower(trim(coalesce(new.email, '')));
  clean_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'first_name'), ''),
    split_part(normalized_email, '@', 1)
  );
  clean_phone := nullif(trim(coalesce(new.raw_user_meta_data->>'phone_number', '')), '');

  -- 1. Create exactly one Profile (pending approval, unpaid, onboarding incomplete)
  INSERT INTO public.profiles (
    id,
    email,
    phone_number,
    first_name,
    last_name,
    age_category,
    application_status,
    payment_status,
    onboarding_completed,
    onboarding_completed_at,
    must_change_password
  )
  VALUES (
    new.id,
    normalized_email,
    clean_phone,
    clean_full_name,
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    coalesce(new.raw_user_meta_data->>'age_category', '18_24'),
    'pending',
    'unpaid',
    false,
    null,
    false
  )
  ON CONFLICT (id) DO NOTHING;

  -- 2. Create exactly one Default Role ('user') — never grants admin
  INSERT INTO public.user_roles (user_id, role)
  VALUES (new.id, 'user')
  ON CONFLICT (user_id) DO NOTHING;

  -- 3. Create exactly one Pending beta_access record
  INSERT INTO public.beta_access (user_id, email, status)
  VALUES (new.id, normalized_email, 'pending')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN new;
END;
$$;

-- 4. STRICT ACCESS CONTROL FUNCTION: is_beta_approved()
-- Normal users can access private features ONLY when:
--   - profiles.onboarding_completed = true
--   - profiles.application_status = 'approved'
--   - beta_access.status = 'approved'
--   - account is not suspended or rejected
--   - active membership record exists within inclusive admin-approved start_date .. valid_until (Asia/Baghdad)
-- Authorized administrators bypass member onboarding and approval gates via user_roles.role = 'admin'.
CREATE OR REPLACE FUNCTION public.is_beta_approved()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT public.is_admin()
  OR (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      JOIN public.beta_access b ON b.user_id = p.id
      WHERE p.id = auth.uid()
        AND p.onboarding_completed = true
        AND p.application_status = 'approved'
        AND b.status = 'approved'
        AND p.application_status NOT IN ('suspended', 'rejected')
        AND b.status NOT IN ('suspended', 'rejected')
    )
    AND EXISTS (
      SELECT 1
      FROM public.subscriptions s
      WHERE s.user_id = auth.uid()
        AND s.status = 'active'
        AND s.start_date IS NOT NULL
        AND s.valid_until IS NOT NULL
        AND s.start_date <= (now() AT TIME ZONE 'Asia/Baghdad')::date
        AND s.valid_until >= (now() AT TIME ZONE 'Asia/Baghdad')::date
    )
  );
$$;

-- 5. SECURE ADMIN INITIALIZATION (Does NOT fabricate adult verification or payment)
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

-- Allow 'admin' and 'manual' as subscription/payment providers for administrator-approved memberships
ALTER TABLE public.payment_records
  DROP CONSTRAINT IF EXISTS payment_records_provider_check;

ALTER TABLE public.payment_records
  ADD CONSTRAINT payment_records_provider_check
  CHECK (provider IN ('fib', 'fastpay', 'manual'));

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_provider_check;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_provider_check
  CHECK (provider IN ('fib', 'fastpay', 'admin', 'manual'));

-- 6. ADMIN MEMBERSHIP APPROVAL, EXTENSION, RESTORE & MANUAL DURATION RPC
-- Enforces:
--   1. Strict caller auth: auth.role() = 'service_role' OR (auth.uid() IS NOT NULL AND public.is_admin())
--   2. Supports direct administrator approval after onboarding (links paid payment_records row if present, creates manual record if p_mark_paid_manual=true, otherwise provider='admin')
--   3. Inclusive calendar duration math: valid_until = start_date + (N - 1), duration_days = (valid_until - start_date) + 1
--   4. Bounds check: 1 <= duration_days <= 1825 (5 years max)
--   5. On extend: loads existing subscription, preserves historical start_date, calculates extension from GREATEST(today, existing.valid_until + 1), and logs previous + new dates
--   6. Explicit 'restore' workflow for suspended users requiring fresh admin auth and explicit dates
--   7. On reject: if user had a verified payment, sets payment_status = 'refund_required' and updates paid payment_records row to 'refund_required'
--   8. Logs every action in admin_audit_logs with admin_user_id
DROP FUNCTION IF EXISTS public.admin_manage_membership_approval(uuid, text, date, integer, date, text);

CREATE OR REPLACE FUNCTION public.admin_manage_membership_approval(
  p_target_user_id uuid,
  p_action text, -- 'approve' | 'extend' | 'suspend' | 'restore' | 'reject'
  p_start_date date DEFAULT NULL,
  p_duration_days integer DEFAULT NULL,
  p_valid_until date DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_mark_paid_manual boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max_duration_days CONSTANT integer := 1825;
  v_admin_id uuid;
  v_admin_name text;
  v_profile record;
  v_existing_sub record;
  v_has_existing_sub boolean := false;
  v_payment record;
  v_payment_id text := NULL;
  v_payment_provider text := 'admin';
  v_today date;
  v_start_date date;
  v_extend_from date;
  v_valid_until date;
  v_calc_days integer;
  v_prev_start_date date;
  v_prev_valid_until date;
  v_prev_duration_days integer;
  v_prev_sub_status text;
  v_paid_rows_updated integer := 0;
  v_marked_manual_paid boolean := false;
  v_plan_price integer := 10000;
BEGIN
  IF NOT (
    auth.role() = 'service_role'
    OR (auth.uid() IS NOT NULL AND public.is_admin())
  ) THEN
    RAISE EXCEPTION 'Forbidden: Authorized administrator or service_role required';
  END IF;

  IF p_action NOT IN ('approve', 'extend', 'suspend', 'restore', 'reject') THEN
    RAISE EXCEPTION 'Invalid action: %', p_action;
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_target_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  SELECT * INTO v_existing_sub FROM public.subscriptions WHERE user_id = p_target_user_id;
  v_has_existing_sub := FOUND;

  IF v_has_existing_sub THEN
    v_prev_start_date := v_existing_sub.start_date;
    v_prev_valid_until := v_existing_sub.valid_until;
    v_prev_duration_days := v_existing_sub.duration_days;
    v_prev_sub_status := v_existing_sub.status;
  END IF;

  v_admin_id := auth.uid();
  IF v_admin_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(trim(first_name), ''), email, 'Admin')
    INTO v_admin_name
    FROM public.profiles
    WHERE id = v_admin_id;
  END IF;
  v_admin_name := COALESCE(v_admin_name, 'System Admin');

  v_today := (now() AT TIME ZONE 'Asia/Baghdad')::date;

  IF p_action IN ('approve', 'extend', 'restore') THEN
    -- Link latest verified payment record if user paid; if p_mark_paid_manual=true create verified manual payment record; otherwise provider='admin'
    SELECT * INTO v_payment
    FROM public.payment_records
    WHERE user_id = p_target_user_id
      AND status = 'paid'
      AND amount_iqd > 0
      AND currency = 'IQD'
      AND plan_id = 'plan_onboarding_access'
      AND provider IN ('fib', 'fastpay', 'manual')
    ORDER BY paid_at DESC NULLS LAST, created_at DESC
    LIMIT 1;

    IF FOUND THEN
      v_payment_id := v_payment.id;
      v_payment_provider := v_payment.provider;
    ELSIF p_action = 'approve' AND COALESCE(p_mark_paid_manual, false) = true THEN
      SELECT COALESCE(price_iqd, 10000) INTO v_plan_price
      FROM public.membership_plans
      WHERE id = 'plan_onboarding_access'
      LIMIT 1;
      v_plan_price := COALESCE(v_plan_price, 10000);

      v_payment_id := 'kr_manual_' || replace(p_target_user_id::text, '-', '') || '_' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint::text;
      v_payment_provider := 'manual';
      v_marked_manual_paid := true;

      INSERT INTO public.payment_records (
        id,
        user_id,
        provider,
        plan_id,
        plan_type,
        amount_iqd,
        currency,
        status,
        readable_code,
        metadata,
        paid_at
      )
      VALUES (
        v_payment_id,
        p_target_user_id,
        'manual',
        'plan_onboarding_access',
        'one_time',
        v_plan_price,
        'IQD',
        'paid',
        COALESCE(NULLIF(trim(p_reason), ''), 'MANUAL-OTHER'),
        jsonb_build_object(
          'paymentMethod', 'other_manual',
          'note', COALESCE(NULLIF(trim(p_reason), ''), 'پارەدان بە شێوازێکی تر (لەلایەن سەرپەرشتیارەوە پشتڕاستکرایەوە)'),
          'approvedByAdminId', v_admin_id
        ),
        now()
      );
    ELSE
      v_payment_id := NULL;
      v_payment_provider := 'admin';
    END IF;

    IF p_action = 'restore' THEN
      IF v_profile.application_status <> 'suspended'
         AND (NOT v_has_existing_sub OR v_existing_sub.status <> 'suspended') THEN
        RAISE EXCEPTION 'Action restore is only valid for suspended memberships';
      END IF;
    END IF;

    IF p_action = 'extend' THEN
      IF NOT v_has_existing_sub THEN
        RAISE EXCEPTION 'Cannot extend: no existing membership subscription found for user';
      END IF;

      -- Preserve existing historical start_date (never reset to today)
      v_start_date := COALESCE(v_existing_sub.start_date, p_start_date, v_today);

      -- Extension calculation begins at the later of Baghdad today or day after existing valid_until
      v_extend_from := COALESCE(
        p_start_date,
        GREATEST(
          v_today,
          COALESCE(v_existing_sub.valid_until + 1, v_today)
        )
      );

      IF p_valid_until IS NOT NULL THEN
        v_valid_until := p_valid_until;
      ELSIF p_duration_days IS NOT NULL THEN
        IF p_duration_days <= 0 OR p_duration_days > v_max_duration_days THEN
          RAISE EXCEPTION 'duration_days must be between 1 and %', v_max_duration_days;
        END IF;
        v_valid_until := v_extend_from + (p_duration_days - 1);
      ELSE
        RAISE EXCEPTION 'Administrator must specify explicit duration_days (1..%) or valid_until date', v_max_duration_days;
      END IF;

      IF v_valid_until < v_start_date THEN
        RAISE EXCEPTION 'valid_until (%) cannot be earlier than start_date (%)', v_valid_until, v_start_date;
      END IF;

      IF v_valid_until < v_today THEN
        RAISE EXCEPTION 'Extended valid_until (%) cannot be in the past (today is %)', v_valid_until, v_today;
      END IF;

      v_calc_days := (v_valid_until - v_start_date) + 1;
      IF v_calc_days < 1 OR v_calc_days > v_max_duration_days THEN
        RAISE EXCEPTION 'Total membership duration (% days) must be between 1 and % days', v_calc_days, v_max_duration_days;
      END IF;
    ELSE
      -- 'approve' or 'restore'
      v_start_date := COALESCE(p_start_date, v_today);

      IF p_valid_until IS NOT NULL THEN
        v_valid_until := p_valid_until;
      ELSIF p_duration_days IS NOT NULL THEN
        IF p_duration_days <= 0 OR p_duration_days > v_max_duration_days THEN
          RAISE EXCEPTION 'duration_days must be between 1 and %', v_max_duration_days;
        END IF;
        v_valid_until := v_start_date + (p_duration_days - 1);
      ELSE
        RAISE EXCEPTION 'Administrator must specify explicit duration_days (1..%) or valid_until date', v_max_duration_days;
      END IF;

      IF v_valid_until < v_start_date THEN
        RAISE EXCEPTION 'valid_until (%) cannot be earlier than start_date (%)', v_valid_until, v_start_date;
      END IF;

      IF v_valid_until < v_today THEN
        RAISE EXCEPTION 'valid_until (%) cannot be earlier than today (%)', v_valid_until, v_today;
      END IF;

      v_calc_days := (v_valid_until - v_start_date) + 1;
      IF v_calc_days < 1 OR v_calc_days > v_max_duration_days THEN
        RAISE EXCEPTION 'Membership duration (% days) must be between 1 and % days', v_calc_days, v_max_duration_days;
      END IF;
    END IF;

    UPDATE public.profiles
    SET
      application_status = 'approved',
      payment_status = CASE
        WHEN v_marked_manual_paid OR v_payment_id IS NOT NULL THEN 'paid'
        ELSE payment_status
      END,
      updated_at = now()
    WHERE id = p_target_user_id;

    UPDATE public.beta_access
    SET status = 'approved', approved_at = now(), approved_by = v_admin_id
    WHERE user_id = p_target_user_id;

    INSERT INTO public.subscriptions (
      id,
      user_id,
      tier,
      plan_id,
      plan_type,
      provider,
      status,
      duration_days,
      start_date,
      valid_until,
      auto_renew,
      approved_by,
      approved_at,
      last_payment_record_id,
      updated_at
    )
    VALUES (
      'sub_' || p_target_user_id::text,
      p_target_user_id,
      'premium',
      'plan_onboarding_access',
      'one_time',
      v_payment_provider,
      'active',
      v_calc_days,
      v_start_date,
      v_valid_until,
      false,
      v_admin_id,
      now(),
      v_payment_id,
      now()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      tier = 'premium',
      plan_type = 'one_time',
      provider = EXCLUDED.provider,
      status = 'active',
      duration_days = EXCLUDED.duration_days,
      start_date = EXCLUDED.start_date,
      valid_until = EXCLUDED.valid_until,
      auto_renew = false,
      approved_by = COALESCE(EXCLUDED.approved_by, public.subscriptions.approved_by),
      approved_at = now(),
      last_payment_record_id = COALESCE(EXCLUDED.last_payment_record_id, public.subscriptions.last_payment_record_id),
      updated_at = now();

    INSERT INTO public.admin_audit_logs (action_ku, admin_user_id, admin_username, target_ku, details)
    VALUES (
      CASE
        WHEN p_action = 'extend'
          THEN format('درێژکردنەوەی ماوەی ئەندامێتی (%s تا %s • کۆی %s ڕۆژ)', v_start_date, v_valid_until, v_calc_days)
        WHEN p_action = 'restore'
          THEN format('چالاککردنەوەی ئەندامێتی ڕاگیراو (%s تا %s • %s ڕۆژ)', v_start_date, v_valid_until, v_calc_days)
        WHEN v_marked_manual_paid
          THEN format('پەسەندکردنی ئەندامێتی (بە شێوازێکی تر پارەی دا • %s تا %s • %s ڕۆژ)', v_start_date, v_valid_until, v_calc_days)
        ELSE format('پەسەندکردنی ئەندامێتی و دیاریکردنی ماوە (%s تا %s • %s ڕۆژ)', v_start_date, v_valid_until, v_calc_days)
      END,
      v_admin_id,
      v_admin_name,
      COALESCE(NULLIF(v_profile.first_name, ''), v_profile.email, p_target_user_id::text),
      jsonb_build_object(
        'action', p_action,
        'target_user_id', p_target_user_id,
        'payment_record_id', v_payment_id,
        'payment_provider', v_payment_provider,
        'marked_manual_paid', v_marked_manual_paid,
        'previous_application_status', v_profile.application_status,
        'new_application_status', 'approved',
        'previous_subscription_status', v_prev_sub_status,
        'new_subscription_status', 'active',
        'previous_start_date', v_prev_start_date,
        'previous_valid_until', v_prev_valid_until,
        'previous_duration_days', v_prev_duration_days,
        'extend_from_date', v_extend_from,
        'new_start_date', v_start_date,
        'new_valid_until', v_valid_until,
        'new_duration_days', v_calc_days,
        'reason', p_reason
      )
    );

    RETURN jsonb_build_object(
      'success', true,
      'action', p_action,
      'start_date', v_start_date,
      'valid_until', v_valid_until,
      'duration_days', v_calc_days,
      'payment_record_id', v_payment_id,
      'marked_manual_paid', v_marked_manual_paid
    );

  ELSIF p_action = 'suspend' THEN
    UPDATE public.profiles
    SET application_status = 'suspended', updated_at = now()
    WHERE id = p_target_user_id;

    UPDATE public.beta_access
    SET status = 'suspended'
    WHERE user_id = p_target_user_id;

    UPDATE public.subscriptions
    SET status = 'suspended', tier = 'free', updated_at = now()
    WHERE user_id = p_target_user_id;

    INSERT INTO public.admin_audit_logs (action_ku, admin_user_id, admin_username, target_ku, details)
    VALUES (
      'ڕاگرتنی ئەندامێتی بەشداربوو',
      v_admin_id,
      v_admin_name,
      COALESCE(NULLIF(v_profile.first_name, ''), v_profile.email, p_target_user_id::text),
      jsonb_build_object(
        'action', 'suspend',
        'target_user_id', p_target_user_id,
        'previous_application_status', v_profile.application_status,
        'new_application_status', 'suspended',
        'previous_start_date', v_prev_start_date,
        'previous_valid_until', v_prev_valid_until,
        'reason', p_reason
      )
    );

    RETURN jsonb_build_object('success', true, 'action', 'suspend');

  ELSIF p_action = 'reject' THEN
    UPDATE public.payment_records
    SET
      status = 'refund_required',
      error_message = COALESCE(NULLIF(trim(p_reason), ''), 'Application rejected after payment; manual refund required')
    WHERE user_id = p_target_user_id
      AND status = 'paid'
      AND amount_iqd = 10000
      AND currency = 'IQD'
      AND plan_id = 'plan_onboarding_access';

    GET DIAGNOSTICS v_paid_rows_updated = ROW_COUNT;

    UPDATE public.profiles
    SET
      application_status = 'rejected',
      payment_status = CASE
        WHEN payment_status = 'paid' OR v_paid_rows_updated > 0 THEN 'refund_required'
        ELSE payment_status
      END,
      updated_at = now()
    WHERE id = p_target_user_id;

    UPDATE public.beta_access
    SET status = 'rejected'
    WHERE user_id = p_target_user_id;

    UPDATE public.subscriptions
    SET status = 'cancelled', tier = 'free', updated_at = now()
    WHERE user_id = p_target_user_id;

    INSERT INTO public.admin_audit_logs (action_ku, admin_user_id, admin_username, target_ku, details)
    VALUES (
      'ڕەتکردنەوەی داواکاری ئەندامبوون',
      v_admin_id,
      v_admin_name,
      COALESCE(NULLIF(v_profile.first_name, ''), v_profile.email, p_target_user_id::text),
      jsonb_build_object(
        'action', 'reject',
        'target_user_id', p_target_user_id,
        'previous_application_status', v_profile.application_status,
        'new_application_status', 'rejected',
        'previous_payment_status', v_profile.payment_status,
        'new_payment_status', CASE WHEN v_profile.payment_status = 'paid' OR v_paid_rows_updated > 0 THEN 'refund_required' ELSE v_profile.payment_status END,
        'paid_payment_records_marked_refund_required', v_paid_rows_updated,
        'reason', p_reason
      )
    );

    RETURN jsonb_build_object(
      'success', true,
      'action', 'reject',
      'refund_required', (v_profile.payment_status = 'paid' OR v_paid_rows_updated > 0)
    );
  END IF;

  RETURN jsonb_build_object('success', false);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_membership_approval(uuid, text, date, integer, date, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_manage_membership_approval(uuid, text, date, integer, date, text, boolean) TO authenticated, service_role;

-- 6b. SECURE ADMIN PAYMENT REFUND STATUS RPC
-- Tracks manual refund workflows ('refund_required' -> 'refunded') without fabricating automatic gateway completion.
CREATE OR REPLACE FUNCTION public.admin_manage_payment_refund(
  p_target_user_id uuid,
  p_action text, -- 'mark_refund_required' | 'mark_refunded'
  p_refund_reference text DEFAULT NULL,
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
  v_payment record;
  v_new_status text;
BEGIN
  IF NOT (
    auth.role() = 'service_role'
    OR (auth.uid() IS NOT NULL AND public.is_admin())
  ) THEN
    RAISE EXCEPTION 'Forbidden: Authorized administrator or service_role required';
  END IF;

  IF p_action NOT IN ('mark_refund_required', 'mark_refunded') THEN
    RAISE EXCEPTION 'Invalid refund action: %', p_action;
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_target_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  v_admin_id := auth.uid();
  IF v_admin_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(trim(first_name), ''), email, 'Admin')
    INTO v_admin_name
    FROM public.profiles
    WHERE id = v_admin_id;
  END IF;
  v_admin_name := COALESCE(v_admin_name, 'System Admin');

  IF p_action = 'mark_refund_required' THEN
    SELECT * INTO v_payment
    FROM public.payment_records
    WHERE user_id = p_target_user_id
      AND status = 'paid'
    ORDER BY paid_at DESC NULLS LAST, created_at DESC
    LIMIT 1;

    IF NOT FOUND AND v_profile.payment_status <> 'paid' THEN
      RAISE EXCEPTION 'No paid payment record found to mark for refund';
    END IF;

    v_new_status := 'refund_required';

    IF v_payment.id IS NOT NULL THEN
      UPDATE public.payment_records
      SET
        status = 'refund_required',
        error_message = COALESCE(NULLIF(trim(p_reason), ''), 'Manual refund required'),
        metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
          'refund_marked_required_at', now(),
          'refund_marked_by', v_admin_id
        )
      WHERE id = v_payment.id;
    END IF;

  ELSIF p_action = 'mark_refunded' THEN
    SELECT * INTO v_payment
    FROM public.payment_records
    WHERE user_id = p_target_user_id
      AND status = 'refund_required'
    ORDER BY created_at DESC
    LIMIT 1;

    IF NOT FOUND AND v_profile.payment_status <> 'refund_required' THEN
      RAISE EXCEPTION 'Payment must be in refund_required state before marking as refunded';
    END IF;

    v_new_status := 'refunded';

    IF v_payment.id IS NOT NULL THEN
      UPDATE public.payment_records
      SET
        status = 'refunded',
        metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
          'refunded_at', now(),
          'refunded_by', v_admin_id,
          'refund_reference', NULLIF(trim(COALESCE(p_refund_reference, '')), ''),
          'refund_reason', NULLIF(trim(COALESCE(p_reason, '')), '')
        )
      WHERE id = v_payment.id;
    END IF;

    UPDATE public.subscriptions
    SET status = 'cancelled', tier = 'free', updated_at = now()
    WHERE user_id = p_target_user_id;
  END IF;

  UPDATE public.profiles
  SET payment_status = v_new_status, updated_at = now()
  WHERE id = p_target_user_id;

  INSERT INTO public.admin_audit_logs (action_ku, admin_user_id, admin_username, target_ku, details)
  VALUES (
    CASE WHEN v_new_status = 'refunded'
      THEN 'تۆمارکردنی تەواوبوونی گەڕاندنەوەی پارە (Refunded)'
      ELSE 'دیاریکردنی پێویستی گەڕاندنەوەی پارە (Refund Required)'
    END,
    v_admin_id,
    v_admin_name,
    COALESCE(NULLIF(v_profile.first_name, ''), v_profile.email, p_target_user_id::text),
    jsonb_build_object(
      'action', p_action,
      'target_user_id', p_target_user_id,
      'payment_record_id', v_payment.id,
      'previous_payment_status', v_profile.payment_status,
      'new_payment_status', v_new_status,
      'refund_reference', NULLIF(trim(COALESCE(p_refund_reference, '')), ''),
      'reason', p_reason
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'action', p_action,
    'payment_status', v_new_status,
    'payment_record_id', v_payment.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_payment_refund(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_manage_payment_refund(uuid, text, text, text) TO authenticated, service_role;

-- 7. ONBOARDING QUESTIONNAIRE RESPONSES TABLE (Strictly Private & One-Time Only)
CREATE TABLE IF NOT EXISTS public.onboarding_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  primary_reason text NOT NULL,
  difficult_moments text NOT NULL,
  life_interference text NOT NULL,
  desired_improvement text NOT NULL,
  thirty_day_goals text[] NOT NULL DEFAULT '{}',
  support_preference text NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_onboarding_responses_user_id 
  ON public.onboarding_responses(user_id);

-- Enforce single submission per user & automatic server/DB profile update
CREATE OR REPLACE FUNCTION public.handle_onboarding_submission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_goal text;
BEGIN
  IF TG_OP = 'INSERT' AND TG_WHEN = 'BEFORE' THEN
    IF EXISTS (SELECT 1 FROM public.onboarding_responses WHERE user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Onboarding questionnaire has already been submitted for this user'
        USING ERRCODE = 'unique_violation';
    END IF;
    NEW.completed_at := COALESCE(NEW.completed_at, now());
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND TG_WHEN = 'AFTER' THEN
    UPDATE public.profiles
    SET
      onboarding_completed = true,
      onboarding_completed_at = NEW.completed_at,
      updated_at = now()
    WHERE id = NEW.user_id;

    IF NEW.thirty_day_goals IS NOT NULL THEN
      FOREACH v_goal IN ARRAY NEW.thirty_day_goals LOOP
        IF length(trim(v_goal)) > 0 THEN
          INSERT INTO public.user_goals (user_id, goal_key)
          VALUES (NEW.user_id, trim(v_goal))
          ON CONFLICT (user_id, goal_key) DO NOTHING;
        END IF;
      END LOOP;
    END IF;
    RETURN NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_onboarding_before_insert ON public.onboarding_responses;
CREATE TRIGGER trg_onboarding_before_insert
  BEFORE INSERT ON public.onboarding_responses
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_onboarding_submission();

DROP TRIGGER IF EXISTS trg_onboarding_after_insert ON public.onboarding_responses;
CREATE TRIGGER trg_onboarding_after_insert
  AFTER INSERT ON public.onboarding_responses
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_onboarding_submission();

-- One-time only: revoke UPDATE & DELETE from normal users on onboarding_responses
REVOKE ALL ON public.onboarding_responses FROM anon, authenticated;
GRANT SELECT, INSERT ON public.onboarding_responses TO authenticated;

ALTER TABLE public.onboarding_responses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can insert own onboarding response" ON public.onboarding_responses;
DROP POLICY IF EXISTS "Users can view own onboarding response" ON public.onboarding_responses;
DROP POLICY IF EXISTS "Users can update own onboarding response" ON public.onboarding_responses;
DROP POLICY IF EXISTS "Admins can view all onboarding responses" ON public.onboarding_responses;

CREATE POLICY "Users can insert own onboarding response" ON public.onboarding_responses
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can view own onboarding response" ON public.onboarding_responses
  FOR SELECT USING (auth.uid() = user_id);

-- 8. ENSURE BETA_ACCESS CHECK CONSTRAINT SUPPORTS 'rejected'
ALTER TABLE public.beta_access
  DROP CONSTRAINT IF EXISTS beta_access_status_check;

ALTER TABLE public.beta_access
  ADD CONSTRAINT beta_access_status_check 
  CHECK (status IN ('pending', 'approved', 'rejected', 'suspended'));
