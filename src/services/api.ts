import { 
  UserProfile, 
  DailyCheckIn, 
  Challenge, 
  AcademyArticle, 
  CommunityPost, 
  AdminStats, 
  AuditLogEntry, 
  EmergencyTechnique, 
  HabitItem,
  BodyWellbeingAssessment,
  MindWellbeingAssessment,
  MembershipPlan,
  PaymentRecord,
  Subscription,
  PaymentProvider,
  OnboardingResponse,
  MembershipApplicant
} from '../types/index.ts';
import { isSupabaseConfigured, supabase } from '../lib/supabase.ts';

const TOKEN_KEY = 'kurd_reset_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function removeStoredToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  let token = getStoredToken();
  if (!token && isSupabaseConfigured()) {
    try {
      const { data } = await supabase.auth.getSession();
      token = data?.session?.access_token || null;
    } catch {
      token = null;
    }
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {})
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(endpoint, {
    ...options,
    headers
  });

  let data: any = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    throw new Error(data.error || `هەڵەیەک ڕوویدا لە پەیوەندی کردن بە ڕاژە (${res.status})`);
  }

  return data as T;
}

export const api = {
  // Auth
  authWithTelegram: (initData: string) => 
    request<{ token: string; user: UserProfile; error?: string }>('/api/auth/telegram', {
      method: 'POST',
      body: JSON.stringify({ initData })
    }),

  authDemo: (demoType: 'admin' | 'user' | 'new') => 
    request<{ token: string; user: UserProfile; isDemo: boolean }>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ demoType })
    }),

  register: (data: { fullName: string; phoneNumber: string; email: string; password: string }) =>
    request<{ token: string; user: UserProfile; messageKu: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  login: (data: { email: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  adminLogin: (data: { email: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/admin/login', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // User
  getMe: () => request<{ user: UserProfile }>('/api/user/me'),

  updateProfile: (profile: Partial<UserProfile>) => 
    request<{ user: UserProfile }>('/api/user/profile', {
      method: 'PUT',
      body: JSON.stringify(profile)
    }),

  verifyAge: () => 
    request<{ user: UserProfile; message: string }>('/api/user/age-verify', {
      method: 'POST'
    }),

  getCheckins: () => request<{ checkins: DailyCheckIn[] }>('/api/user/checkins'),

  submitCheckin: (data: Partial<DailyCheckIn>) => 
    request<{ checkin: DailyCheckIn; user: UserProfile }>('/api/user/checkin', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // Wellbeing Assessments
  getAssessments: () => 
    request<{ bodyAssessments: BodyWellbeingAssessment[]; mindAssessments: MindWellbeingAssessment[] }>('/api/user/assessments'),

  submitBodyAssessment: (data: Partial<BodyWellbeingAssessment>) => 
    request<{ assessment: BodyWellbeingAssessment }>('/api/user/assessments/body', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  submitMindAssessment: (data: Partial<MindWellbeingAssessment>) => 
    request<{ assessment: MindWellbeingAssessment }>('/api/user/assessments/mind', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  deleteAssessment: (type: 'body' | 'mind', id: string) => 
    request<{ success: boolean; message: string }>(`/api/user/assessments/${type}/${id}`, {
      method: 'DELETE'
    }),

  exportData: () => request<any>('/api/user/export-data', { method: 'POST' }),

  deleteAccount: () => request<{ success: boolean; message: string }>('/api/user/delete-account', {
    method: 'POST'
  }),

  // Challenges
  getChallenges: () => request<{ challenges: Challenge[] }>('/api/challenges'),

  enrollChallenge: (id: string) => 
    request<{ user: UserProfile; challenge: Challenge }>(`/api/challenges/${id}/enroll`, {
      method: 'POST'
    }),

  completeChallengeDay: (challengeId: string, dayNumber: number) => 
    request<{ user: UserProfile; completedDays: number[] }>(`/api/challenges/${challengeId}/complete-day`, {
      method: 'POST',
      body: JSON.stringify({ dayNumber })
    }),

  // Academy
  getAcademy: () => request<{ articles: AcademyArticle[] }>('/api/academy'),

  toggleBookmark: (articleId: string) => 
    request<{ bookmarks: string[] }>(`/api/academy/${articleId}/bookmark`, {
      method: 'POST'
    }),

  // Community
  getCommunity: () => request<{ posts: CommunityPost[] }>('/api/community'),

  createPost: (contentKu: string, category: string, isAdultSection?: boolean) => 
    request<{ post: CommunityPost }>('/api/community', {
      method: 'POST',
      body: JSON.stringify({ contentKu, category, isAdultSection })
    }),

  likePost: (postId: string) => 
    request<{ post: CommunityPost }>(`/api/community/${postId}/like`, {
      method: 'POST'
    }),

  replyPost: (postId: string, contentKu: string) => 
    request<{ reply: any; post: CommunityPost }>(`/api/community/${postId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ contentKu })
    }),

  reportPost: (postId: string, reasonKu?: string) => 
    request<{ success: boolean; message: string }>(`/api/community/${postId}/report`, {
      method: 'POST',
      body: JSON.stringify({ reasonKu })
    }),

  // Iraqi Local Payment Gateways (FIB & FastPay)
  getPaymentPlans: () => 
    request<{ plans: MembershipPlan[] }>('/api/payments/plans'),

  getPaymentProviderStatus: () => 
    request<{ fib: { configured: boolean; mode: string }; fastpay: { configured: boolean; mode: string } }>('/api/payments/status/all'),

  initiatePayment: (planId: string, provider: PaymentProvider) => 
    request<{
      success: boolean;
      isAwaitingMerchantCredentials?: boolean;
      provider: PaymentProvider;
      orderId: string;
      externalTransactionId?: string;
      paymentUrl?: string;
      qrCode?: string;
      readableCode?: string;
      messageKu: string;
      record: PaymentRecord;
    }>('/api/payments/initiate', {
      method: 'POST',
      body: JSON.stringify({ planId, provider })
    }),

  verifyPayment: (orderId: string) => 
    request<{ success: boolean; record: PaymentRecord; user?: UserProfile; messageKu: string }>(`/api/payments/verify/${orderId}`, {
      method: 'POST'
    }),

  getPaymentHistory: () => 
    request<{ records: PaymentRecord[] }>('/api/payments/history'),

  // Admin Payment Management
  getAdminPayments: () => 
    request<{ records: PaymentRecord[]; subscriptions: Subscription[]; plans: MembershipPlan[]; totalRevenueIqd: number }>('/api/admin/payments'),

  adminUpdatePlanPrice: (planId: string, priceIqd: number) => 
    request<{ success: boolean; plan: MembershipPlan }>(`/api/admin/plans/${planId}`, {
      method: 'PUT',
      body: JSON.stringify({ priceIqd })
    }),

  adminUpdateSubscription: (
    userId: string,
    action: 'active' | 'suspended' | 'cancelled',
    duration?: { startDate?: string; durationDays?: number; validUntil?: string }
  ) => 
    request<{ success: boolean; subscription: Subscription }>(`/api/admin/subscriptions/${userId}`, {
      method: 'PUT',
      body: JSON.stringify({ action, ...(duration || {}) })
    }),

  adminUpdateMembershipDuration: (
    userId: string,
    payload: { startDate?: string; durationDays?: number; validUntil?: string; reason?: string }
  ) =>
    request<{ success: boolean; user: UserProfile; subscription?: Subscription; messageKu?: string }>(
      `/api/admin/subscriptions/${userId}/duration`,
      {
        method: 'PUT',
        body: JSON.stringify(payload)
      }
    ),

  // Admin
  getAdminStats: () => request<{ stats: AdminStats; usersCount: number; activeCheckinsToday: number }>('/api/admin/stats'),

  getAdminUsers: () => request<{ users: any[] }>('/api/admin/users'),

  updateAdminUserRole: (userId: string, role?: string, isAdultVerified?: boolean) => 
    request<{ user: UserProfile }>(`/api/admin/users/${userId}/update-role`, {
      method: 'POST',
      body: JSON.stringify({ role, isAdultVerified })
    }),

  adminResetUserPassword: (userId: string, confirmVerification: boolean) => 
    request<{ success: boolean; temporaryPassword: string; messageKu: string }>(`/api/admin/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ confirmVerification })
    }),

  changeMandatoryPassword: (newPassword: string) => 
    request<{ success: boolean; user: UserProfile; messageKu: string }>('/api/user/change-mandatory-password', {
      method: 'POST',
      body: JSON.stringify({ newPassword })
    }),

  // Onboarding Questionnaire
  submitOnboarding: (data: { 
    primaryReason: string; 
    difficultMoments: string; 
    lifeInterference: string; 
    desiredImprovement: string; 
    thirtyDayGoals: string[]; 
    supportPreference: string; 
  }) =>
    request<{ success: boolean; user: UserProfile; response: OnboardingResponse; messageKu: string }>('/api/user/onboarding', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getOnboarding: () => 
    request<{ response: OnboardingResponse | null }>('/api/user/onboarding'),

  // Membership Applicants Management (داواکارییەکانی ئەندامبوون)
  getAdminApplicants: () => 
    request<{ applicants: MembershipApplicant[] }>('/api/admin/applicants'),

  updateApplicantStatus: (
    applicantId: string,
    status: 'approved' | 'restored' | 'rejected' | 'suspended',
    options?: {
      reason?: string;
      startDate?: string;
      durationDays?: number;
      validUntil?: string;
      markPaidManual?: boolean;
      paymentNote?: string;
    }
  ) =>
    request<{ success: boolean; user: UserProfile; subscription?: Subscription; messageKu: string }>(`/api/admin/applicants/${applicantId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, ...(options || {}) })
    }),

  refundApplicant: (applicantId: string, refundReference?: string, reason?: string) =>
    request<{ success: boolean; user: UserProfile; messageKu: string }>(`/api/admin/applicants/${applicantId}/refund`, {
      method: 'POST',
      body: JSON.stringify({ action: 'mark_refunded', refundReference, reason })
    }),

  getAdminReports: () => request<{ reports: any[]; posts: CommunityPost[] }>('/api/admin/reports'),

  moderateReport: (reportId: string, action: 'dismiss' | 'hide_post' | 'delete_post') => 
    request<{ success: boolean }>(`/api/admin/reports/${reportId}/action`, {
      method: 'POST',
      body: JSON.stringify({ action })
    }),

  getAdminAuditLogs: () => request<{ logs: AuditLogEntry[] }>('/api/admin/audit-logs'),

  // Emergency & Habits
  getEmergencyData: () => request<{ techniques: EmergencyTechnique[]; habits: HabitItem[] }>('/api/emergency/techniques')
};
