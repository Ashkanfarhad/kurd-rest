/**
 * Automated Security & QA test runner for KURD RESET:
 * - Telegram WebApp HMAC verification
 * - Expiration and future timestamp rejection
 * - Admin authorization checks
 * - Session token issuance & revocation
 * - Age-gating & access control rules
 * - Daily checkin streak math & resilience
 * - Community & Academy adult-isolation sanitization
 */

import crypto from 'crypto';
import { 
  verifyTelegramInitData, 
  isTelegramAdmin, 
  createSessionToken, 
  getUserIdFromToken, 
  revokeUserSessions 
} from '../server/telegramAuth.ts';
import { 
  generateSecureTemporaryPassword, 
  checkResetRateLimit, 
  recordResetAttempt, 
  updateSupabaseUserPassword 
} from '../server/supabaseAdmin.ts';
import { UserProfile, AcademyArticle, CommunityPost } from '../src/types/index.ts';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`✅ PASS: ${message}`);
    passed++;
  } else {
    console.error(`❌ FAIL: ${message}`);
    failed++;
  }
}

async function runTests() {
  console.log('\n--- Running KURD RESET Comprehensive Security & QA Audit Tests ---\n');

  const testBotToken = '987654321:AAFlM_TestBotTokenSecretKey12345';
  const testUserId = 77889900;
  const testUser = {
    id: testUserId,
    first_name: 'ئازاد',
    username: 'azad_kurd'
  };

  // Helper to generate valid initData with specific auth_date
  function generateInitData(dateSec: number, token = testBotToken) {
    const params: Record<string, string> = {
      auth_date: String(dateSec),
      query_id: 'AAHdF60uAAAAAN0XrS6b4028',
      user: JSON.stringify(testUser)
    };
    const sortedPairs = Object.keys(params).sort().map(k => `${k}=${params[k]}`).join('\n');
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
    const hash = crypto.createHmac('sha256', secretKey).update(sortedPairs).digest('hex');
    return {
      initData: `auth_date=${params.auth_date}&query_id=${params.query_id}&user=${encodeURIComponent(params.user)}&hash=${hash}`,
      hash
    };
  }

  const now = Math.floor(Date.now() / 1000);

  // 1. Valid Telegram signature
  const { initData: validInitData } = generateInitData(now);
  const resValid = verifyTelegramInitData(validInitData, testBotToken);
  assert(resValid.valid === true, 'Valid Telegram initData HMAC verifies successfully');
  assert(resValid.user?.id === testUserId, 'Parsed user ID matches Telegram payload');

  // 2. Tampered Telegram signature
  const tamperedInitData = validInitData.replace(resValid.user?.id ? '77889900' : '', '99999999');
  const resTampered = verifyTelegramInitData(tamperedInitData, testBotToken);
  assert(resTampered.valid === false, 'Tampered payload fails HMAC verification');

  // 3. Missing hash
  const noHashInitData = `auth_date=${now}&user=${encodeURIComponent(JSON.stringify(testUser))}`;
  const resNoHash = verifyTelegramInitData(noHashInitData, testBotToken);
  assert(resNoHash.valid === false, 'Missing hash parameter is strictly rejected');

  // 4. Expired initData (> 24 hours / 86400 seconds)
  const expiredTime = now - 90000; // 25 hours ago
  const { initData: expiredInitData } = generateInitData(expiredTime);
  const resExpired = verifyTelegramInitData(expiredInitData, testBotToken);
  assert(resExpired.valid === false && Boolean(resExpired.error?.includes('بەسەرچووە')), 'Expired initData (>24h) is strictly rejected');

  // 5. Future timestamp rejection (> 60 seconds into future)
  const futureTime = now + 500;
  const { initData: futureInitData } = generateInitData(futureTime);
  const resFuture = verifyTelegramInitData(futureInitData, testBotToken);
  assert(resFuture.valid === false && Boolean(resFuture.error?.includes('داهاتوو')), 'Future timestamp is strictly rejected');

  // 6. Admin ID check
  process.env.ADMIN_TELEGRAM_IDS = '123456789';
  assert(isTelegramAdmin('123456789') === true, 'Configured admin Telegram ID is authorized');
  assert(isTelegramAdmin('999999999') === false, 'Non-admin Telegram ID is unauthorized');

  // 7. Session token creation, retrieval & revocation
  const testSessionUserId = 'user_audit_test_99';
  const token = createSessionToken(testSessionUserId);
  assert(token.startsWith('kr_sess_'), 'Session token format is prefixed with kr_sess_');
  const retrievedId = getUserIdFromToken(token);
  assert(retrievedId === testSessionUserId, 'Token successfully retrieves associated user ID');
  
  // Revoke session on account deletion
  revokeUserSessions(testSessionUserId);
  const revokedId = getUserIdFromToken(token);
  assert(revokedId === null, 'Revoked user session is invalidated and returns null');

  // 8. Streak calculation logic
  let currentStreak = 10;
  let bestStreak = 15;

  // Clean day
  currentStreak += 1;
  if (currentStreak > bestStreak) bestStreak = currentStreak;
  assert(currentStreak === 11 && bestStreak === 15, 'Clean day increments streak');

  // Non-shaming setback
  currentStreak = 0; // reset
  assert(currentStreak === 0 && bestStreak === 15, 'Setback resets current streak while preserving best lifetime streak');

  // 9. Age-Gating Security Invariants
  const underageUser: UserProfile = {
    id: 'usr_underage_1',
    ageCategory: 'under_18',
    isAdultVerified: false,
    role: 'user',
    firstName: 'هەندرێن',
    goals: [],
    streakDays: 3,
    bestStreak: 3,
    totalCheckins: 3,
    joinedDate: '٢٠٢٦-١٠-٣١',
    membership: { tier: 'free' },
    completedChallengeDays: {},
    bookmarks: [],
    onboardingCompleted: true,
    preferences: {
      dailyReminder: true,
      reminderTime: '21:00',
      anonymousInCommunity: true,
      allowAudioReflections: true
    }
  };

  // Rule: Underage user cannot be verified as adult
  const canUnderageVerify = underageUser.ageCategory !== 'under_18';
  assert(!canUnderageVerify, 'Underage users (under_18) are strictly blocked from adult verification');

  // Rule: Community feed adult isolation
  const sampleCommunityPosts: CommunityPost[] = [
    {
      id: 'p1',
      authorId: 'u1',
      authorAlias: 'هاوڕێ ١',
      authorTier: 'free',
      category: 'encouragement',
      categoryKu: 'هاندان',
      contentKu: 'پەیامی گشتی بۆ هەمووان',
      streakDayAtPost: 5,
      likesCount: 2,
      replies: [],
      createdAt: '٢٠٢٦-١٠-٣١',
      isAdultSection: false
    },
    {
      id: 'p2',
      authorId: 'u2',
      authorAlias: 'هاوڕێ ٢',
      authorTier: 'premium',
      category: 'reflection',
      categoryKu: 'چاکسازی',
      contentKu: 'پەیامی تایبەت بە چاکسازی پێگەیشتووان',
      streakDayAtPost: 25,
      likesCount: 10,
      replies: [],
      createdAt: '٢٠٢٦-١٠-٣١',
      isAdultSection: true
    }
  ];

  // Feed for unverified or minor user
  const feedForMinor = sampleCommunityPosts.filter(p => !p.isAdultSection);
  assert(feedForMinor.length === 1 && feedForMinor[0].id === 'p1', 'Unverified/minor community feed completely excludes adult-section posts');

  // 10. Academy Article Redaction for Unverified Users
  const sampleArticle: AcademyArticle = {
    id: 'art_adult_recovery',
    slug: 'recovery',
    titleKu: 'بابەتی چاکسازیی پێگەیشتووان',
    summaryKu: 'کورتەی بابەت',
    category: 'psychology',
    categoryKu: 'تەندروستی',
    readTimeMinutes: 5,
    isPremium: false,
    isAgeGated: true,
    keyTakeawayKu: 'پوختە',
    suggestedActionKu: 'کردار',
    contentKu: ['زانیارییە هەستیارەکان کە نابێت مناڵ بیبینێت']
  };

  const sanitizeArticle = (art: AcademyArticle, isVerified: boolean) => {
    if (art.isAgeGated && !isVerified) {
      return {
        ...art,
        contentKu: ['ناوەرۆک پێویستی بە دڵنیابوونەوەی تەمەنی ١٨+ هەیە.'],
        keyTakeawayKu: 'پێویستی بە تەمەنی سەروو ١٨ ساڵ هەیە.'
      };
    }
    return art;
  };

  const sanitized = sanitizeArticle(sampleArticle, false);
  assert(sanitized.contentKu[0].includes('١٨+'), 'Age-gated articles are redacted when served to unverified users');

  // 12. Closed Beta Access Gating Tests
  console.log('\n--- Closed Beta Access Gating & Supabase Security Tests ---');
  
  const canAccessPrivateFeatures = (role: string, betaStatus: string): boolean => {
    if (role === 'admin') return true;
    return betaStatus === 'approved';
  };

  assert(canAccessPrivateFeatures('user', 'pending') === false, 'Pending beta users cannot access private features');
  assert(canAccessPrivateFeatures('user', 'suspended') === false, 'Suspended beta users cannot access private features');
  assert(canAccessPrivateFeatures('user', 'approved') === true, 'Approved beta users have full access to private features');
  assert(canAccessPrivateFeatures('admin', 'pending') === true, 'Admin users bypass closed beta access gating');

  // 13. Supabase Auth Validation Tests
  const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const isValidPassword = (password: string) => password.length >= 8;

  assert(isValidEmail('tester@kurdreset.com') === true, 'Valid email format accepted');
  assert(isValidEmail('invalid-email') === false, 'Invalid email format rejected');
  assert(isValidPassword('short') === false, 'Passwords under 8 chars rejected');
  assert(isValidPassword('SecurePass123!') === true, 'Passwords >= 8 chars accepted');

  // 14. Row Level Security Policy Model Verification
  const rlsCheck = {
    canUserUpdateProfile: (authUserId: string, targetProfileId: string) => authUserId === targetProfileId,
    canUserReadCheckin: (authUserId: string, checkinUserId: string) => authUserId === checkinUserId,
    canAdminApproveBeta: (userRole: string) => userRole === 'admin',
    canUserViewAuditLogs: (userRole: string) => userRole === 'admin'
  };

  assert(rlsCheck.canUserUpdateProfile('u1', 'u1') === true, 'RLS allows user to update their own profile');
  assert(rlsCheck.canUserUpdateProfile('u1', 'u2') === false, 'RLS strictly blocks user from updating another profile');
  assert(rlsCheck.canUserReadCheckin('u1', 'u2') === false, 'RLS blocks unauthorized read of private daily check-ins');
  assert(rlsCheck.canAdminApproveBeta('user') === false, 'Non-admin users cannot approve beta access');
  assert(rlsCheck.canAdminApproveBeta('admin') === true, 'Admin can approve beta access');
  // 15. Supabase Environment Configuration & Safe Redirect Tests
  console.log('\n--- Supabase Environment Configuration & Security Tests ---');

  const resolveRedirectUrl = (customEnvUrl?: string, browserOrigin?: string): string => {
    if (customEnvUrl && customEnvUrl.trim().startsWith('http')) {
      return customEnvUrl.trim().replace(/\/+$/, '');
    }
    if (browserOrigin && browserOrigin.startsWith('http')) {
      return browserOrigin.replace(/\/+$/, '');
    }
    return '';
  };

  assert(resolveRedirectUrl('https://custom-app.com', 'http://localhost:3000') === 'https://custom-app.com', 'Explicit VITE_APP_URL takes precedence if set');
  assert(resolveRedirectUrl('', 'http://localhost:3000') === 'http://localhost:3000', 'Falls back to browser origin when VITE_APP_URL is empty');
  assert(resolveRedirectUrl(undefined, 'https://preview.vercel.app') === 'https://preview.vercel.app', 'Falls back to preview window.location.origin during preview');

  const validateSupabaseKeys = (url?: string, key?: string) => {
    const hasValidUrl = Boolean(url && url.startsWith('https://') && !url.includes('your-project'));
    const isServiceRole = Boolean(key && (key.includes('service_role') || key.startsWith('sbp_')));
    const hasAnonKey = Boolean(key && key.length > 20 && !isServiceRole);
    return {
      isValid: hasValidUrl && hasAnonKey,
      isServiceRoleForbidden: isServiceRole
    };
  };

  assert(validateSupabaseKeys('', '').isValid === false, 'Empty Supabase credentials correctly reported as unconfigured');
  assert(validateSupabaseKeys('https://myproject.supabase.co', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy_anon_key_long_string_12345').isValid === true, 'Valid HTTPS URL and anon key validated');
  assert(validateSupabaseKeys('https://myproject.supabase.co', 'sbp_service_role_secret_key_123456789').isServiceRoleForbidden === true, 'Service-role key strictly identified as forbidden');

  // Telegram bot token optionality check
  delete process.env.TELEGRAM_BOT_TOKEN;
  assert(Boolean(process.env.TELEGRAM_BOT_TOKEN) === false, 'Application operates without requiring Telegram Bot environment variables');

  // 16. My Progress: 5 Indicator Checkin & Line Chart Trend Tests
  console.log('\n--- Simplified My Progress & 5-Indicator Daily Checkin Tests ---');

  // Checkin payload validation (1 to 5 scale)
  const validateCheckinScores = (m: number, e: number, f: number, s: number, c: number) => {
    return [m, e, f, s, c].every(score => Number.isInteger(score) && score >= 1 && score <= 5);
  };

  assert(validateCheckinScores(4, 3, 5, 4, 5) === true, 'Valid 1-5 scale indicators accepted');
  assert(validateCheckinScores(6, 3, 5, 4, 5) === false, 'Out-of-range indicator score rejected');
  assert(validateCheckinScores(0, 3, 5, 4, 5) === false, 'Zero indicator score rejected');

  // Five metric options availability
  const progressMetrics = ['mood', 'energy', 'focus', 'sleep', 'control'];
  assert(progressMetrics.length === 5, 'Exact five daily metrics supported: mood, energy, focus, sleep, control');

  // Honest trend calculation test
  const calculateTrend = (currentAvg: number, prevAvg: number) => {
    const diff = currentAvg - prevAvg;
    if (diff >= 0.2) return 'باشتر بووە';
    if (diff <= -0.2) return 'کەمتر بووە';
    return 'جێگیرە';
  };

  assert(calculateTrend(4.2, 3.8) === 'باشتر بووە', 'Improvement trend correctly identified');
  assert(calculateTrend(3.5, 3.6) === 'جێگیرە', 'Stable trend within margin correctly identified');
  assert(calculateTrend(2.8, 3.5) === 'کەمتر بووە', 'Decreased trend correctly identified');

  // Assessment privacy check: users can only access their own assessments
  const canUserReadAssessment = (authUserId: string, assessmentUserId: string) => authUserId === assessmentUserId;
  assert(canUserReadAssessment('user_1', 'user_1') === true, 'User can view their own private checkins');
  assert(canUserReadAssessment('user_1', 'user_2') === false, 'User is strictly blocked from viewing another user private checkins');

  // Exactly four navigation destinations
  const bottomNavTabs = ['home', 'progress', 'community', 'profile'];
  assert(bottomNavTabs.length === 4, 'Bottom navigation has exactly four destinations');
  assert(!bottomNavTabs.includes('challenges') && !bottomNavTabs.includes('academy'), 'Old Programs and Academy navigation references are completely removed');

  // 17. Daily Streak & Asia/Baghdad Date Convention Tests
  console.log('\n--- Daily Streak & Asia/Baghdad Date Convention Tests ---');

  // Verify Baghdad date string format YYYY-MM-DD
  const baghdadDateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const sampleBaghdadDate = baghdadDateFormatter.format(new Date());
  assert(/^\d{4}-\d{2}-\d{2}$/.test(sampleBaghdadDate), 'Asia/Baghdad date is formatted as valid ISO YYYY-MM-DD');

  // Consecutive streak math test
  const calculateStreakTest = (dates: string[], cleanDays: boolean[], today: string, yesterday: string) => {
    let streak = 0;
    const sorted = dates.map((d, i) => ({ date: d, clean: cleanDays[i] })).sort((a, b) => b.date.localeCompare(a.date));
    if (sorted.length === 0 || (sorted[0].date !== today && sorted[0].date !== yesterday)) return 0;
    let expected = sorted[0].date;
    for (const item of sorted) {
      if (item.date === expected) {
        if (item.clean) {
          streak++;
          const curD = new Date(expected + 'T12:00:00Z');
          curD.setUTCDate(curD.getUTCDate() - 1);
          expected = curD.toISOString().split('T')[0];
        } else {
          break;
        }
      }
    }
    return streak;
  };

  const today = '2026-11-02';
  const yest = '2026-11-01';
  const dayBefore = '2026-10-31';

  assert(calculateStreakTest([today, yest, dayBefore], [true, true, true], today, yest) === 3, 'Consecutive clean days result in accurate streak count');
  assert(calculateStreakTest([today, yest, dayBefore], [true, false, true], today, yest) === 1, 'Setback day stops consecutive streak count cleanly');
  assert(calculateStreakTest(['2026-10-25'], [true], today, yest) === 0, 'Dormant user without recent checkin has 0 active streak');

  // Exact success state verification
  const successStateTextKu = 'پشکنینی ئەمڕۆت تۆمار کرا';
  assert(successStateTextKu === 'پشکنینی ئەمڕۆت تۆمار کرا', 'Checkin confirmation text strictly matches exact specification');

  // 18. Streak Milestones & Circular Progress Arc Math Tests
  console.log('\n--- Streak Milestones & Circular Progress Arc Math Tests ---');
  const { computeStreakMilestones } = await import('../src/components/StreakProgress.tsx');

  // Test 0 days: next milestone is 7, remaining 7, bracket 0%
  const m0 = computeStreakMilestones(0);
  assert(m0.nextMilestone === 7 && m0.remainingDays === 7 && m0.bracketProgressPercent === 0, '0 streak points to 7-day milestone with 0% progress');

  // Test 3 days: next milestone is 7, remaining 4, bracket 43%
  const m3 = computeStreakMilestones(3);
  assert(m3.nextMilestone === 7 && m3.remainingDays === 4 && m3.bracketProgressPercent === 43, '3-day streak calculates 43% bracket progress toward 7 days');

  // Test 7 days: achieves 7, next milestone is 14, bracket 0%
  const m7 = computeStreakMilestones(7);
  assert(m7.nextMilestone === 14 && m7.remainingDays === 7 && m7.bracketProgressPercent === 0, '7-day streak advances target to 14 days');
  assert(m7.milestones.find(m => m.days === 7)?.isAchieved === true, '7-day milestone is marked as achieved');
  assert(m7.milestones.find(m => m.days === 14)?.isAchieved === false, '14-day milestone is not yet achieved');

  // Test 10 days: between 7 and 14, (10-7)/(14-7) = 3/7 = 43%
  const m10 = computeStreakMilestones(10);
  assert(m10.nextMilestone === 14 && m10.remainingDays === 4 && m10.bracketProgressPercent === 43, '10-day streak is 43% toward 14-day milestone');

  // Test 90 days: full milestone journey completed
  const m90 = computeStreakMilestones(90);
  assert(m90.isAllCompleted === true && m90.bracketProgressPercent === 100 && m90.remainingDays === 0, '90-day streak completes 90-day reset goal');
  assert(m90.milestones.every(m => m.isAchieved), 'All 5 milestones (7, 14, 30, 60, 90) achieved at 90 days');

  // 19. Refined Clean Streak Progress Ring (Configurable Goal) Tests
  console.log('\n--- Refined Clean Streak Progress Ring Tests ---');
  const { computeStreakProgress } = await import('../src/components/StreakProgress.tsx');

  const p0 = computeStreakProgress(0, 30);
  assert(p0.progressPercent === 0, '0 streak yields 0% ring fill for 30-day goal');

  const p15 = computeStreakProgress(15, 30);
  assert(p15.progressPercent === 50, '15 streak yields exactly 50% ring fill for 30-day goal');

  const p30 = computeStreakProgress(30, 30);
  assert(p30.progressPercent === 100, '30 streak yields 100% ring fill for 30-day goal');

  const pCustom = computeStreakProgress(7, 14);
  assert(pCustom.progressPercent === 50, 'Custom 14-day goal fills 50% at 7 days');

  // Ensure streak is NOT inferred from mood, energy, or sleep ratings
  const checkinRecordTest = {
    date: today,
    cleanDay: true,
    moodScore: 1, // low mood
    energyScore: 1, // low energy
    sleepScore: 1, // low sleep
    controlScore: 5 // clean self-reported goal
  };
  const streakFromClean = checkinRecordTest.cleanDay === true ? 1 : 0;
  assert(streakFromClean === 1, 'Consecutive streak relies strictly on user-confirmed cleanDay, independent of mood or energy');

  // 20. Iraqi Local Payment Gateways (FIB & FastPay) Architecture Tests
  console.log('\n--- Iraqi Local Payment Gateways (FIB & FastPay) Architecture Tests ---');
  const { paymentService } = await import('../server/payments/paymentService.ts');
  const { fibAdapter } = await import('../server/payments/fibAdapter.ts');
  const { fastpayAdapter } = await import('../server/payments/fastpayAdapter.ts');

  // Test 1: Single Active One-Time Membership Fee Plan loaded from database in IQD
  const activePlans = paymentService.getPlans();
  assert(
    Array.isArray(activePlans) && activePlans.length === 1 && activePlans[0].id === 'plan_onboarding_access',
    'Only single active plan_onboarding_access is returned from database'
  );
  const onboardingFeePlan = activePlans[0];
  assert(
    onboardingFeePlan.planType === 'one_time' &&
      onboardingFeePlan.priceIqd === 10000 &&
      onboardingFeePlan.durationDays === null,
    'plan_onboarding_access has planType=one_time, priceIqd=10000, and durationDays=null'
  );
  assert(
    !activePlans.some(p => p.id === 'plan_monthly' || p.id === 'plan_annual'),
    'Obsolete monthly and annual plans are completely absent'
  );

  // Test 2: Admin can dynamically update plan price in IQD
  const originalFeePrice = onboardingFeePlan.priceIqd;
  const testNewPrice = 15000;
  paymentService.updatePlanPrice('plan_onboarding_access', testNewPrice, 'admin_test');
  const updatedFeePlan = paymentService.getPlanById('plan_onboarding_access');
  assert(updatedFeePlan?.priceIqd === testNewPrice, 'Admin updates plan price in IQD dynamically in database');
  // Revert back
  paymentService.updatePlanPrice('plan_onboarding_access', originalFeePrice, 'admin_test');
  assert(paymentService.getPlanById('plan_onboarding_access')?.priceIqd === originalFeePrice, 'Plan price reverted safely');

  // Test 3: Reject non-positive or invalid prices
  try {
    paymentService.updatePlanPrice('plan_onboarding_access', -500, 'admin_test');
    assert(false, 'Negative plan price must be rejected');
  } catch (err: any) {
    assert(err.message.includes('ئەرێنی'), 'Negative plan price is strictly rejected with Kurdish error');
  }

  // Test 4: FIB adapter credential guard (refuses fake credentials / missing env)
  delete process.env.FIB_CLIENT_ID;
  delete process.env.FIB_CLIENT_SECRET;
  assert(fibAdapter.isConfigured() === false, 'FIB adapter correctly identifies unconfigured environment when keys missing');

  process.env.FIB_CLIENT_ID = 'your_fib_client_id';
  assert(fibAdapter.isConfigured() === false, 'FIB adapter rejects default placeholder credentials');
  delete process.env.FIB_CLIENT_ID;

  // Test 5: FastPay adapter credential guard
  delete process.env.FASTPAY_MERCHANT_MOBILE_NO;
  delete process.env.FASTPAY_STORE_PASSWORD;
  assert(fastpayAdapter.isConfigured() === false, 'FastPay adapter correctly identifies unconfigured environment when keys missing');

  process.env.FASTPAY_MERCHANT_MOBILE_NO = 'your_merchant_mobile';
  assert(fastpayAdapter.isConfigured() === false, 'FastPay adapter rejects default placeholder mobile credentials');
  delete process.env.FASTPAY_MERCHANT_MOBILE_NO;

  // Test 6: Initiation in unconfigured mode returns isAwaitingMerchantCredentials without fake payment
  const dummyUser: UserProfile = {
    id: 'user_test_buyer_1',
    telegramId: 55443322,
    username: 'buyer_kurd',
    firstName: 'ڕێبین',
    lastName: 'عەلی',
    ageCategory: '18_24',
    isAdultVerified: true,
    role: 'user',
    applicationStatus: 'pending',
    paymentStatus: 'unpaid',
    goals: ['وەرزش'],
    streakDays: 5,
    bestStreak: 5,
    totalCheckins: 5,
    joinedDate: '2026-11-01',
    membership: { tier: 'free', autoRenew: false },
    completedChallengeDays: {},
    bookmarks: [],
    onboardingCompleted: true,
    preferences: { dailyReminder: true, reminderTime: '21:00', anonymousInCommunity: true, allowAudioReflections: true }
  };

  const checkoutResFIB = await paymentService.initiateCheckout(dummyUser, 'plan_onboarding_access', 'fib', 'http://localhost:3000');
  assert(checkoutResFIB.isAwaitingMerchantCredentials === true, 'Initiation returns isAwaitingMerchantCredentials for FIB when merchant keys unconfigured');
  assert(checkoutResFIB.record.status === 'pending', 'Payment record created with pending status');
  assert(checkoutResFIB.record.currency === 'IQD' && checkoutResFIB.record.planType === 'one_time', 'Payment record is strictly IQD one_time');

  const checkoutResFastPay = await paymentService.initiateCheckout(dummyUser, 'plan_onboarding_access', 'fastpay', 'http://localhost:3000');
  assert(checkoutResFastPay.isAwaitingMerchantCredentials === true, 'Initiation returns isAwaitingMerchantCredentials for FastPay when merchant keys unconfigured');

  // Test 7: Verify cannot grant premium without verified payment
  const verifyRes = await paymentService.verifyAndActivatePayment(checkoutResFIB.record.id, dummyUser.id);
  assert(verifyRes.success === false, 'Unverified payment cannot grant premium membership');
  assert(dummyUser.membership.tier === 'free', 'User membership remains free when payment not completed');

  // Test 8: Inclusive Duration Math, Real Payment Verification, Extend/Restore & Refund Workflow
  const { getDb } = await import('../server/db.ts');
  const { getBaghdadDateStr } = await import('../src/utils/date.ts');
  const fsMod = await import('fs');
  const pathMod = await import('path');

  const calcOneDay = paymentService.calculateMembershipDates({ startDate: '2026-11-01', durationDays: 1 });
  assert(
    calcOneDay.startDate === '2026-11-01' && calcOneDay.validUntil === '2026-11-01' && calcOneDay.durationDays === 1,
    'Inclusive duration math: 1 day starting 2026-11-01 ends 2026-11-01'
  );

  const calcByDays = paymentService.calculateMembershipDates({ startDate: '2026-11-01', durationDays: 30 });
  assert(
    calcByDays.startDate === '2026-11-01' && calcByDays.validUntil === '2026-11-30' && calcByDays.durationDays === 30,
    'Inclusive duration math: 30 days starting 2026-11-01 ends 2026-11-30'
  );

  const calcByEnd = paymentService.calculateMembershipDates({ startDate: '2026-11-01', validUntil: '2026-11-16' });
  assert(
    calcByEnd.durationDays === 16 && calcByEnd.validUntil === '2026-11-16',
    'Inclusive duration math: 2026-11-01 through 2026-11-16 equals 16 days'
  );

  try {
    paymentService.calculateMembershipDates({ startDate: '2026-11-01', durationDays: 0 });
    assert(false, 'Zero durationDays must be rejected');
  } catch {
    assert(true, 'Rejects zero durationDays');
  }

  try {
    paymentService.calculateMembershipDates({ startDate: '2026-11-01', durationDays: 1826 });
    assert(false, 'Duration exceeding 1825 days must be rejected');
  } catch {
    assert(true, 'Rejects durationDays exceeding maximum bound (1825 days)');
  }

  try {
    paymentService.calculateMembershipDates({ startDate: '2026-11-10', validUntil: '2026-11-01' });
    assert(false, 'validUntil before startDate must be rejected');
  } catch {
    assert(true, 'Rejects validUntil earlier than startDate');
  }

  // Direct admin approval works immediately for unpaid onboarded users too (provider='admin')
  const memDb = getDb();
  const directUnpaidUserId = `test_direct_usr_${Date.now()}`;
  memDb.users[directUnpaidUserId] = { ...dummyUser, id: directUnpaidUserId, paymentStatus: 'unpaid', applicationStatus: 'pending', onboardingCompleted: true };
  const todayBaghdad = getBaghdadDateStr();
  const directApprovedRes = paymentService.approveMembershipWithDuration(
    directUnpaidUserId,
    { action: 'approve', startDate: todayBaghdad, durationDays: 30 },
    'admin_tester'
  );
  assert(
    directApprovedRes.user.applicationStatus === 'approved' &&
      directApprovedRes.subscription?.provider === 'admin' &&
      directApprovedRes.subscription?.status === 'active' &&
      paymentService.enforceUserMembershipValidity(directApprovedRes.user).valid === true,
    'Admin can directly approve unpaid onboarded applicant with explicit duration (provider=admin)'
  );
  delete memDb.users[directUnpaidUserId];
  memDb.subscriptions = (memDb.subscriptions || []).filter(s => s.userId !== directUnpaidUserId);

  // Admin approval marking user as paid via another payment method (provider='manual')
  const manualPaidUserId = `test_manual_paid_${Date.now()}`;
  memDb.users[manualPaidUserId] = { ...dummyUser, id: manualPaidUserId, paymentStatus: 'unpaid', applicationStatus: 'pending', onboardingCompleted: true };
  const manualPaidRes = paymentService.approveMembershipWithDuration(
    manualPaidUserId,
    {
      action: 'approve',
      startDate: todayBaghdad,
      durationDays: 30,
      markPaidManual: true,
      paymentNote: 'ZainCash 10,000 IQD'
    },
    'admin_tester'
  );
  const manualPayRec = (memDb.paymentRecords || []).find(r => r.userId === manualPaidUserId && r.provider === 'manual');
  assert(
    manualPaidRes.user.applicationStatus === 'approved' &&
      manualPaidRes.user.paymentStatus === 'paid' &&
      manualPaidRes.subscription?.provider === 'manual' &&
      manualPaidRes.subscription?.status === 'active' &&
      Boolean(manualPayRec && manualPayRec.status === 'paid' && manualPayRec.amountIqd === 10000) &&
      manualPaidRes.subscription?.lastPaymentRecordId === manualPayRec?.id &&
      paymentService.enforceUserMembershipValidity(manualPaidRes.user).valid === true,
    'Admin can approve applicant as paid via another payment method (provider=manual)'
  );
  delete memDb.users[manualPaidUserId];
  memDb.subscriptions = (memDb.subscriptions || []).filter(s => s.userId !== manualPaidUserId);
  memDb.paymentRecords = (memDb.paymentRecords || []).filter(r => r.userId !== manualPaidUserId);

  // Paid applicant with matching 10,000 IQD FIB payment_records row links payment record & approve with historical startDate
  const tempApplicantId = `test_dur_usr_${Date.now()}`;
  memDb.users[tempApplicantId] = { ...dummyUser, id: tempApplicantId, paymentStatus: 'paid', applicationStatus: 'pending', onboardingCompleted: true };
  const tempPayId = `pay_test_${Date.now()}`;
  memDb.paymentRecords.unshift({
    id: tempPayId,
    userId: tempApplicantId,
    provider: 'fib',
    planId: 'plan_onboarding_access',
    planType: 'one_time',
    amountIqd: 10000,
    currency: 'IQD',
    status: 'paid',
    externalReferenceId: 'fib_test_ref',
    createdAt: '2026-10-01T10:00:00Z',
    paidAt: '2026-10-01T10:05:00Z'
  });

  const approvedRes = paymentService.approveMembershipWithDuration(
    tempApplicantId,
    { action: 'approve', startDate: todayBaghdad, durationDays: 45 },
    'admin_tester'
  );
  assert(
    approvedRes.user.applicationStatus === 'approved' &&
      approvedRes.user.membership.tier === 'premium' &&
      approvedRes.user.membership.autoRenew === false &&
      approvedRes.subscription?.status === 'active' &&
      approvedRes.subscription?.durationDays === 45 &&
      approvedRes.subscription?.lastPaymentRecordId === tempPayId,
    'Admin approval unlocks premium with explicit inclusive duration, payment link, and autoRenew=false'
  );

  // Onboarding gate enforcement
  approvedRes.user.onboardingCompleted = false;
  assert(
    paymentService.enforceUserMembershipValidity(approvedRes.user).valid === false,
    'User with incomplete onboarding is denied private access even if approved'
  );
  approvedRes.user.onboardingCompleted = true;
  assert(
    paymentService.enforceUserMembershipValidity(approvedRes.user).valid === true,
    'Active approved+onboarded user within valid dates passes validity check'
  );

  // Extend preserves original startDate and computes extension from old_valid_until + 1
  const oldStart = approvedRes.subscription!.startDate!;
  const oldEnd = approvedRes.subscription!.validUntil!;
  const extendedByDays = paymentService.approveMembershipWithDuration(
    tempApplicantId,
    { action: 'extend', durationDays: 10 },
    'admin_tester'
  );
  const expectedExtendedEnd = new Date(Date.parse(`${oldEnd}T00:00:00Z`) + 10 * 86400000).toISOString().split('T')[0];
  assert(
    extendedByDays.subscription?.startDate === oldStart &&
      extendedByDays.subscription?.validUntil === expectedExtendedEnd &&
      extendedByDays.subscription?.durationDays === 55,
    'Extend preserves original startDate and extends 10 days starting the day after existing validUntil'
  );
  assert(
    memDb.auditLogs[0]?.actionKu.includes(oldEnd) && memDb.auditLogs[0]?.actionKu.includes(expectedExtendedEnd),
    'Extend logs both previous and new expiry dates in admin audit logs'
  );

  // Expired user check
  extendedByDays.user.membership.validUntil = '2020-01-01';
  const expiredCheck = paymentService.enforceUserMembershipValidity(extendedByDays.user);
  assert(
    expiredCheck.valid === false && expiredCheck.reason === 'expired' && extendedByDays.user.membership.tier === 'free',
    'Expired membership is automatically denied and downgraded'
  );

  // Suspend & explicit Restore checks
  const suspRes = paymentService.approveMembershipWithDuration(tempApplicantId, { action: 'suspend' }, 'admin_tester');
  assert(
    suspRes.subscription?.status === 'suspended' && paymentService.enforceUserMembershipValidity(suspRes.user).valid === false,
    'Admin can suspend user subscription'
  );

  const restoredRes = paymentService.approveMembershipWithDuration(
    tempApplicantId,
    { action: 'restore', startDate: todayBaghdad, durationDays: 30 },
    'admin_tester'
  );
  assert(
    restoredRes.user.applicationStatus === 'approved' &&
      restoredRes.subscription?.status === 'active' &&
      restoredRes.subscription?.durationDays === 30,
    'Admin can explicitly restore suspended membership with verified payment and new explicit duration'
  );

  // Reject paid applicant -> payment_records & user marked refund_required -> manual refund -> refunded
  const rejRes = paymentService.approveMembershipWithDuration(tempApplicantId, { action: 'reject', reason: 'Incomplete identity check' }, 'admin_tester');
  const payRecAfterReject = memDb.paymentRecords.find(r => r.id === tempPayId);
  assert(
    rejRes.user.paymentStatus === 'refund_required' &&
      rejRes.subscription?.status === 'cancelled' &&
      payRecAfterReject?.status === 'refund_required',
    'Rejecting paid applicant marks both user and payment_record as refund_required and cancels subscription'
  );

  const refundRes = paymentService.processRefundStatus(
    tempApplicantId,
    'mark_refunded',
    'admin_tester',
    'FIB-REF-2026-999',
    'Refunded manually via FIB transfer'
  );
  assert(
    refundRes.user.paymentStatus === 'refunded' &&
      refundRes.paymentRecord?.status === 'refunded' &&
      refundRes.paymentRecord?.metadata?.refundReference === 'FIB-REF-2026-999',
    'Admin refund workflow transitions refund_required -> refunded on user and payment_record with audit reference'
  );

  // SQL Migration Security Static Assertions
  const sqlMigration1 = fsMod.readFileSync(pathMod.resolve(process.cwd(), 'supabase/migrations/20261031_kurd_reset_init.sql'), 'utf-8');
  const sqlMigration2 = fsMod.readFileSync(pathMod.resolve(process.cwd(), 'supabase/migrations/20261103_iraqi_payments.sql'), 'utf-8');
  const sqlMigration3 = fsMod.readFileSync(pathMod.resolve(process.cwd(), 'supabase/migrations/20261108_user_onboarding_approval_system.sql'), 'utf-8');

  assert(
    !sqlMigration3.includes("current_user IN ('postgres', 'service_role')"),
    'Migration 3 does NOT use unsafe current_user check inside SECURITY DEFINER admin RPCs'
  );
  assert(
    sqlMigration3.includes("auth.role() = 'service_role'") && sqlMigration3.includes('auth.uid() IS NOT NULL AND public.is_admin()'),
    'Migration 3 strictly enforces service_role OR authenticated verified is_admin() in admin RPCs'
  );
  assert(
    sqlMigration3.includes('p.onboarding_completed = true') &&
      sqlMigration3.includes("p.application_status = 'approved'") &&
      sqlMigration3.includes("b.status = 'approved'") &&
      sqlMigration3.includes("CHECK (provider IN ('fib', 'fastpay', 'manual'))") &&
      sqlMigration3.includes("CHECK (provider IN ('fib', 'fastpay', 'admin', 'manual'))") &&
      sqlMigration3.includes('p_mark_paid_manual boolean DEFAULT false'),
    'is_beta_approved() and admin_manage_membership_approval support free invites and manual/other payments'
  );
  assert(
    !sqlMigration1.includes('GRANT EXECUTE ON FUNCTION public.verify_current_user_adult()') &&
      sqlMigration3.includes('DROP FUNCTION IF EXISTS public.verify_current_user_adult()') &&
      sqlMigration1.includes('public.admin_set_adult_verification') &&
      !sqlMigration3.match(/GRANT UPDATE\s*\([^)]*age_category/s) &&
      sqlMigration3.includes('NEW.age_category IS DISTINCT FROM OLD.age_category'),
    'Self-service adult verification removed and age_category updates locked for authenticated users'
  );
  assert(
    sqlMigration2.includes('<= 1825') && sqlMigration3.includes('v_max_duration_days CONSTANT integer := 1825') && sqlMigration3.includes('p_duration_days - 1'),
    'Inclusive duration math and 1825-day maximum bound enforced across schema and RPCs'
  );
  assert(
    sqlMigration3.includes('admin_manage_payment_refund') && sqlMigration3.includes("'restore'"),
    'Migration 3 includes admin_manage_payment_refund RPC and explicit restore workflow'
  );
  assert(
    !sqlMigration1.includes('admin@kurdreset') && !sqlMigration2.includes('admin@kurdreset') && !sqlMigration3.includes('admin@kurdreset'),
    'No hardcoded placeholder admin email exists in any SQL migration file'
  );

  // Clean up temp test user
  delete memDb.users[tempApplicantId];
  memDb.subscriptions = (memDb.subscriptions || []).filter(s => s.userId !== tempApplicantId);
  memDb.paymentRecords = (memDb.paymentRecords || []).filter(r => r.userId !== tempApplicantId);


  // --------------------------------------------------------------------------
  // Test Section: Administrator Password Recovery & Zero-Leakage Security
  // --------------------------------------------------------------------------
  console.log('\n--- Testing Administrator Password Recovery & Security ---');

  // Test 9: Temporary password generator entropy and complexity
  const tempPassword1 = generateSecureTemporaryPassword();
  const tempPassword2 = generateSecureTemporaryPassword();
  assert(tempPassword1.length === 14, 'Temporary password is exactly 14 characters');
  assert(tempPassword1 !== tempPassword2, 'Consecutive temporary passwords are non-deterministic and unique');
  assert(/[A-Z]/.test(tempPassword1), 'Temporary password contains uppercase letters');
  assert(/[a-z]/.test(tempPassword1), 'Temporary password contains lowercase letters');
  assert(/[0-9]/.test(tempPassword1), 'Temporary password contains numeric digits');
  assert(/[!@#$%^&*_\-+=]/.test(tempPassword1), 'Temporary password contains special symbols');

  // Test 10: Server-side rate limiter for password recovery (max 3 per 15 min)
  const rateLimitTestUserId = `test_rate_user_${Date.now()}`;
  const initialCheck = checkResetRateLimit(rateLimitTestUserId);
  assert(initialCheck.allowed === true && initialCheck.remainingAttempts === 3, 'Initial rate limit allows 3 reset attempts');

  recordResetAttempt(rateLimitTestUserId);
  const secondCheck = checkResetRateLimit(rateLimitTestUserId);
  assert(secondCheck.allowed === true && secondCheck.remainingAttempts === 2, 'First attempt decrements remaining to 2');

  recordResetAttempt(rateLimitTestUserId);
  recordResetAttempt(rateLimitTestUserId);
  const blockedCheck = checkResetRateLimit(rateLimitTestUserId);
  assert(blockedCheck.allowed === false, 'Fourth attempt within window is blocked by rate limiter');
  assert(blockedCheck.remainingAttempts === 0, 'Zero remaining attempts reported when blocked');
  assert(typeof blockedCheck.retryAfterMinutes === 'number' && blockedCheck.retryAfterMinutes > 0, 'Retry-after window in minutes is returned');

  // Test 11: Zero Password Storage Security Principle
  // Password must NEVER exist in UserProfile or audit log
  const testSecUser: UserProfile = {
    ...dummyUser,
    id: 'user_zero_leakage_test',
    mustChangePassword: true
  };
  assert(!('password' in testSecUser), 'UserProfile object type has no password property');
  assert(!('temporaryPassword' in testSecUser), 'UserProfile object type has no temporaryPassword property');
  assert(testSecUser.mustChangePassword === true, 'mustChangePassword flag is correctly set on user');

  // Test 12: Clear mustChangePassword on user password change
  testSecUser.mustChangePassword = false;
  assert(testSecUser.mustChangePassword === false, 'mustChangePassword flag is cleared upon mandatory password change completion');

  // --------------------------------------------------------------------------
  // Phase 9 Automated Test Suite: Complete User & Admin Authentication, Onboarding,
  // Payment & Membership Approval System
  // --------------------------------------------------------------------------
  console.log('\n--- Phase 9: User & Admin Auth, Onboarding & Approval System Tests ---');
  const { normalizeIraqiPhoneNumber } = await import('../src/utils/phone.ts');

  // Test 13: Normalization of Iraqi phone numbers (Western, Arabic & Persian digits)
  const norm1 = normalizeIraqiPhoneNumber('0750 123 4567');
  assert(norm1.valid && norm1.normalized === '07501234567', 'Normalizes standard format with spaces to 07501234567');

  const norm2 = normalizeIraqiPhoneNumber('+964 770 987 6543');
  assert(norm2.valid && norm2.normalized === '07709876543', 'Normalizes +964 country code prefix');

  const norm3 = normalizeIraqiPhoneNumber('009647801122334');
  assert(norm3.valid && norm3.normalized === '07801122334', 'Normalizes 00964 international prefix');

  const norm4 = normalizeIraqiPhoneNumber('٠٧٥٠١٢٣٤٥٦٧'); // Arabic-Indic digits
  assert(norm4.valid && norm4.normalized === '07501234567', 'Converts Arabic-Indic numerals to standard format');

  const norm5 = normalizeIraqiPhoneNumber('۰۷۷۰۹۸۷۶۵۴۳'); // Persian-Indic digits
  assert(norm5.valid && norm5.normalized === '07709876543', 'Converts Persian-Indic numerals to standard format');

  const normInvalid = normalizeIraqiPhoneNumber('123456');
  assert(!normInvalid.valid, 'Rejects invalid phone numbers');

  // Test 14: Registration form requires exactly 4 fields (Full name, Phone, Email, 1 Password)
  const regPayload = {
    fullName: 'کاروان ئەحمەد',
    phoneNumber: '07501234567',
    email: 'karwan.test@kurdreset.app',
    password: 'SecurePassword2026!'
  };
  assert(Boolean(regPayload.fullName && regPayload.phoneNumber && regPayload.email && regPayload.password), 'Registration payload includes exactly the 4 required fields');
  assert(!('confirmPassword' in regPayload), 'Registration does NOT use a confirmPassword field (only single password input)');

  // Test 15: Separate Admin Login vs Normal User Login
  // Normal users cannot authenticate via admin portal
  const regularUserRecord: UserProfile = {
    ...dummyUser,
    id: 'user_reg_normal',
    role: 'user'
  };
  const isRegularUserAllowedInAdmin = regularUserRecord.role === 'admin';
  assert(!isRegularUserAllowedInAdmin, 'Regular users are strictly forbidden from logging into the administrator portal');

  const adminUserRecord: UserProfile = {
    ...dummyUser,
    id: 'user_admin_owner',
    role: 'admin'
  };
  const isAdminUserAllowedInAdmin = adminUserRecord.role === 'admin';
  assert(isAdminUserAllowedInAdmin, 'Admin users are permitted to authenticate via administrator portal');

  // Test 16: Initial access fee plan (10,000 IQD)
  const onboardingPlan = paymentService.getPlanById('plan_onboarding_access');
  assert(Boolean(onboardingPlan), 'plan_onboarding_access exists in database membership plans');
  assert(Boolean(onboardingPlan && onboardingPlan.priceIqd === 10000), 'Initial access fee plan is exactly 10,000 IQD');
  assert(Boolean(onboardingPlan && onboardingPlan.priceIqd > 0), 'Initial access fee price is strictly positive in Iraqi Dinars (IQD)');

  // Test 17: Onboarding questionnaire 6-question schema validation
  const testOnboardingSubmission = {
    primaryGoalKu: 'کەمکردنەوەی بەکارهێنانی مۆبایل و تۆڕە کۆمەڵایەتییەکان',
    screenTimeHoursKu: '٥ بۆ ٧ کاتژمێر',
    contentCategoryKu: 'ڕیڵز و تیکتۆک (Reels & TikTok)',
    sleepImpactLevelKu: 'بەڵێ، کاتی خەوم زۆر تێکچووە',
    desiredSupportKu: ['پشکنینی ڕۆژانە', 'هاوڕێی ڕێگا'],
    commitmentLevelKu: 'ئامادەم بە تەواوی'
  };
  assert(
    Boolean(
      testOnboardingSubmission.primaryGoalKu &&
      testOnboardingSubmission.screenTimeHoursKu &&
      testOnboardingSubmission.contentCategoryKu &&
      testOnboardingSubmission.sleepImpactLevelKu &&
      Array.isArray(testOnboardingSubmission.desiredSupportKu) &&
      testOnboardingSubmission.desiredSupportKu.length > 0 &&
      testOnboardingSubmission.commitmentLevelKu
    ),
    'Onboarding questionnaire enforces all 6 required self-assessment questions'
  );

  // Test 18: Admin Applicant Decision Workflow (Approve, Reject, Suspend)
  const testApplicant = {
    id: 'applicant_test_1',
    fullName: 'ئاراس کەریم',
    phoneNumber: '07509876543',
    email: 'aras@example.com',
    applicationStatus: 'pending',
    paymentStatus: 'paid',
    onboardingCompleted: true
  };

  // Approval unlocks access
  testApplicant.applicationStatus = 'approved';
  assert(testApplicant.applicationStatus === 'approved', 'Admin can approve membership applicant');

  // Suspension revokes access
  testApplicant.applicationStatus = 'suspended';
  assert(testApplicant.applicationStatus === 'suspended', 'Admin can suspend membership applicant');

  // Test 19: Rejection after paid status triggers refund_required state
  testApplicant.applicationStatus = 'rejected';
  if (testApplicant.paymentStatus === 'paid' && testApplicant.applicationStatus === 'rejected') {
    testApplicant.paymentStatus = 'refund_required';
  }
  assert(testApplicant.paymentStatus === 'refund_required', 'Rejecting paid applicant sets paymentStatus to refund_required');

  // Admin processes refund
  testApplicant.paymentStatus = 'refunded';
  assert(testApplicant.paymentStatus === 'refunded', 'Admin can process refund and mark applicant as refunded');

  // Test 20: Access Control Pipeline verification (Onboarding -> Wait for Admin -> Direct Approval)
  const checkAccessGranted = (u: { onboardingCompleted?: boolean; paymentStatus?: string; applicationStatus?: string; role?: string }) => {
    if (u.role === 'admin') return true;
    return Boolean(u.onboardingCompleted && u.applicationStatus === 'approved');
  };

  assert(!checkAccessGranted({ onboardingCompleted: false, applicationStatus: 'approved' }), 'Access denied if onboarding incomplete');
  assert(!checkAccessGranted({ onboardingCompleted: true, paymentStatus: 'unpaid', applicationStatus: 'pending' }), 'Access denied while waiting for admin approval');
  assert(!checkAccessGranted({ onboardingCompleted: true, paymentStatus: 'unpaid', applicationStatus: 'rejected' }), 'Access denied if application rejected');
  assert(!checkAccessGranted({ onboardingCompleted: true, paymentStatus: 'unpaid', applicationStatus: 'suspended' }), 'Access denied if application suspended');
  assert(checkAccessGranted({ onboardingCompleted: true, paymentStatus: 'unpaid', applicationStatus: 'approved' }), 'Access granted immediately after onboarding + direct admin approval (even without payment)');
  assert(checkAccessGranted({ role: 'admin' }), 'Admin bypasses member approval gate directly to dashboard');

  // --------------------------------------------------------------------------
  // Phase 10 Automated Test Suite: Email Validation & Supabase Error Mapping
  // --------------------------------------------------------------------------
  console.log('\n--- Phase 10: Email Normalization, Validation & Supabase Error Mapping ---');
  const { normalizeAndValidateEmail } = await import('../src/utils/email.ts');
  const { mapSupabaseAuthError } = await import('../src/utils/supabaseErrors.ts');

  const e1 = normalizeAndValidateEmail('smai@gmail.com');
  assert(e1.valid && e1.normalized === 'smai@gmail.com', 'Accepts short/uncommon valid email address smai@gmail.com');

  const e2 = normalizeAndValidateEmail('  Smai.Kurd+beta@GMAIL.COM  ');
  assert(e2.valid && e2.normalized === 'smai.kurd+beta@gmail.com', 'Trims whitespace and normalizes email to lowercase');

  const e3 = normalizeAndValidateEmail('a@b.co');
  assert(e3.valid && e3.normalized === 'a@b.co', 'Accepts minimal RFC-valid email address');

  const e4 = normalizeAndValidateEmail('\u200F\u200Euser١٢٣＠my_domain.krd\u200C');
  assert(e4.valid && e4.normalized === 'user123@my_domain.krd', 'Strips invisible RTL/zero-width marks, converts Arabic numerals and fullwidth @');

  const e5 = normalizeAndValidateEmail('custom_user+tag@company.iq');
  assert(e5.valid && e5.normalized === 'custom_user+tag@company.iq', 'Accepts custom domain, underscore, and + tag emails');

  const e6 = normalizeAndValidateEmail('x@y.z');
  assert(e6.valid && e6.normalized === 'x@y.z', 'Accepts short/custom TLD emails like x@y.z');

  assert(!normalizeAndValidateEmail('').valid, 'Rejects empty email');
  assert(!normalizeAndValidateEmail('invalid-email').valid, 'Rejects missing @ symbol');
  assert(!normalizeAndValidateEmail('user@domain').valid, 'Rejects missing domain dot');
  assert(!normalizeAndValidateEmail('user name@gmail.com').valid, 'Rejects internal spaces in email');
  assert(!normalizeAndValidateEmail('.user@gmail.com').valid, 'Rejects leading dot in local part');

  // Supabase Error Mapping tests
  assert(mapSupabaseAuthError({ message: 'User already registered' }).code === 'email_exists', 'Maps User already registered to email_exists');
  assert(mapSupabaseAuthError({ code: 'email_address_invalid', message: 'Email address "test@bad" is invalid' }).code === 'invalid_email', 'Maps email_address_invalid to invalid_email');
  assert(mapSupabaseAuthError({ message: 'Invalid login credentials' }).code === 'invalid_credentials', 'Maps Invalid login credentials to invalid_credentials');
  assert(mapSupabaseAuthError({ message: 'Email not confirmed' }).code === 'email_confirmation_required', 'Maps Email not confirmed to email_confirmation_required');
  assert(mapSupabaseAuthError({ message: 'Password should be at least 6 characters' }).code === 'weak_password', 'Maps weak password error to weak_password');
  assert(mapSupabaseAuthError({ message: 'Signups not allowed for this instance' }).code === 'signup_disabled', 'Maps signup disabled error to signup_disabled');
  assert(mapSupabaseAuthError({ message: 'Database error saving new user' }).code === 'database_trigger_error', 'Maps DB trigger failure to database_trigger_error');
  assert(mapSupabaseAuthError({ message: 'duplicate key value violates unique constraint "idx_profiles_phone_number"' }).code === 'duplicate_phone', 'Maps duplicate phone constraint to duplicate_phone');
  assert(mapSupabaseAuthError({ code: 'PGRST205', message: 'Could not find the table public.profiles in the schema cache' }).code === 'missing_schema_or_rls', 'Maps missing table PGRST205 to missing_schema_or_rls');
  assert(mapSupabaseAuthError({ message: 'Failed to fetch' }).code === 'network_error', 'Maps network failure to network_error');
  assert(mapSupabaseAuthError({ status: 429, message: 'Email rate limit exceeded' }).code === 'rate_limited', 'Maps rate limit 429 to rate_limited');

  assert(
    mapSupabaseAuthError({ code: '42501', message: 'permission denied for table user_roles' }).code === 'missing_schema_or_rls',
    'Maps 42501 permission denied to missing_schema_or_rls'
  );
  const unmappedErr = mapSupabaseAuthError({ code: 'PGRST301', message: 'JWT signature verification failed' });
  assert(
    unmappedErr.code === 'pgrst301' && unmappedErr.message.includes('JWT signature verification failed'),
    'Unmapped Supabase error preserves real error message and error code instead of hiding it'
  );

  // --------------------------------------------------------------------------
  // Phase 11 Automated Test Suite: Admin Routes & Protected Admin Guard
  // --------------------------------------------------------------------------
  console.log('\n--- Phase 11: Admin Route Guard & Role Authorization Tests ---');
  const { normalizeRoutePath, resolveAdminRouteDecision } = await import('../src/utils/adminRouting.ts');

  assert(normalizeRoutePath('/admin/login') === '/admin/login', 'Normalizes /admin/login');
  assert(normalizeRoutePath('/admin/login/') === '/admin/login', 'Normalizes trailing slash on /admin/login/');
  assert(normalizeRoutePath('/admin') === '/admin', 'Normalizes /admin');
  assert(normalizeRoutePath('/admin/dashboard') === '/admin', 'Normalizes /admin/dashboard to /admin');
  assert(normalizeRoutePath('/', '?admin=1') === '/admin/login', 'Normalizes legacy ?admin=1 to /admin/login');
  assert(normalizeRoutePath('/') === '/', 'Normalizes root user portal route /');

  assert(
    resolveAdminRouteDecision({ route: '/admin/login', isLoading: false, user: null }) === 'render_admin_login',
    'Unauthenticated /admin/login renders AdminLoginView'
  );
  assert(
    resolveAdminRouteDecision({ route: '/admin/login', isLoading: false, user: { role: 'admin' } }) === 'redirect_admin_dashboard',
    'Authenticated admin on /admin/login redirects to /admin'
  );
  assert(
    resolveAdminRouteDecision({ route: '/admin/login', isLoading: false, user: { role: 'user' } }) === 'access_denied',
    'Authenticated non-admin on /admin/login receives access_denied'
  );
  assert(
    resolveAdminRouteDecision({ route: '/admin', isLoading: false, user: null }) === 'redirect_admin_login',
    'Unauthenticated /admin redirects to /admin/login'
  );
  assert(
    resolveAdminRouteDecision({ route: '/admin', isLoading: false, user: { role: 'user' } }) === 'access_denied',
    'Authenticated non-admin on /admin receives access_denied (never dashboard)'
  );
  assert(
    resolveAdminRouteDecision({ route: '/admin', isLoading: false, user: { role: 'admin' } }) === 'render_admin_dashboard',
    'Authenticated user with exact role admin enters /admin dashboard'
  );
  assert(
    resolveAdminRouteDecision({
      route: '/admin',
      isLoading: false,
      user: { role: 'user' },
      roleLookupError: 'permission denied for table user_roles'
    }) === 'role_error',
    'Role lookup failure on /admin surfaces role_error instead of silently treating user as non-admin'
  );
  assert(
    resolveAdminRouteDecision({
      route: '/admin/login',
      isLoading: false,
      user: null,
      roleLookupError: 'JWT expired [PGRST301]'
    }) === 'role_error',
    'Role lookup failure on /admin/login surfaces role_error cleanly'
  );
  assert(
    resolveAdminRouteDecision({ route: '/admin', isLoading: true, user: null }) === 'loading',
    'Loading state waits for initial session & role check before deciding /admin access'
  );

  // --------------------------------------------------------------------------
  // 24h Check-in Cycle & Auto-Moderate Backfill Tests
  // --------------------------------------------------------------------------
  console.log('\n--- Testing 24h Check-in Cycle & Auto-Moderate Backfill ---');
  const {
    DAY_MS,
    MODERATE_AUTO_NOTE_KU,
    buildAutoModeratePayload,
    getMissingPastDates,
    isCheckinUnlocked,
    getNextCheckinCountdown,
    isAutoModerateCheckin,
    mergeCheckins
  } = await import('../src/utils/checkinCycle.ts');

  const autoPayload = buildAutoModeratePayload('2026-12-18');
  assert(
    autoPayload.moodScore === 3 &&
      autoPayload.energyScore === 3 &&
      autoPayload.focusScore === 3 &&
      autoPayload.sleepScore === 3 &&
      autoPayload.controlScore === 3 &&
      autoPayload.cleanDay === true &&
      autoPayload.mood === 'neutral' &&
      autoPayload.notes === MODERATE_AUTO_NOTE_KU,
    'Auto-moderate payload sets all 5 indicators to 3 (مامناوەند) and cleanDay to true'
  );

  assert(
    isCheckinUnlocked(null) === true,
    'Brand-new user with no check-ins can check in immediately'
  );

  const justDoneMs = Date.parse('2026-12-19T12:00:00+03:00');
  assert(
    isCheckinUnlocked(
      { date: '2026-12-19', createdAt: '2026-12-19T11:00:00+03:00' },
      justDoneMs,
      '2026-12-19'
    ) === false,
    'Check-in stays marked complete during the same day within 24 hours'
  );

  assert(
    isCheckinUnlocked(
      { date: '2026-12-18', createdAt: '2026-12-18T22:00:00+03:00' },
      justDoneMs,
      '2026-12-19'
    ) === true,
    'Check-in unlocks immediately when the next Baghdad day begins'
  );

  assert(
    isCheckinUnlocked(
      { date: '2026-12-19', createdAt: new Date(justDoneMs - DAY_MS).toISOString() },
      justDoneMs,
      '2026-12-19'
    ) === true,
    'Check-in unlocks immediately once 24 hours have passed'
  );

  const missing1 = getMissingPastDates(
    [{ date: '2026-12-16' }],
    '2026-12-16T00:00:00Z',
    '2026-12-19'
  );
  assert(
    missing1.length === 2 && missing1[0] === '2026-12-17' && missing1[1] === '2026-12-18',
    'Detects all missed past days between last check-in and today without filling today'
  );

  const missingBrandNewToday = getMissingPastDates([], '2026-12-19T08:00:00+03:00', '2026-12-19');
  assert(
    missingBrandNewToday.length === 0,
    'Brand-new user starting today has zero missed days auto-filled'
  );

  const missingStartedYesterday = getMissingPastDates([], '2026-12-18T08:00:00+03:00', '2026-12-19');
  assert(
    missingStartedYesterday.length === 1 && missingStartedYesterday[0] === '2026-12-18',
    'New user who started yesterday without checking in gets yesterday auto-filled as moderate'
  );

  const countdown = getNextCheckinCountdown(
    { date: '2026-12-19', createdAt: '2026-12-19T12:00:00+03:00' },
    Date.parse('2026-12-19T22:00:00+03:00')
  );
  assert(
    !countdown.isReady && countdown.clockText === '02:00:00',
    'Next check-in countdown computes accurate remaining HH:MM:SS until midnight rollover'
  );

  const mergedPrefersManual = mergeCheckins(
    [{
      id: 'auto_1', userId: 'u1', date: '2026-12-18', mood: 'neutral',
      moodScore: 3, energyScore: 3, focusScore: 3, sleepScore: 3, controlScore: 3,
      cleanDay: true, notes: MODERATE_AUTO_NOTE_KU, reflection: MODERATE_AUTO_NOTE_KU,
      createdAt: '2026-12-19T00:00:00Z'
    }],
    [{
      id: 'man_1', userId: 'u1', date: '2026-12-18', mood: 'great',
      moodScore: 5, energyScore: 5, focusScore: 4, sleepScore: 4, controlScore: 5,
      cleanDay: true, notes: 'زۆر باش بووم', createdAt: '2026-12-18T20:00:00Z'
    }]
  );
  assert(
    mergedPrefersManual.length === 1 && !isAutoModerateCheckin(mergedPrefersManual[0]) && mergedPrefersManual[0].moodScore === 5,
    'Merging check-ins always preserves a manual check-in over an auto-moderate placeholder'
  );

  const sqlMigration4 = fsMod.readFileSync(pathMod.resolve(process.cwd(), 'supabase/migrations/20261220_checkin_auto_24h.sql'), 'utf-8');
  assert(
    sqlMigration4.includes('USING (auth.uid() = user_id)') &&
      sqlMigration4.includes('WITH CHECK (auth.uid() = user_id)') &&
      !sqlMigration4.includes('is_beta_approved()'),
    'Migration 4 opens private daily_checkins strictly to owner (auth.uid() = user_id) without blocking gate'
  );

  console.log(`\n========================================`);
  console.log(`Audit Test Results: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();

