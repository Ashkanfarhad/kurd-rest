-- ============================================================================
-- KURD RESET — Open Private Daily Check-ins & 24h Auto-Moderate Support
-- Allows any authenticated member to manage their own private daily_checkins
-- immediately after starting (without blocking behind approval/date gates).
-- Privacy is strictly preserved: users can ONLY access auth.uid() = user_id.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.daily_checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date date NOT NULL,
  mood text NOT NULL CHECK (mood IN ('great', 'good', 'neutral', 'struggling', 'stressed')) DEFAULT 'neutral',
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

-- Ensure all columns exist on older installations
ALTER TABLE public.daily_checkins
  ADD COLUMN IF NOT EXISTS mood_score integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS energy_score integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS focus_score integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS sleep_score integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS control_score integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS clean_day boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS urge_intensity integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed_habits text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS reflection text,
  ADD COLUMN IF NOT EXISTS notes text;

-- Ensure RLS is enabled and owners can always manage their own check-ins
ALTER TABLE public.daily_checkins ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_checkins TO authenticated;

DROP POLICY IF EXISTS "Users can manage their own daily checkins" ON public.daily_checkins;
CREATE POLICY "Users can manage their own daily checkins"
  ON public.daily_checkins FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Ensure safe column-level UPDATE grants on public.profiles for authenticated users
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
