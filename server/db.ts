import fs from 'fs';
import path from 'path';
import { 
  UserProfile, 
  DailyCheckIn, 
  Challenge, 
  AcademyArticle, 
  CommunityPost, 
  AdminStats, 
  AuditLogEntry,
  BodyWellbeingAssessment,
  MindWellbeingAssessment,
  MembershipPlan,
  PaymentRecord,
  Subscription,
  OnboardingResponse
} from '../src/types/index.ts';
import { 
  DEFAULT_HABITS, 
  SEED_CHALLENGES, 
  SEED_ACADEMY_ARTICLES, 
  SEED_COMMUNITY_POSTS, 
  INITIAL_ADMIN_STATS, 
  INITIAL_AUDIT_LOGS 
} from './seedData.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

export interface ReportItem {
  id: string;
  postId: string;
  reportedBy: string;
  reasonKu: string;
  createdAt: string;
  status: 'pending' | 'resolved' | 'dismissed';
}

export interface DatabaseSchema {
  users: Record<string, UserProfile>;
  checkins: DailyCheckIn[];
  challenges: Challenge[];
  academy: AcademyArticle[];
  community: CommunityPost[];
  reports: ReportItem[];
  stats: AdminStats;
  auditLogs: AuditLogEntry[];
  bodyAssessments: BodyWellbeingAssessment[];
  mindAssessments: MindWellbeingAssessment[];
  membershipPlans: MembershipPlan[];
  paymentRecords: PaymentRecord[];
  subscriptions: Subscription[];
  onboardingResponses: OnboardingResponse[];
}

let dbInstance: DatabaseSchema | null = null;

function getInitialDb(): DatabaseSchema {
  // Demo accounts
  const demoAdmin: UserProfile = {
    id: 'user_admin_demo',
    telegramId: 123456789,
    username: 'kurdreset_admin',
    firstName: 'سەرپەرشتیاری سەرەکی',
    lastName: 'کورد ڕیسێت',
    ageCategory: '25_35',
    isAdultVerified: true,
    role: 'admin',
    applicationStatus: 'approved',
    paymentStatus: 'paid',
    goals: ['خۆڕاگرتن بەرامبەر پۆرنۆگرافی', 'ڕێکخستنی کات و مۆبایل', 'وەرزش و خەوی تەندروست'],
    streakDays: 45,
    bestStreak: 60,
    totalCheckins: 52,
    lastCheckinDate: new Date().toISOString().split('T')[0],
    joinedDate: '٢٠٢٦-٠١-١٠',
    membership: {
      tier: 'premium',
      startDate: '2026-01-10',
      validUntil: '2027-01-10',
      durationDays: 365,
      subscriptionStatus: 'active',
      totalPaidIqd: 10000,
      subscriptionId: 'sub_admin_demo',
      autoRenew: false
    },
    currentChallengeId: 'challenge_30_day',
    completedChallengeDays: {
      'challenge_7_day': [1, 2, 3, 4, 5, 6, 7],
      'challenge_30_day': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
    },
    bookmarks: ['art_dopamine_101', 'art_porn_effects'],
    onboardingCompleted: true,
    preferences: {
      dailyReminder: true,
      reminderTime: '21:30',
      anonymousInCommunity: false,
      allowAudioReflections: true
    }
  };

  const demoUser: UserProfile = {
    id: 'user_standard_demo',
    telegramId: 88992211,
    username: 'rawan_kurd',
    firstName: 'ڕەوان',
    lastName: 'محەممەد',
    ageCategory: '18_24',
    isAdultVerified: true,
    role: 'user',
    applicationStatus: 'approved',
    paymentStatus: 'paid',
    goals: ['ڕزگاربوون لە شاشە', 'گەڕاندنەوەی فۆکەس', 'پابەندبوون بە وەرزش'],
    streakDays: 14,
    bestStreak: 14,
    totalCheckins: 14,
    lastCheckinDate: new Date().toISOString().split('T')[0],
    joinedDate: '٢٠٢٦-١٠-١٧',
    membership: {
      tier: 'premium',
      startDate: '2026-10-17',
      validUntil: '2027-10-17',
      durationDays: 365,
      subscriptionStatus: 'active',
      totalPaidIqd: 10000,
      subscriptionId: 'sub_standard_demo',
      autoRenew: false
    },
    currentChallengeId: 'challenge_30_day',
    completedChallengeDays: {
      'challenge_7_day': [1, 2, 3, 4, 5, 6, 7],
      'challenge_30_day': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]
    },
    bookmarks: ['art_dopamine_101'],
    onboardingCompleted: true,
    preferences: {
      dailyReminder: true,
      reminderTime: '22:00',
      anonymousInCommunity: true,
      allowAudioReflections: true
    }
  };

  const demoNewUser: UserProfile = {
    id: 'user_new_demo',
    telegramId: 55443322,
    username: 'delan_k',
    firstName: 'دیلان',
    lastName: 'ئەحمەد',
    ageCategory: '18_24',
    isAdultVerified: false,
    role: 'user',
    goals: [],
    streakDays: 0,
    bestStreak: 0,
    totalCheckins: 0,
    joinedDate: new Date().toISOString().split('T')[0],
    membership: {
      tier: 'free'
    },
    completedChallengeDays: {},
    bookmarks: [],
    onboardingCompleted: false,
    preferences: {
      dailyReminder: true,
      reminderTime: '21:00',
      anonymousInCommunity: true,
      allowAudioReflections: true
    }
  };

  return {
    users: {
      [demoAdmin.id]: demoAdmin,
      [demoUser.id]: demoUser,
      [demoNewUser.id]: demoNewUser
    },
    checkins: [
      // 14 days of historical checkins for demoUser to demonstrate the line chart
      ...Array.from({ length: 14 }, (_, i) => {
        const d = new Date(Date.now() - (13 - i) * 86400000);
        const dateStr = d.toISOString().split('T')[0];
        // Gradual healthy progression with realistic slight ups and downs
        const moodArr = [3, 3, 4, 3, 4, 4, 3, 4, 5, 4, 4, 5, 4, 5];
        const energyArr = [2, 3, 3, 3, 4, 3, 4, 4, 4, 3, 4, 4, 5, 4];
        const focusArr = [2, 3, 3, 4, 3, 4, 4, 4, 5, 4, 5, 4, 5, 5];
        const sleepArr = [3, 2, 3, 4, 3, 4, 4, 3, 4, 4, 5, 4, 4, 5];
        const controlArr = [3, 3, 4, 4, 4, 3, 4, 5, 4, 5, 5, 5, 5, 5];

        return {
          id: `chk_demo_${i + 1}`,
          userId: demoUser.id,
          date: dateStr,
          mood: 'good' as const,
          moodScore: moodArr[i] || 4,
          energyScore: energyArr[i] || 4,
          focusScore: focusArr[i] || 4,
          sleepScore: sleepArr[i] || 4,
          controlScore: controlArr[i] || 4,
          cleanDay: true,
          urgeIntensity: 2,
          completedHabits: ['habit_mindfulness', 'habit_physical_exercise'],
          reflection: i === 13 ? 'ئەمڕۆ هەستم زۆر بە ئارامی و هێزی دەروونی کرد.' : '',
          notes: i === 13 ? 'پابەندبوون بە خەوی ڕێکخراو و تەرکیز لەسەر ئامانجەکان' : '',
          createdAt: d.toISOString()
        };
      })
    ],
    challenges: SEED_CHALLENGES,
    academy: SEED_ACADEMY_ARTICLES,
    community: SEED_COMMUNITY_POSTS,
    reports: [
      {
        id: 'rep_sample_1',
        postId: 'post_comm_3',
        reportedBy: 'user_sample',
        reasonKu: 'پێداچوونەوە بە وشەکان',
        createdAt: '٢٠٢٦-١٠-٣٠',
        status: 'pending'
      }
    ],
    stats: INITIAL_ADMIN_STATS,
    auditLogs: INITIAL_AUDIT_LOGS,
    bodyAssessments: [
      {
        id: 'body_1',
        userId: demoUser.id,
        date: new Date(Date.now() - 6 * 86400000).toISOString().split('T')[0],
        sleepQuality: 3,
        dailyEnergy: 3,
        physicalActivity: 2,
        generalWellbeing: 3,
        routineQuality: 3,
        notes: 'دەستپێکی چاودێریکردنی کاتی خەوتن',
        createdAt: new Date(Date.now() - 6 * 86400000).toISOString()
      },
      {
        id: 'body_2',
        userId: demoUser.id,
        date: new Date(Date.now() - 3 * 86400000).toISOString().split('T')[0],
        sleepQuality: 4,
        dailyEnergy: 4,
        physicalActivity: 3,
        generalWellbeing: 4,
        routineQuality: 4,
        notes: 'باشتربوونی ڕێکخستنی کاتی خەو بە دوورکەوتنەوە لە مۆبایل',
        createdAt: new Date(Date.now() - 3 * 86400000).toISOString()
      },
      {
        id: 'body_3',
        userId: demoUser.id,
        date: new Date().toISOString().split('T')[0],
        sleepQuality: 4,
        dailyEnergy: 4,
        physicalActivity: 4,
        generalWellbeing: 4,
        routineQuality: 4,
        notes: 'پابەندبوون بە وەرزشی بەیانیان',
        createdAt: new Date().toISOString()
      }
    ],
    mindAssessments: [
      {
        id: 'mind_1',
        userId: demoUser.id,
        date: new Date(Date.now() - 5 * 86400000).toISOString().split('T')[0],
        focusScore: 3,
        moodScore: 3,
        stressLevel: 3,
        emotionalBalance: 3,
        urgeManagement: 3,
        selfControl: 3,
        productivity: 3,
        notes: 'هەست بە کەمێک دڵەڕاوکێی کاردەکەم، بەڵام خۆڕاگرم',
        createdAt: new Date(Date.now() - 5 * 86400000).toISOString()
      },
      {
        id: 'mind_2',
        userId: demoUser.id,
        date: new Date().toISOString().split('T')[0],
        focusScore: 4,
        moodScore: 4,
        stressLevel: 2,
        emotionalBalance: 4,
        urgeManagement: 4,
        selfControl: 4,
        productivity: 4,
        notes: 'ئارامی زیاتر و تەرکیزی بەرز لە کاتی کارکردندا',
        createdAt: new Date().toISOString()
      }
    ],
    membershipPlans: [
      {
        id: 'plan_onboarding_access',
        planType: 'one_time',
        nameKu: 'ڕسووماتی ئەندامێتی دەستپێک (پارەدانی یەکجارە)',
        descriptionKu: 'پارەدانی یەکجارەی ١٠،٠٠٠ دیناری عێراقی؛ ماوەی ئەندامێتی لەلایەن سەرپەرشتیارەوە دیاری دەکرێت و نوێبوونەوەی خۆکار نییە.',
        priceIqd: 10000,
        durationDays: null,
        isActive: true,
        featuresKu: [
          'پارەدانی یەکجارە (١٠،٠٠٠ IQD) بەبێ نوێبوونەوەی خۆکار',
          'پێداچوونەوە و دیاریکردنی ماوەی دەستگەیشتن لەلایەن سەرپەرشتیارەوە',
          'دەستگەیشتن بە تەواوی بەشەکان لە دوای پشتڕاستکردنەوەی پارەدان و پەسەندکردنی سەرپەرشتیار',
          'پشتیوانی فەرمی لە ڕێگەی دەروازەکانی FIB و FastPay'
        ]
      }
    ],
    paymentRecords: [
      {
        id: 'pay_init_demo_1',
        userId: demoUser.id,
        provider: 'fib',
        planId: 'plan_onboarding_access',
        planType: 'one_time',
        amountIqd: 10000,
        currency: 'IQD',
        status: 'paid',
        externalReferenceId: 'fib_init_rec_123',
        createdAt: '2026-10-17T10:00:00Z',
        paidAt: '2026-10-17T10:02:15Z',
        readableCode: 'FIB-88219-KR'
      }
    ],
    subscriptions: [
      {
        id: 'sub_standard_demo',
        userId: demoUser.id,
        tier: 'premium',
        planId: 'plan_onboarding_access',
        planType: 'one_time',
        provider: 'fib',
        status: 'active',
        durationDays: 365,
        startDate: '2026-10-17',
        validUntil: '2027-10-17',
        approvedBy: 'سەرپەرشتیار',
        approvedAt: '2026-10-17T10:05:00Z',
        lastPaymentRecordId: 'pay_init_demo_1',
        autoRenew: false
      }
    ],
    onboardingResponses: []
  };
}

export function getDb(): DatabaseSchema {
  if (dbInstance) return dbInstance;

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (fs.existsSync(DB_FILE)) {
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      dbInstance = JSON.parse(content);
      if (dbInstance) {
        if (!Array.isArray(dbInstance.checkins) || dbInstance.checkins.length <= 1 || !dbInstance.checkins[0]?.moodScore) {
          dbInstance.checkins = getInitialDb().checkins;
        }
        if (!Array.isArray(dbInstance.bodyAssessments) || dbInstance.bodyAssessments.length === 0) {
          dbInstance.bodyAssessments = getInitialDb().bodyAssessments;
        }
        if (!Array.isArray(dbInstance.mindAssessments) || dbInstance.mindAssessments.length === 0) {
          dbInstance.mindAssessments = getInitialDb().mindAssessments;
        }
        // Enforce single one-time plan model (remove obsolete monthly/annual plans)
        if (
          !Array.isArray(dbInstance.membershipPlans) ||
          dbInstance.membershipPlans.length === 0 ||
          dbInstance.membershipPlans.some(p => p.id === 'plan_monthly' || p.id === 'plan_annual' || (p.planType as string) !== 'one_time') ||
          !dbInstance.membershipPlans.some(p => p.id === 'plan_onboarding_access')
        ) {
          dbInstance.membershipPlans = getInitialDb().membershipPlans;
        }
        if (!Array.isArray(dbInstance.paymentRecords)) {
          dbInstance.paymentRecords = getInitialDb().paymentRecords;
        }
        if (!Array.isArray(dbInstance.subscriptions)) {
          dbInstance.subscriptions = getInitialDb().subscriptions;
        } else {
          dbInstance.subscriptions = dbInstance.subscriptions.map(s => ({
            ...s,
            planType: 'one_time',
            autoRenew: false
          }));
        }
        if (!Array.isArray(dbInstance.onboardingResponses)) {
          dbInstance.onboardingResponses = [];
        }
        // Upgrade stats if needed
        if (typeof (dbInstance.stats as any).totalRevenueIqd !== 'number') {
          dbInstance.stats.totalRevenueIqd = 28350000;
          delete (dbInstance.stats as any).telegramStarsRevenue;
        }
        return dbInstance;
      }
    }
  } catch (err) {
    console.error('Error reading DB file, using memory fallback:', err);
  }

  dbInstance = getInitialDb();
  saveDb();
  return dbInstance;
}

export function saveDb(): void {
  if (!dbInstance) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(dbInstance, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist database file:', err);
  }
}
