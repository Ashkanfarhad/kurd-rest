-- ============================================================================
-- KURD RESET (کورد ڕیسێت) - Iraqi Local Payments (FIB & FastPay) Schema
-- Migration 2 of 3: 20261103_iraqi_payments.sql
-- Execute SECOND in Supabase SQL Editor (after 20261031_kurd_reset_init.sql).
--
-- RULES:
-- - Currency: IQD (Iraqi Dinar)
-- - Single active initial access fee: 10,000 IQD, ONE-TIME payment ('one_time')
-- - NO fixed duration, NO automatic monthly or annual renewal
-- - Obsolete monthly (15,000 IQD) & annual (120,000 IQD) plans deactivated/removed
-- - Admin explicitly controls membership start_date and valid_until per user
-- ============================================================================

-- 1. Membership Plans Table
-- NOTE: duration_days is NULL for admin-controlled one-time access
CREATE TABLE IF NOT EXISTS public.membership_plans (
  id TEXT PRIMARY KEY,
  plan_type TEXT NOT NULL DEFAULT 'one_time',
  name_ku TEXT NOT NULL,
  description_ku TEXT NOT NULL,
  price_iqd INTEGER NOT NULL CHECK (price_iqd > 0),
  duration_days INTEGER CHECK (duration_days IS NULL OR duration_days > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  features_ku JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT membership_plans_one_time_active_check CHECK (plan_type = 'one_time' OR is_active = false)
);

-- Non-destructive idempotent upgrade if table existed with older constraints/columns
ALTER TABLE public.membership_plans
  ALTER COLUMN duration_days DROP NOT NULL;

ALTER TABLE public.membership_plans
  DROP CONSTRAINT IF EXISTS membership_plans_plan_type_check;

ALTER TABLE public.membership_plans
  DROP CONSTRAINT IF EXISTS membership_plans_duration_days_check;

ALTER TABLE public.membership_plans
  DROP CONSTRAINT IF EXISTS membership_plans_one_time_active_check;

-- Deactivate any legacy monthly or annual plans cleanly without breaking historical FKs
UPDATE public.membership_plans
SET
  is_active = false,
  updated_at = NOW()
WHERE id IN ('plan_monthly', 'plan_annual')
   OR plan_type IN ('monthly', 'annual');

ALTER TABLE public.membership_plans
  ADD CONSTRAINT membership_plans_duration_days_check
  CHECK (duration_days IS NULL OR duration_days > 0);

ALTER TABLE public.membership_plans
  ADD CONSTRAINT membership_plans_one_time_active_check
  CHECK (plan_type = 'one_time' OR is_active = false);

-- Seed canonical 10,000 IQD one-time initial membership fee
INSERT INTO public.membership_plans (
  id,
  plan_type,
  name_ku,
  description_ku,
  price_iqd,
  duration_days,
  is_active,
  features_ku
)
VALUES (
  'plan_onboarding_access',
  'one_time',
  'ڕسووماتی ئەندامێتی دەستپێک (پارەدانی یەکجارە)',
  'پارەدانی یەکجارەی ١٠،٠٠٠ دیناری عێراقی؛ ماوەی ئەندامێتی لەلایەن سەرپەرشتیارەوە دیاری دەکرێت و نوێبوونەوەی خۆکار نییە.',
  10000,
  NULL,
  true,
  '["پارەدانی یەکجارە (١٠،٠٠٠ IQD) بەبێ نوێبوونەوەی خۆکار", "پێداچوونەوە و دیاریکردنی ماوەی دەستگەیشتن لەلایەن سەرپەرشتیارەوە", "دەستگەیشتن بە تەواوی بەشەکان لە دوای پشتڕاستکردنەوەی پارەدان و پەسەندکردنی سەرپەرشتیار", "پشتیوانی فەرمی لە ڕێگەی دەروازەکانی FIB و FastPay"]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  plan_type = 'one_time',
  name_ku = EXCLUDED.name_ku,
  description_ku = EXCLUDED.description_ku,
  price_iqd = 10000,
  duration_days = NULL,
  is_active = true,
  features_ku = EXCLUDED.features_ku,
  updated_at = NOW();

-- 2. Payment Records Table (Verified Server-Side via FIB & FastPay in IQD)
CREATE TABLE IF NOT EXISTS public.payment_records (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('fib', 'fastpay')),
  plan_id TEXT NOT NULL REFERENCES public.membership_plans(id),
  plan_type TEXT NOT NULL DEFAULT 'one_time',
  amount_iqd INTEGER NOT NULL CHECK (amount_iqd > 0),
  currency TEXT NOT NULL DEFAULT 'IQD' CHECK (currency = 'IQD'),
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'cancelled', 'refund_required', 'refunded')) DEFAULT 'pending',
  external_reference_id TEXT,
  payment_url TEXT,
  qr_code_data TEXT,
  readable_code TEXT,
  error_message TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

ALTER TABLE public.payment_records
  DROP CONSTRAINT IF EXISTS payment_records_plan_type_check;

UPDATE public.payment_records
SET plan_type = 'one_time'
WHERE plan_type IN ('monthly', 'annual');

ALTER TABLE public.payment_records
  ADD CONSTRAINT payment_records_plan_type_check
  CHECK (plan_type = 'one_time');

CREATE INDEX IF NOT EXISTS idx_payment_records_user_id ON public.payment_records(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_records_status ON public.payment_records(status);

-- 3. Admin-Controlled Memberships Table (stored in public.subscriptions for compatibility)
-- Stores start_date and valid_until separately; NO fixed duration or auto-renewal.
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'premium')),
  plan_id TEXT NOT NULL REFERENCES public.membership_plans(id),
  plan_type TEXT NOT NULL DEFAULT 'one_time',
  provider TEXT NOT NULL CHECK (provider IN ('fib', 'fastpay')),
  status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'active', 'suspended', 'cancelled', 'expired')),
  duration_days INTEGER CHECK (duration_days IS NULL OR (duration_days > 0 AND duration_days <= 1825)),
  start_date DATE,
  valid_until DATE,
  auto_renew BOOLEAN NOT NULL DEFAULT false CHECK (auto_renew = false),
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  last_payment_record_id TEXT REFERENCES public.payment_records(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT subscriptions_active_dates_check CHECK (
    status <> 'active' OR (
      start_date IS NOT NULL
      AND valid_until IS NOT NULL
      AND valid_until >= start_date
      AND (valid_until - start_date + 1) <= 1825
    )
  )
);

-- Idempotent additive upgrades if subscriptions table existed earlier
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS duration_days INTEGER,
  ADD COLUMN IF NOT EXISTS auto_renew BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'free';

ALTER TABLE public.subscriptions
  ALTER COLUMN start_date DROP NOT NULL,
  ALTER COLUMN valid_until DROP NOT NULL;

UPDATE public.subscriptions
SET plan_type = 'one_time', auto_renew = false
WHERE plan_type IN ('monthly', 'annual') OR auto_renew = true;

ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_plan_type_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_plan_type_check CHECK (plan_type = 'one_time');

ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_status_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_status_check CHECK (status IN ('pending_approval', 'active', 'suspended', 'cancelled', 'expired'));

ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_auto_renew_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_auto_renew_check CHECK (auto_renew = false);

ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_duration_days_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_duration_days_check CHECK (duration_days IS NULL OR (duration_days > 0 AND duration_days <= 1825));

ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_active_dates_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_active_dates_check CHECK (
  status <> 'active' OR (
    start_date IS NOT NULL
    AND valid_until IS NOT NULL
    AND valid_until >= start_date
    AND (valid_until - start_date + 1) <= 1825
  )
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON public.subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status_valid_until ON public.subscriptions(status, valid_until);

-- ============================================================================
-- STRICT TABLE PERMISSIONS & RLS (SERVER-SIDE SERVICE_ROLE WRITES ONLY FOR PAYMENTS)
-- ============================================================================
REVOKE ALL ON public.membership_plans FROM anon, authenticated;
GRANT SELECT ON public.membership_plans TO anon, authenticated;

-- Normal users CANNOT insert, update, or delete payment_records directly!
-- Only server-side endpoints (using service_role) write verified FIB/FastPay transactions.
REVOKE ALL ON public.payment_records FROM anon, authenticated;
GRANT SELECT ON public.payment_records TO authenticated;

-- Normal users CANNOT insert, update, or delete subscriptions directly!
-- Only authorized admin RPC/server-side service_role writes membership dates/statuses.
REVOKE ALL ON public.subscriptions FROM anon, authenticated;
GRANT SELECT ON public.subscriptions TO authenticated;

ALTER TABLE public.membership_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active plans" ON public.membership_plans;
CREATE POLICY "Public read active plans" ON public.membership_plans
  FOR SELECT USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "Admin full access membership_plans" ON public.membership_plans;
CREATE POLICY "Admin full access membership_plans" ON public.membership_plans
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users can read own payment records" ON public.payment_records;
CREATE POLICY "Users can read own payment records" ON public.payment_records
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admin read payment records" ON public.payment_records;
DROP POLICY IF EXISTS "Admin full access payment_records" ON public.payment_records;
CREATE POLICY "Admin read payment records" ON public.payment_records
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Users can read own subscriptions" ON public.subscriptions;
CREATE POLICY "Users can read own subscriptions" ON public.subscriptions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admin full access subscriptions" ON public.subscriptions;
CREATE POLICY "Admin full access subscriptions" ON public.subscriptions
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
