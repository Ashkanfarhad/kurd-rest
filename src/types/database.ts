export type UserRoleType = 'user' | 'moderator' | 'admin';
export type BetaAccessStatus = 'pending' | 'approved' | 'suspended';
export type MoodType = 'great' | 'good' | 'neutral' | 'struggling' | 'stressed';
export type AgeCategory = 'under_18' | '18_24' | '25_35' | 'over_35';
export type MembershipTier = 'free' | 'premium';
export type DbApplicationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type DbPaymentAccessStatus = 'unpaid' | 'pending' | 'paid' | 'refund_required' | 'refunded';

export interface DbProfile {
  id: string; // uuid references auth.users
  email?: string;
  phone_number?: string;
  first_name: string;
  last_name?: string;
  age_category: AgeCategory;
  is_adult_verified: boolean;
  avatar_url?: string;
  streak_days: number;
  best_streak: number;
  total_checkins: number;
  last_checkin_date?: string;
  current_challenge_id?: string;
  onboarding_completed: boolean;
  onboarding_completed_at?: string;
  must_change_password?: boolean;
  application_status?: DbApplicationStatus;
  payment_status?: DbPaymentAccessStatus;
  daily_reminder: boolean;
  reminder_time: string;
  anonymous_in_community: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbOnboardingResponse {
  id: string;
  user_id: string;
  primary_reason: string;
  difficult_moments: string;
  life_interference: string;
  desired_improvement: string;
  thirty_day_goals: string[];
  support_preference: string;
  completed_at: string;
  created_at: string;
}

export interface DbUserRole {
  id: string;
  user_id: string;
  role: UserRoleType;
  granted_at: string;
  granted_by?: string;
}

export interface DbBetaAccess {
  id: string;
  user_id: string;
  email: string;
  status: BetaAccessStatus;
  approved_at?: string;
  approved_by?: string;
  notes?: string;
  created_at: string;
}

export interface DbDailyCheckIn {
  id: string;
  user_id: string;
  date: string; // YYYY-MM-DD
  mood: MoodType;
  clean_day: boolean;
  urge_intensity: number;
  completed_habits: string[];
  reflection?: string;
  created_at: string;
}

export interface DbChallenge {
  id: string;
  slug: string;
  title_ku: string;
  badge_ku: string;
  summary_ku: string;
  duration_days: number;
  stage_count: number;
  is_premium: boolean;
  is_age_gated: boolean;
  enrolled_count: number;
  created_at: string;
}

export interface DbUserChallengeProgress {
  id: string;
  user_id: string;
  challenge_id: string;
  completed_days: number[];
  status: 'active' | 'paused' | 'completed';
  enrolled_at: string;
  completed_at?: string;
}

export interface DbCourse {
  id: string;
  slug: string;
  title_ku: string;
  summary_ku: string;
  category: 'dopamine' | 'psychology' | 'digital_wellness' | 'habits' | 'relationships';
  category_ku: string;
  read_time_minutes: number;
  is_premium: boolean;
  is_age_gated: boolean;
  created_at: string;
}

export interface DbLesson {
  id: string;
  course_id: string;
  slug: string;
  title_ku: string;
  key_takeaway_ku: string;
  content_ku: string[];
  suggested_action_ku: string;
  audio_duration_minutes?: number;
  created_at: string;
}

export interface DbLessonProgress {
  id: string;
  user_id: string;
  lesson_id: string;
  is_bookmarked: boolean;
  is_completed: boolean;
  completed_at?: string;
}

export interface DbCommunityPost {
  id: string;
  author_id: string;
  author_alias: string;
  category: 'celebration' | 'reflection' | 'question' | 'encouragement';
  category_ku: string;
  content_ku: string;
  streak_day_at_post: number;
  likes_count: number;
  is_flagged: boolean;
  is_adult_section: boolean;
  created_at: string;
}

export interface DbCommunityComment {
  id: string;
  post_id: string;
  author_id: string;
  author_alias: string;
  content_ku: string;
  created_at: string;
}

export interface DbReport {
  id: string;
  post_id: string;
  reported_by: string;
  reason_ku: string;
  status: 'pending' | 'resolved' | 'dismissed';
  created_at: string;
}

export interface DbSubscription {
  id: string;
  user_id: string;
  tier: MembershipTier;
  plan_id: string;
  plan_type: 'one_time';
  provider: 'fib' | 'fastpay';
  status: 'pending_approval' | 'active' | 'suspended' | 'cancelled' | 'expired';
  duration_days?: number | null;
  start_date?: string | null;
  valid_until?: string | null;
  auto_renew: false;
  approved_by?: string | null;
  approved_at?: string | null;
  last_payment_record_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbAdminAuditLog {
  id: string;
  action_ku: string;
  admin_user_id?: string;
  admin_username?: string;
  target_ku?: string;
  details?: Record<string, any>;
  created_at: string;
}
