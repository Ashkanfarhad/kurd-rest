export type AgeCategory = 'under_18' | '18_24' | '25_35' | 'over_35';
export type UserRole = 'user' | 'moderator' | 'admin';
export type MembershipTier = 'free' | 'premium';

export type ApplicationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type PaymentAccessStatus = 'unpaid' | 'pending' | 'paid' | 'refund_required' | 'refunded';

export interface OnboardingResponse {
  id: string;
  userId: string;
  primaryGoalKu: string;
  screenTimeHoursKu: string;
  contentCategoryKu: string;
  sleepImpactLevelKu: string;
  desiredSupportKu: string[];
  commitmentLevelKu: string;
  completedAt: string;
  // legacy backward-compatible fields
  primaryReason?: string;
  difficultMoments?: string;
  lifeInterference?: string;
  desiredImprovement?: string;
  thirtyDayGoals?: string[];
  supportPreference?: string;
}

export interface UserProfile {
  id: string;
  telegramId?: string | number;
  email?: string;
  phoneNumber?: string;
  username?: string;
  firstName: string;
  lastName?: string;
  photoUrl?: string;
  ageCategory: AgeCategory;
  isAdultVerified: boolean;
  role: UserRole;
  applicationStatus?: ApplicationStatus;
  paymentStatus?: PaymentAccessStatus;
  goals: string[];
  streakDays: number;
  bestStreak: number;
  totalCheckins: number;
  lastCheckinDate?: string;
  joinedDate: string;
  membership: {
    tier: MembershipTier;
    startDate?: string;
    validUntil?: string;
    durationDays?: number;
    subscriptionStatus?: 'pending_approval' | 'active' | 'suspended' | 'cancelled' | 'expired';
    totalPaidIqd?: number;
    subscriptionId?: string;
    autoRenew?: boolean;
  };
  currentChallengeId?: string;
  completedChallengeDays: Record<string, number[]>; // challengeId -> array of completed day numbers
  bookmarks: string[]; // article IDs
  onboardingCompleted: boolean;
  onboardingCompletedAt?: string;
  timerStartedAt?: string;
  mustChangePassword?: boolean;
  preferences: {
    dailyReminder: boolean;
    reminderTime: string;
    anonymousInCommunity: boolean;
    allowAudioReflections: boolean;
  };
}

export interface MembershipApplicant {
  id: string;
  userId: string;
  fullName: string;
  phoneNumber: string;
  email: string;
  joinedDate: string;
  createdAt?: string;
  onboardingCompleted: boolean;
  onboardingCompletedAt?: string;
  paymentStatus: PaymentAccessStatus;
  applicationStatus: ApplicationStatus;
  role: UserRole;
  streakDays?: number;
  mustChangePassword?: boolean;
  membershipStartDate?: string;
  membershipValidUntil?: string;
  membershipDurationDays?: number;
  subscriptionStatus?: 'pending_approval' | 'active' | 'suspended' | 'cancelled' | 'expired';
}

export type MoodType = 'great' | 'good' | 'neutral' | 'struggling' | 'stressed';

export type ProgressMetricType = 'mood' | 'energy' | 'focus' | 'sleep' | 'control';

export interface DailyCheckIn {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  cleanDay?: boolean; // Did you stay resilient / clean today?
  moodScore: number; // 1 to 5: How do I feel today? (مۆدم)
  energyScore: number; // 1 to 5: Daily energy (وزەم)
  focusScore: number; // 1 to 5: Concentration (سەرنجم)
  sleepScore: number; // 1 to 5: Sleep quality (خەوم)
  controlScore: number; // 1 to 5: Habit management (کۆنترۆڵی عادەتەکانم)
  mood?: MoodType;
  urgeIntensity?: number; // 0 to 10 scale
  completedHabits?: string[]; // habit IDs
  reflection?: string;
  notes?: string;
  createdAt: string;
}

export interface HabitItem {
  id: string;
  titleKu: string;
  descriptionKu: string;
  iconName: string;
  category: 'mind' | 'body' | 'focus' | 'environment';
}

export interface ChallengeDay {
  dayNumber: number;
  titleKu: string;
  conceptKu: string;
  actionKu: string;
  reflectionQuestionKu: string;
  estimatedMinutes: number;
}

export interface ChallengeWeek {
  weekNumber: number;
  titleKu: string;
  descriptionKu: string;
  days: ChallengeDay[];
}

export interface Challenge {
  id: string;
  slug: string;
  titleKu: string;
  badgeKu: string;
  summaryKu: string;
  durationDays: number;
  stageCount: number;
  isPremium: boolean;
  isAgeGated: boolean; // Requires 18+ verification
  weeks: ChallengeWeek[];
  enrolledCount: number;
}

export interface AcademyArticle {
  id: string;
  slug: string;
  titleKu: string;
  summaryKu: string;
  category: 'dopamine' | 'psychology' | 'digital_wellness' | 'habits' | 'relationships';
  categoryKu: string;
  readTimeMinutes: number;
  isPremium: boolean;
  isAgeGated: boolean;
  keyTakeawayKu: string;
  contentKu: string[];
  suggestedActionKu: string;
  audioDurationMinutes?: number;
}

export interface CommunityReply {
  id: string;
  authorAlias: string;
  contentKu: string;
  createdAt: string;
  isStaff?: boolean;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorAlias: string;
  authorTier: MembershipTier;
  isStaff?: boolean;
  category: 'celebration' | 'reflection' | 'question' | 'encouragement';
  categoryKu: string;
  contentKu: string;
  streakDayAtPost: number;
  likesCount: number;
  hasLiked?: boolean;
  replies: CommunityReply[];
  isFlagged?: boolean;
  reportCount?: number;
  createdAt: string;
  isAdultSection?: boolean;
}

export type PaymentProvider = 'fib' | 'fastpay';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled' | 'refund_required' | 'refunded';

export type PlanBillingCycle = 'one_time';

export interface MembershipPlan {
  id: string;
  planType: PlanBillingCycle;
  nameKu: string;
  descriptionKu: string;
  priceIqd: number;
  durationDays: number | null;
  isActive: boolean;
  featuresKu: string[];
}

export interface PaymentRecord {
  id: string;
  userId: string;
  provider: PaymentProvider | 'manual';
  planId: string;
  planType: PlanBillingCycle;
  amountIqd: number;
  currency: 'IQD';
  status: PaymentStatus;
  externalReferenceId?: string;
  paymentUrl?: string;
  qrCodeData?: string;
  readableCode?: string;
  createdAt: string;
  paidAt?: string;
  errorMessage?: string;
  metadata?: Record<string, any>;
}

export interface Subscription {
  id: string;
  userId: string;
  tier?: MembershipTier;
  planId: string;
  planType: PlanBillingCycle;
  provider: PaymentProvider | 'admin' | 'manual';
  status: 'pending_approval' | 'active' | 'suspended' | 'cancelled' | 'expired';
  durationDays?: number | null;
  startDate?: string;
  validUntil?: string;
  approvedBy?: string;
  approvedAt?: string;
  lastPaymentRecordId?: string;
  autoRenew: false;
}

export interface AdminStats {
  totalMembers: number;
  activeMembers: number;
  premiumMembers: number;
  totalRevenueIqd: number;
  checkinsThisWeek: number;
  openReportsCount: number;
  completedChallengesCount: number;
}

export interface AuditLogEntry {
  id: string;
  actionKu: string;
  adminUsername: string;
  targetKu: string;
  timestamp: string;
}

export interface EmergencyTechnique {
  id: string;
  titleKu: string;
  subtitleKu: string;
  durationMinutes: number;
  type: 'breathing' | 'grounding' | 'cold_reset' | 'affirmation';
  stepsKu: string[];
}

export type PersonalLevelId = 1 | 2 | 3 | 4 | 5;

export interface PersonalLevelInfo {
  level: PersonalLevelId;
  titleKu: string;
  descriptionKu: string;
  minPoints: number;
}

export interface BodyWellbeingAssessment {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  sleepQuality: number; // 1 to 5
  dailyEnergy: number; // 1 to 5
  physicalActivity: number; // 1 to 5
  generalWellbeing: number; // 1 to 5
  routineQuality: number; // 1 to 5
  notes?: string;
  createdAt: string;
}

export interface MindWellbeingAssessment {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  focusScore: number; // 1 to 5
  moodScore: number; // 1 to 5
  stressLevel: number; // 1 to 5
  emotionalBalance: number; // 1 to 5
  urgeManagement: number; // 1 to 5
  selfControl: number; // 1 to 5
  productivity: number; // 1 to 5
  notes?: string;
  createdAt: string;
}

export interface ProgressMilestone {
  id: string;
  date: string;
  titleKu: string;
  descriptionKu: string;
  category: 'level' | 'habit' | 'assessment' | 'goal' | 'reflection';
}

export interface HealthInsight {
  id: string;
  titleKu: string;
  categoryKu: string;
  establishedFactKu: string;
  individualVarianceKu: string;
  professionalNoticeKu: string;
}

