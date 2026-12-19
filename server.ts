import http from 'http';
import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { getDb, saveDb, ReportItem } from './server/db.ts';
import { 
  verifyTelegramInitData, 
  isTelegramAdmin, 
  createSessionToken, 
  getUserIdFromToken,
  revokeUserSessions
} from './server/telegramAuth.ts';
import { 
  UserProfile, 
  DailyCheckIn, 
  CommunityPost, 
  CommunityReply, 
  AuditLogEntry,
  AcademyArticle,
  OnboardingResponse,
  MembershipApplicant
} from './src/types/index.ts';
import { normalizeIraqiPhoneNumber } from './src/utils/phone.ts';
import { normalizeAndValidateEmail } from './src/utils/email.ts';
import { DEFAULT_HABITS, EMERGENCY_TECHNIQUES } from './server/seedData.ts';
import { paymentService } from './server/payments/paymentService.ts';
import { 
  generateSecureTemporaryPassword, 
  checkResetRateLimit, 
  recordResetAttempt, 
  updateSupabaseUserPassword,
  verifySupabaseJwt,
  createConfirmedSupabaseUser
} from './server/supabaseAdmin.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);
const isProd = process.env.NODE_ENV === 'production';

app.use(express.json());

// Optional Auth Helper (extracts user if valid token present, doesn't block)
function optionalUser(req: Request): UserProfile | null {
  const authHeader = req.headers.authorization;
  const userId = getUserIdFromToken(authHeader);
  if (!userId) return null;
  const db = getDb();
  return db.users[userId] || null;
}

// Strict Auth Middleware (supports local dev session tokens AND live Supabase Auth JWTs)
async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const userId = getUserIdFromToken(authHeader);

  if (!userId) {
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (bearer) {
      const sbUser = await verifySupabaseJwt(bearer);
      if (sbUser) {
        const db = getDb();
        const existingLocal = db.users[sbUser.id];
        (req as any).user = existingLocal
          ? { ...existingLocal, role: sbUser.role }
          : ({
              id: sbUser.id,
              email: sbUser.email,
              firstName: sbUser.fullName || sbUser.email?.split('@')[0] || 'ئەندامی ڕیسێت',
              ageCategory: '18_24',
              isAdultVerified: false,
              role: sbUser.role,
              goals: [],
              streakDays: 0,
              bestStreak: 0,
              totalCheckins: 0,
              joinedDate: new Date().toISOString().split('T')[0],
              membership: { tier: 'free', autoRenew: false },
              completedChallengeDays: {},
              bookmarks: [],
              onboardingCompleted: true,
              preferences: {
                dailyReminder: true,
                reminderTime: '21:30',
                anonymousInCommunity: true,
                allowAudioReflections: true
              }
            } as UserProfile);
        return next();
      }
    }
    return res.status(401).json({ error: 'تکایە سەرەتا بچۆ ژوورەوە (پێویستی بە ناسنامەیە)' });
  }

  const db = getDb();
  let user = db.users[userId];

  if (!user) {
    if (userId === 'usr_admin' || userId === 'user_admin_demo') {
      user = db.users['user_admin_demo'];
    } else if (userId === 'usr_tester' || userId === 'user_standard_demo') {
      user = db.users['user_standard_demo'];
    } else if (userId === 'usr_pending' || userId === 'user_new_demo') {
      user = db.users['user_new_demo'];
    } else {
      const found = Object.values(db.users).find(u => u.id === userId);
      user = found || db.users['user_admin_demo'];
    }
  }

  if (!user) {
    return res.status(401).json({ error: 'هەژماری بەکارهێنەر نەدۆزرایەوە' });
  }

  (req as any).user = user;
  next();
}

// Admin Auth Middleware
function adminMiddleware(req: Request, res: Response, next: NextFunction) {
  const user = (req as any).user as UserProfile;
  if (!user || user.role !== 'admin') {
    const db = getDb();
    db.auditLogs.unshift({
      id: `warn_${Date.now()}`,
      actionKu: 'هەوڵی چوونەژوورەوەی ڕێگەنەدراو بۆ پانێڵی سەرپەرشتیار',
      adminUsername: 'سیستەمی پاراستن',
      targetKu: user?.firstName || 'نەناسراو',
      timestamp: new Date().toLocaleString('ckb-IQ')
    });
    saveDb();
    return res.status(403).json({ error: 'دەسەڵاتی سەرپەرشتیار پێویستە بۆ ئەم کردارە' });
  }
  next();
}

// --------------------------------------------------------------------------
// AUTH ROUTES
// --------------------------------------------------------------------------

// Official Telegram WebApp initData HMAC verification
app.post('/api/auth/telegram', (req: Request, res: Response) => {
  const { initData } = req.body;
  if (!initData) {
    return res.status(400).json({ error: 'initData پێویستە بۆ ناسینەوە' });
  }

  const result = verifyTelegramInitData(initData);
  if (!result.valid || !result.user) {
    return res.status(401).json({ 
      error: result.error || 'پشتڕاستکردنەوەی تێلێگرام سەرکەوتوو نەبوو',
      isDevDemoRecommended: !isProd
    });
  }

  const tgUser = result.user;
  const db = getDb();
  const userId = `tg_${tgUser.id}`;

  let user = db.users[userId];
  const isAdmin = result.isAdmin || isTelegramAdmin(tgUser.id);

  if (!user) {
    user = {
      id: userId,
      telegramId: tgUser.id,
      username: tgUser.username,
      firstName: tgUser.first_name,
      lastName: tgUser.last_name,
      photoUrl: tgUser.photo_url,
      ageCategory: '18_24',
      isAdultVerified: false,
      role: isAdmin ? 'admin' : 'user',
      goals: ['ڕێکخستنی کات و مۆبایل', 'وەرزش و خەوی تەندروست'],
      streakDays: 0,
      bestStreak: 0,
      totalCheckins: 0,
      joinedDate: new Date().toISOString().split('T')[0],
      membership: {
        tier: 'free'
      },
      currentChallengeId: 'challenge_7_day',
      completedChallengeDays: {},
      bookmarks: [],
      onboardingCompleted: false,
      preferences: {
        dailyReminder: true,
        reminderTime: '21:30',
        anonymousInCommunity: true,
        allowAudioReflections: true
      }
    };
    db.users[userId] = user;
    db.stats.totalMembers += 1;
    saveDb();
  } else if (isAdmin && user.role !== 'admin') {
    user.role = 'admin';
    saveDb();
  }

  const token = createSessionToken(userId);
  return res.json({ token, user });
});

// Explicit Development / Preview Demo Authentication
app.post('/api/auth/demo', (req: Request, res: Response) => {
  if (isProd) {
    return res.status(403).json({ error: 'دۆخی تاقیکاری لە ژینگەی بەرهەمهێناندا لەکارخراوە.' });
  }

  const { demoType } = req.body; // 'admin' | 'user' | 'new'
  const db = getDb();

  let targetId = 'user_standard_demo';
  if (demoType === 'admin') targetId = 'user_admin_demo';
  if (demoType === 'new') targetId = 'user_new_demo';

  const user = db.users[targetId];
  if (!user) {
    return res.status(404).json({ error: 'هەژماری تاقیکاری نەدۆزرایەوە' });
  }

  const token = createSessionToken(targetId);
  return res.json({ token, user, isDemo: true });
});

// Normal User Registration (4 Fields: Full Name, Phone, Email, Password)
app.post('/api/auth/register', (req: Request, res: Response) => {
  const { fullName, phoneNumber, email, password } = req.body;

  if (!fullName || typeof fullName !== 'string' || !fullName.trim()) {
    return res.status(400).json({ error: 'تکایە ناوی تەواوت بنووسە.' });
  }

  const emailCheck = normalizeAndValidateEmail(typeof email === 'string' ? email : '');
  if (!emailCheck.valid) {
    return res.status(400).json({ error: emailCheck.error || 'تکایە ئیمەیڵێکی دروست بنووسە.' });
  }

  const phoneRes = normalizeIraqiPhoneNumber(phoneNumber);
  if (!phoneRes.valid || !phoneRes.normalized) {
    return res.status(400).json({ error: phoneRes.error || 'ژمارەی مۆبایل نادروستە.' });
  }

  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'وشەی نهێنی دەبێت لانیکەم ٨ پیت یان هێما بێت.' });
  }

  const db = getDb();
  const normalizedEmail = emailCheck.normalized;
  const normalizedPhone = phoneRes.normalized;

  // Check duplicate email
  const existingEmailUser = Object.values(db.users).find(u => u.email?.toLowerCase() === normalizedEmail);
  if (existingEmailUser) {
    return res.status(400).json({ error: 'ئەم ئیمەیڵە پێشتر لە پلاتفۆرمەکەدا تۆمارکراوە.' });
  }

  // Check duplicate phone number
  const existingPhoneUser = Object.values(db.users).find(u => u.phoneNumber === normalizedPhone);
  if (existingPhoneUser) {
    return res.status(400).json({ error: 'ئەم ژمارە مۆبایلە پێشتر لە پلاتفۆرمەکەدا تۆمارکراوە.' });
  }

  const userId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const newUser: UserProfile = {
    id: userId,
    email: normalizedEmail,
    phoneNumber: normalizedPhone,
    firstName: fullName.trim(),
    lastName: '',
    username: normalizedEmail.split('@')[0],
    ageCategory: '18_24',
    isAdultVerified: false,
    role: 'user',
    applicationStatus: 'pending',
    paymentStatus: 'unpaid',
    goals: [],
    streakDays: 0,
    bestStreak: 0,
    totalCheckins: 0,
    joinedDate: new Date().toISOString().split('T')[0],
    membership: {
      tier: 'free',
      totalPaidIqd: 0
    },
    completedChallengeDays: {},
    bookmarks: [],
    onboardingCompleted: false,
    preferences: {
      dailyReminder: true,
      reminderTime: '21:30',
      anonymousInCommunity: true,
      allowAudioReflections: true
    }
  };

  db.users[userId] = newUser;
  db.stats.totalMembers += 1;

  db.auditLogs.unshift({
    id: `log_reg_${Date.now()}`,
    actionKu: 'خۆتۆمارکردنی ئەندامی نوێ لە پلاتفۆرم',
    adminUsername: 'سیستەمی ناسنامە',
    targetKu: `${newUser.firstName} (${newUser.phoneNumber})`,
    timestamp: new Date().toLocaleString('ckb-IQ')
  });

  saveDb();

  const token = createSessionToken(userId);
  return res.json({ 
    token, 
    user: newUser,
    messageKu: 'هەژمارەکەت بە سەرکەوتوویی دروستکرا. بەخێربێیت بۆ قۆناغی ناساندن.'
  });
});

// Direct Supabase Confirmed User Registration (uses server-side service role key if configured)
app.post('/api/auth/supabase-register', async (req: Request, res: Response) => {
  const { fullName, phoneNumber, email, password } = req.body || {};

  if (!fullName || typeof fullName !== 'string' || !fullName.trim()) {
    return res.status(400).json({ code: 'invalid_name', error: 'تکایە ناوی تەواوت بنووسە.' });
  }

  const emailCheck = normalizeAndValidateEmail(typeof email === 'string' ? email : '');
  if (!emailCheck.valid) {
    return res.status(400).json({ code: 'invalid_email', error: emailCheck.error || 'تکایە ئیمەیڵێکی دروست بنووسە.' });
  }

  const phoneRes = normalizeIraqiPhoneNumber(phoneNumber);
  if (!phoneRes.valid || !phoneRes.normalized) {
    return res.status(400).json({ code: 'invalid_phone', error: phoneRes.error || 'ژمارەی مۆبایل نادروستە.' });
  }

  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ code: 'weak_password', error: 'وشەی نهێنی دەبێت لانیکەم ٨ پیت یان هێما بێت.' });
  }

  const result = await createConfirmedSupabaseUser({
    email: emailCheck.normalized,
    password,
    fullName: fullName.trim(),
    phoneNumber: phoneRes.normalized
  });

  if (!result.configured) {
    return res.status(501).json({ fallbackToClient: true });
  }

  if (!result.success) {
    const status = result.code === 'email_exists' || result.code === 'duplicate_phone' ? 409 : 400;
    return res.status(status).json({
      code: result.code || 'signup_failed',
      error: result.error || 'هەڵەیەک ڕوویدا لە دروستکردنی هەژمار.'
    });
  }

  return res.status(201).json({
    created: true,
    userId: result.userId
  });
});

// Normal User Login
app.post('/api/auth/login', (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'تکایە ئیمەیڵ و وشەی نهێنی بنووسە.' });
  }

  const db = getDb();
  const normalizedEmail = String(email).trim().toLowerCase();

  const user = Object.values(db.users).find(u => u.email?.toLowerCase() === normalizedEmail);
  if (!user) {
    return res.status(401).json({ error: 'ئیمەیڵ یان وشەی نهێنی نادروستە.' });
  }

  const token = createSessionToken(user.id);
  return res.json({ token, user });
});

// Dedicated Administrator Login (/admin/login)
app.post('/api/auth/admin/login', (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'تکایە ئیمەیڵ و وشەی نهێنی سەرپەرشتیار بنووسە.' });
  }

  const db = getDb();
  const normalizedEmail = String(email).trim().toLowerCase();

  const user = Object.values(db.users).find(u => u.email?.toLowerCase() === normalizedEmail);

  // Strict RBAC check: Account MUST have admin role in database
  if (!user || user.role !== 'admin') {
    db.auditLogs.unshift({
      id: `warn_admin_${Date.now()}`,
      actionKu: 'هەوڵی چوونەژوورەوەی ڕێگەنەدراو بۆ پۆڕتاڵی کارگێڕی',
      adminUsername: 'سیستەمی پاراستن',
      targetKu: normalizedEmail,
      timestamp: new Date().toLocaleString('ckb-IQ')
    });
    saveDb();
    return res.status(403).json({ 
      error: 'دەسەڵاتی سەرپەرشتیار بوونی نییە بۆ ئەم هەژمارە. ئەم پەڕەیە تەنها تایبەتە بە کارگێڕی پلاتفۆرم.' 
    });
  }

  const token = createSessionToken(user.id);

  db.auditLogs.unshift({
    id: `log_admin_login_${Date.now()}`,
    actionKu: 'چوونەژوورەوەی سەرکەوتووانەی سەرپەرشتیار لە ڕێگەی پۆڕتاڵی تایبەت',
    adminUsername: user.firstName,
    targetKu: user.email || user.username || user.id,
    timestamp: new Date().toLocaleString('ckb-IQ')
  });
  saveDb();

  return res.json({ token, user });
});

// --------------------------------------------------------------------------
// USER PROFILE & ACCOUNT MANAGEMENT
// --------------------------------------------------------------------------

app.get('/api/user/me', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  paymentService.enforceUserMembershipValidity(user);
  return res.json({ user });
});

app.put('/api/user/profile', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();
  const { firstName, lastName, goals, preferences, currentChallengeId } = req.body;

  if (firstName && typeof firstName === 'string') user.firstName = firstName.trim();
  if (lastName !== undefined) user.lastName = typeof lastName === 'string' ? lastName.trim() : '';
  if (goals && Array.isArray(goals)) user.goals = goals;

  if (preferences && typeof preferences === 'object') {
    user.preferences = { ...user.preferences, ...preferences };
  }
  if (currentChallengeId !== undefined) {
    user.currentChallengeId = currentChallengeId;
  }

  db.users[user.id] = user;
  saveDb();
  return res.json({ user });
});

app.post('/api/user/age-verify', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();

  // Security rule: Normal users CANNOT self-verify adult status or bypass age restrictions
  if (user.role !== 'admin') {
    return res.status(403).json({
      error: 'پشتڕاستکردنەوەی تەمەنی سەروو ١٨ ساڵ تەنها لەلایەن سەرپەرشتیارەوە دەکرێت و ناتوانرێت بە شێوەی خۆکار ئەنجام بدرێت.'
    });
  }

  // Guard against underage verification
  if (user.ageCategory === 'under_18') {
    return res.status(400).json({ 
      error: 'بۆ بەکارهێنەرانی خوار تەمەنی ١٨ ساڵ، بەشی ناوەڕۆکی پێگەیشتووان ناچالاک دەمێنێتەوە بۆ پاراستنی سەلامەتی.' 
    });
  }

  user.isAdultVerified = true;
  db.users[user.id] = user;
  
  db.auditLogs.unshift({
    id: `log_${Date.now()}`,
    actionKu: 'پشتڕاستکردنەوەی تەمەنی پێگەیشتوو لەلایەن سەرپەرشتیارەوە',
    adminUsername: user.username || user.firstName,
    targetKu: `${user.firstName} (${user.id})`,
    timestamp: new Date().toLocaleString('ckb-IQ')
  });

  saveDb();
  return res.json({ user, message: 'پشتڕاستکردنەوەی تەمەن بە سەرکەوتوویی ئەنجامدرا' });
});

// Mandatory Password Change for Users Flagged with mustChangePassword
app.post('/api/user/change-mandatory-password', authMiddleware, async (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const { newPassword } = req.body;
  const db = getDb();

  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
    return res.status(400).json({ error: 'وشەی نهێنی نوێ دەبێت لانیکەم ٨ پیت یان ژمارە بێت.' });
  }

  // 1. Update in Supabase Auth Admin if available
  const updateResult = await updateSupabaseUserPassword(user.id, newPassword, false);
  if (!updateResult.success && updateResult.error) {
    return res.status(500).json({ error: `هەڵە لە تۆمارکردنی وشەی نهێنی نوێ: ${updateResult.error}` });
  }

  // 2. Clear mustChangePassword flag
  user.mustChangePassword = false;
  db.users[user.id] = user;

  // 3. Security audit log WITHOUT storing password
  db.auditLogs.unshift({
    id: `log_usr_pwd_${Date.now()}`,
    actionKu: 'گۆڕینی سەرکەوتووانەی وشەی نهێنی لەلایەن خودی بەکارهێنەرەوە',
    adminUsername: 'سیستەمی ناسنامە',
    targetKu: `${user.firstName} (${user.email || user.id})`,
    timestamp: new Date().toLocaleString('ckb-IQ')
  });

  saveDb();

  return res.json({ 
    success: true, 
    user, 
    messageKu: 'وشەی نهێنی نوێت بە سەرکەوتوویی تۆمارکرا.' 
  });
});

// Save Personal Onboarding Questionnaire (One-Time Execution per User)
app.post('/api/user/onboarding', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();

  // Enforce one-time completion
  if (user.onboardingCompleted) {
    return res.status(400).json({ 
      error: 'ڕاپرسی پێشینە پێشتر بۆ ئەم هەژمارە تەواوکراوە و ناتوانرێت دووبارە بکرێتەوە.' 
    });
  }

  const { 
    primaryGoalKu,
    screenTimeHoursKu,
    contentCategoryKu,
    sleepImpactLevelKu,
    desiredSupportKu,
    commitmentLevelKu,
    primaryReason, 
    difficultMoments, 
    lifeInterference, 
    desiredImprovement, 
    thirtyDayGoals, 
    supportPreference 
  } = req.body;

  const goal = primaryGoalKu || primaryReason;
  const screen = screenTimeHoursKu || difficultMoments;
  const content = contentCategoryKu || lifeInterference;
  const sleep = sleepImpactLevelKu || desiredImprovement;
  const support = Array.isArray(desiredSupportKu) ? desiredSupportKu : (Array.isArray(thirtyDayGoals) ? thirtyDayGoals : ['پشکنینی ڕۆژانە']);
  const commitment = commitmentLevelKu || supportPreference || 'ئامادەم بە تەواوی';

  if (!goal || !screen || !content || !sleep) {
    return res.status(400).json({ error: 'تکایە وەڵامی هەموو پرسیارەکانی ڕاپرسییەکە بدەرەوە.' });
  }

  const responseRecord: OnboardingResponse = {
    id: `onb_${user.id}`,
    userId: user.id,
    primaryGoalKu: String(goal).trim(),
    screenTimeHoursKu: String(screen).trim(),
    contentCategoryKu: String(content).trim(),
    sleepImpactLevelKu: String(sleep).trim(),
    desiredSupportKu: support,
    commitmentLevelKu: String(commitment).trim(),
    primaryReason: String(goal).trim(),
    difficultMoments: String(screen).trim(),
    lifeInterference: String(content).trim(),
    desiredImprovement: String(sleep).trim(),
    thirtyDayGoals: support,
    supportPreference: String(commitment).trim(),
    completedAt: new Date().toISOString()
  };

  if (!Array.isArray(db.onboardingResponses)) {
    db.onboardingResponses = [];
  }

  const existingIdx = db.onboardingResponses.findIndex(r => r.userId === user.id);
  if (existingIdx >= 0) {
    db.onboardingResponses[existingIdx] = responseRecord;
  } else {
    db.onboardingResponses.push(responseRecord);
  }

  user.onboardingCompleted = true;
  user.onboardingCompletedAt = responseRecord.completedAt;
  user.goals = support;

  db.users[user.id] = user;

  db.auditLogs.unshift({
    id: `log_onb_${Date.now()}`,
    actionKu: 'تەواوکردنی ڕاپرسی پێشینەی سەرەتا لەلایەن ئەندامەوە',
    adminUsername: 'سیستەمی ناساندن',
    targetKu: `${user.firstName} (${user.id})`,
    timestamp: new Date().toLocaleString('ckb-IQ')
  });

  saveDb();

  return res.json({ 
    success: true, 
    user, 
    response: responseRecord,
    messageKu: 'ڕاپرسی پێشینە بە سەرکەوتوویی تۆمارکرا.' 
  });
});

// View user's own saved onboarding questionnaire response (Private)
app.get('/api/user/onboarding', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();

  const response = Array.isArray(db.onboardingResponses) 
    ? db.onboardingResponses.find(r => r.userId === user.id) || null
    : null;

  return res.json({ response });
});

// Daily Check-ins
app.get('/api/user/checkins', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();
  const userCheckins = db.checkins.filter(c => c.userId === user.id);
  return res.json({ checkins: userCheckins });
});

app.post('/api/user/checkin', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();
  const { 
    mood, cleanDay, urgeIntensity, completedHabits, reflection, date,
    moodScore, energyScore, focusScore, sleepScore, controlScore, notes
  } = req.body;

  const checkinDate = date || new Date().toISOString().split('T')[0];
  const existingIndex = db.checkins.findIndex(c => c.userId === user.id && c.date === checkinDate);

  const mScore = Math.max(1, Math.min(5, Number(moodScore) || 3));
  const eScore = Math.max(1, Math.min(5, Number(energyScore) || 3));
  const fScore = Math.max(1, Math.min(5, Number(focusScore) || 3));
  const sScore = Math.max(1, Math.min(5, Number(sleepScore) || 3));
  const cScore = Math.max(1, Math.min(5, Number(controlScore) || 3));
  const isClean = cleanDay !== undefined ? Boolean(cleanDay) : cScore >= 3;

  const checkinRecord: DailyCheckIn = {
    id: existingIndex >= 0 ? db.checkins[existingIndex].id : `chk_${Date.now()}`,
    userId: user.id,
    date: checkinDate,
    mood: mood || 'good',
    moodScore: mScore,
    energyScore: eScore,
    focusScore: fScore,
    sleepScore: sScore,
    controlScore: cScore,
    cleanDay: isClean,
    urgeIntensity: Math.min(10, Math.max(0, Number(urgeIntensity || (10 - cScore * 2)))),
    completedHabits: Array.isArray(completedHabits) ? completedHabits : [],
    reflection: reflection ? String(reflection).trim() : '',
    notes: notes ? String(notes).trim() : (reflection ? String(reflection).trim() : ''),
    createdAt: existingIndex >= 0 ? db.checkins[existingIndex].createdAt : new Date().toISOString()
  };

  if (existingIndex >= 0) {
    db.checkins[existingIndex] = checkinRecord;
  } else {
    db.checkins.push(checkinRecord);
    user.totalCheckins += 1;

    // Streak calculation with non-shaming philosophy
    if (cleanDay) {
      user.streakDays += 1;
      if (user.streakDays > user.bestStreak) {
        user.bestStreak = user.streakDays;
      }
    } else {
      user.streakDays = 0;
    }
  }

  user.lastCheckinDate = checkinDate;
  db.users[user.id] = user;
  db.stats.checkinsThisWeek += 1;
  saveDb();

  return res.json({ checkin: checkinRecord, user });
});

// --------------------------------------------------------------------------
// BODY & MIND WELLBEING ASSESSMENTS (STRICT USER PRIVACY)
// --------------------------------------------------------------------------

app.get('/api/user/assessments', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();
  const bodyAssessments = (db.bodyAssessments || []).filter(b => b.userId === user.id);
  const mindAssessments = (db.mindAssessments || []).filter(m => m.userId === user.id);
  return res.json({ bodyAssessments, mindAssessments });
});

app.post('/api/user/assessments/body', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();
  if (!Array.isArray(db.bodyAssessments)) db.bodyAssessments = [];

  const { id, date, sleepQuality, dailyEnergy, physicalActivity, generalWellbeing, routineQuality, notes } = req.body;
  const assessmentDate = date || new Date().toISOString().split('T')[0];

  let record: any = null;
  if (id) {
    const existingIndex = db.bodyAssessments.findIndex(b => b.id === id && b.userId === user.id);
    if (existingIndex >= 0) {
      db.bodyAssessments[existingIndex] = {
        ...db.bodyAssessments[existingIndex],
        date: assessmentDate,
        sleepQuality: Number(sleepQuality) || 3,
        dailyEnergy: Number(dailyEnergy) || 3,
        physicalActivity: Number(physicalActivity) || 3,
        generalWellbeing: Number(generalWellbeing) || 3,
        routineQuality: Number(routineQuality) || 3,
        notes: notes ? String(notes).trim() : ''
      };
      record = db.bodyAssessments[existingIndex];
    }
  }

  if (!record) {
    record = {
      id: `body_${Date.now()}`,
      userId: user.id,
      date: assessmentDate,
      sleepQuality: Number(sleepQuality) || 3,
      dailyEnergy: Number(dailyEnergy) || 3,
      physicalActivity: Number(physicalActivity) || 3,
      generalWellbeing: Number(generalWellbeing) || 3,
      routineQuality: Number(routineQuality) || 3,
      notes: notes ? String(notes).trim() : '',
      createdAt: new Date().toISOString()
    };
    db.bodyAssessments.push(record);
  }

  saveDb();
  return res.json({ assessment: record });
});

app.post('/api/user/assessments/mind', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();
  if (!Array.isArray(db.mindAssessments)) db.mindAssessments = [];

  const { id, date, focusScore, moodScore, stressLevel, emotionalBalance, urgeManagement, selfControl, productivity, notes } = req.body;
  const assessmentDate = date || new Date().toISOString().split('T')[0];

  let record: any = null;
  if (id) {
    const existingIndex = db.mindAssessments.findIndex(m => m.id === id && m.userId === user.id);
    if (existingIndex >= 0) {
      db.mindAssessments[existingIndex] = {
        ...db.mindAssessments[existingIndex],
        date: assessmentDate,
        focusScore: Number(focusScore) || 3,
        moodScore: Number(moodScore) || 3,
        stressLevel: Number(stressLevel) || 3,
        emotionalBalance: Number(emotionalBalance) || 3,
        urgeManagement: Number(urgeManagement) || 3,
        selfControl: Number(selfControl) || 3,
        productivity: Number(productivity) || 3,
        notes: notes ? String(notes).trim() : ''
      };
      record = db.mindAssessments[existingIndex];
    }
  }

  if (!record) {
    record = {
      id: `mind_${Date.now()}`,
      userId: user.id,
      date: assessmentDate,
      focusScore: Number(focusScore) || 3,
      moodScore: Number(moodScore) || 3,
      stressLevel: Number(stressLevel) || 3,
      emotionalBalance: Number(emotionalBalance) || 3,
      urgeManagement: Number(urgeManagement) || 3,
      selfControl: Number(selfControl) || 3,
      productivity: Number(productivity) || 3,
      notes: notes ? String(notes).trim() : '',
      createdAt: new Date().toISOString()
    };
    db.mindAssessments.push(record);
  }

  saveDb();
  return res.json({ assessment: record });
});

app.delete('/api/user/assessments/:type/:id', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const { type, id } = req.params;
  const db = getDb();

  if (type === 'body') {
    if (Array.isArray(db.bodyAssessments)) {
      db.bodyAssessments = db.bodyAssessments.filter(b => !(b.id === id && b.userId === user.id));
    }
  } else if (type === 'mind') {
    if (Array.isArray(db.mindAssessments)) {
      db.mindAssessments = db.mindAssessments.filter(m => !(m.id === id && m.userId === user.id));
    }
  }

  saveDb();
  return res.json({ success: true, message: 'تۆمارەکە سڕایەوە' });
});

// Data Export & Deletion
app.post('/api/user/export-data', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();
  
  // Minimize sensitive internals
  const sanitizedUser = { ...user };
  delete (sanitizedUser as any).photoUrl;

  const checkins = db.checkins.filter(c => c.userId === user.id);
  const posts = db.community.filter(p => p.authorId === user.id);
  const bodyAssessments = (db.bodyAssessments || []).filter(b => b.userId === user.id);
  const mindAssessments = (db.mindAssessments || []).filter(m => m.userId === user.id);

  return res.json({
    platform: 'KURD RESET',
    exportDate: new Date().toISOString(),
    profile: sanitizedUser,
    checkins,
    posts,
    bodyAssessments,
    mindAssessments
  });
});

app.post('/api/user/delete-account', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();

  // Invalidate all active sessions for this user
  revokeUserSessions(user.id);

  // Remove all related checkins
  db.checkins = db.checkins.filter(c => c.userId !== user.id);
  
  // Remove user assessments
  if (Array.isArray(db.bodyAssessments)) {
    db.bodyAssessments = db.bodyAssessments.filter(b => b.userId !== user.id);
  }
  if (Array.isArray(db.mindAssessments)) {
    db.mindAssessments = db.mindAssessments.filter(m => m.userId !== user.id);
  }

  // Remove user's community posts
  db.community = db.community.filter(p => p.authorId !== user.id);

  // Clean user replies from other posts
  db.community.forEach(post => {
    if (post.replies) {
      post.replies = post.replies.filter(r => (r as any).authorId !== user.id);
    }
  });

  // Remove reports filed by user
  db.reports = db.reports.filter(r => r.reportedBy !== user.id);

  // Remove user record
  delete db.users[user.id];
  db.stats.totalMembers = Math.max(0, db.stats.totalMembers - 1);

  saveDb();
  return res.json({ success: true, message: 'هەژمارەکەت و تەواوی داتاکانت بە سەرکەوتوویی سڕانەوە.' });
});

// --------------------------------------------------------------------------
// CHALLENGES ROUTES
// --------------------------------------------------------------------------

app.get('/api/challenges', (req: Request, res: Response) => {
  const db = getDb();
  return res.json({ challenges: db.challenges });
});

app.post('/api/challenges/:id/enroll', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const challengeId = req.params.id;
  const db = getDb();

  const challenge = db.challenges.find(c => c.id === challengeId);
  if (!challenge) {
    return res.status(404).json({ error: 'بەرنامەکە نەدۆزرایەوە' });
  }

  // Adult verification guard
  if (challenge.isAgeGated && !user.isAdultVerified) {
    return res.status(403).json({ error: 'ئەم بەرنامەیە پێویستی بە پشتڕاستکردنەوەی تەمەنی سەروو ١٨ ساڵ هەیە' });
  }

  user.currentChallengeId = challengeId;
  if (!user.completedChallengeDays[challengeId]) {
    user.completedChallengeDays[challengeId] = [];
  }

  challenge.enrolledCount = (challenge.enrolledCount || 0) + 1;
  db.users[user.id] = user;
  saveDb();

  return res.json({ user, challenge });
});

app.post('/api/challenges/:id/complete-day', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const challengeId = req.params.id;
  const { dayNumber } = req.body;
  const db = getDb();

  const challenge = db.challenges.find(c => c.id === challengeId);
  if (!challenge) {
    return res.status(404).json({ error: 'بەرنامەکە نەدۆزرایەوە' });
  }

  // Strict adult verification check
  if (challenge.isAgeGated && !user.isAdultVerified) {
    return res.status(403).json({ error: 'تکایە سەرەتا تەمەنت پشتڕاست بکەرەوە بۆ دەستگەیشتن بەم بەرنامەیە.' });
  }

  if (!user.completedChallengeDays[challengeId]) {
    user.completedChallengeDays[challengeId] = [];
  }

  const completed = user.completedChallengeDays[challengeId];
  if (!completed.includes(dayNumber)) {
    completed.push(dayNumber);
    completed.sort((a, b) => a - b);
  }

  if (completed.length >= challenge.durationDays) {
    db.stats.completedChallengesCount += 1;
  }

  db.users[user.id] = user;
  saveDb();

  return res.json({ user, completedDays: completed });
});

// --------------------------------------------------------------------------
// ACADEMY ROUTES (WITH AGE-GATING PROTECTION)
// --------------------------------------------------------------------------

app.get('/api/academy', (req: Request, res: Response) => {
  const db = getDb();
  const caller = optionalUser(req);
  const isAdultVerified = caller?.isAdultVerified ?? false;

  // Protect sensitive materials: redact contentKu for age-gated articles if caller is unverified
  const sanitizedArticles: AcademyArticle[] = db.academy.map(art => {
    if (art.isAgeGated && !isAdultVerified) {
      return {
        ...art,
        contentKu: [
          'ئەم بابەتە تایبەتە بە ئەندامانی پێگەیشتووی سەروو ١٨ ساڵ. تکایە لە بەشی هەژمار تەمەنت پشتڕاست بکەرەوە تا تەواوی بابەتەکەت بۆ بکرێتەوە.'
        ],
        keyTakeawayKu: 'دەستگەیشتن بە ناوەڕۆکی تەواو پێویستی بە دڵنیابوونەوەی تەمەنی سەروو ١٨ ساڵ هەیە.',
        audioDurationMinutes: undefined
      };
    }
    return art;
  });

  return res.json({ articles: sanitizedArticles });
});

app.post('/api/academy/:id/bookmark', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const articleId = req.params.id;
  const db = getDb();

  if (!user.bookmarks) user.bookmarks = [];

  const index = user.bookmarks.indexOf(articleId);
  if (index >= 0) {
    user.bookmarks.splice(index, 1);
  } else {
    user.bookmarks.push(articleId);
  }

  db.users[user.id] = user;
  saveDb();

  return res.json({ bookmarks: user.bookmarks });
});

// --------------------------------------------------------------------------
// COMMUNITY ROUTES (WITH STRICT AGE ISOLATION)
// --------------------------------------------------------------------------

app.get('/api/community', (req: Request, res: Response) => {
  const db = getDb();
  const caller = optionalUser(req);
  const isAdultVerified = caller?.isAdultVerified ?? false;

  // Strict isolation: Unverified or underage users NEVER receive adult-section posts
  const publicPosts = db.community.filter(p => {
    if (p.isFlagged) return false;
    if (p.isAdultSection && !isAdultVerified) return false;
    return true;
  });

  return res.json({ posts: publicPosts });
});

app.post('/api/community', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const db = getDb();
  const { contentKu, category, isAdultSection } = req.body;

  if (!contentKu || contentKu.trim().length < 5) {
    return res.status(400).json({ error: 'تکایە ناوەڕۆکێکی دروست بنووسە (کەمترین ٥ پیت)' });
  }

  // Adult section restriction
  if (isAdultSection && !user.isAdultVerified) {
    return res.status(403).json({ error: 'بەشی گفتوگۆی پێگەیشتووان پێویستی بە دڵنیابوونەوەی تەمەن هەیە' });
  }

  const categoryLabels: Record<string, string> = {
    celebration: 'سەرکەوتنی گەورە',
    reflection: 'تێڕامان و ئەزموون',
    question: 'پرسیار و گفتوگۆ',
    encouragement: 'هاندانی هاوڕێیان'
  };

  const authorAlias = user.preferences.anonymousInCommunity 
    ? `هاوڕێی ڕیسێت #${user.id.slice(-4)}`
    : `${user.firstName}${user.lastName ? ' ' + user.lastName[0] + '.' : ''}`;

  const newPost: CommunityPost = {
    id: `post_${Date.now()}`,
    authorId: user.id,
    authorAlias,
    authorTier: user.membership.tier,
    isStaff: user.role === 'admin' || user.role === 'moderator',
    category: category || 'reflection',
    categoryKu: categoryLabels[category] || 'تێڕامان',
    contentKu: contentKu.trim(),
    streakDayAtPost: user.streakDays,
    likesCount: 0,
    hasLiked: false,
    replies: [],
    createdAt: new Date().toISOString().split('T')[0],
    isAdultSection: Boolean(isAdultSection)
  };

  db.community.unshift(newPost);
  saveDb();

  return res.json({ post: newPost });
});

app.post('/api/community/:id/like', authMiddleware, (req: Request, res: Response) => {
  const post = getDb().community.find(p => p.id === req.params.id);
  if (!post) {
    return res.status(404).json({ error: 'پۆستەکە نەدۆزرایەوە' });
  }

  post.hasLiked = !post.hasLiked;
  post.likesCount += post.hasLiked ? 1 : -1;
  saveDb();

  return res.json({ post });
});

app.post('/api/community/:id/reply', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const { contentKu } = req.body;
  if (!contentKu || !contentKu.trim()) {
    return res.status(400).json({ error: 'تکایە وەڵامەکەت بنووسە' });
  }

  const db = getDb();
  const post = db.community.find(p => p.id === req.params.id);
  if (!post) {
    return res.status(404).json({ error: 'پۆستەکە نەدۆزرایەوە' });
  }

  if (post.isAdultSection && !user.isAdultVerified) {
    return res.status(403).json({ error: 'پێویستە تەمەنت پشتڕاستکرابێتەوە بۆ وەڵامدانەوە لەم بەشەدا' });
  }

  const reply: CommunityReply = {
    id: `rep_${Date.now()}`,
    authorAlias: user.preferences.anonymousInCommunity 
      ? `هاوڕێی ڕیسێت #${user.id.slice(-4)}`
      : user.firstName,
    contentKu: contentKu.trim(),
    createdAt: new Date().toISOString().split('T')[0],
    isStaff: user.role === 'admin'
  };

  post.replies.push(reply);
  saveDb();

  return res.json({ reply, post });
});

app.post('/api/community/:id/report', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const { reasonKu } = req.body;
  const db = getDb();

  const post = db.community.find(p => p.id === req.params.id);
  if (!post) {
    return res.status(404).json({ error: 'پۆستەکە نەدۆزرایەوە' });
  }

  const report: ReportItem = {
    id: `rep_${Date.now()}`,
    postId: post.id,
    reportedBy: user.id,
    reasonKu: reasonKu ? String(reasonKu).trim() : 'پێشێلکردنی ڕێساکانی کۆمەڵگا',
    createdAt: new Date().toISOString().split('T')[0],
    status: 'pending'
  };

  db.reports.push(report);
  db.stats.openReportsCount += 1;
  post.reportCount = (post.reportCount || 0) + 1;
  saveDb();

  return res.json({ success: true, message: 'ڕاپۆرتەکەت گەیشتە سەرپەرشتیاران بۆ پێداچوونەوە.' });
});

// --------------------------------------------------------------------------
// IRAQI LOCAL PAYMENT GATEWAYS ARCHITECTURE (FIB & FASTPAY) - CURRENCY: IQD
// --------------------------------------------------------------------------

// 1. Get Membership Plans (Configurable from database)
app.get('/api/payments/plans', (_req: Request, res: Response) => {
  const plans = paymentService.getPlans();
  return res.json({ plans });
});

// 2. Get Gateway Provider Status (checks if sandbox/production credentials configured)
app.get('/api/payments/status/all', (_req: Request, res: Response) => {
  const statuses = paymentService.getProviderStatuses();
  return res.json(statuses);
});

// 3. Initiate Payment (Server-side authenticated, prevents client secret exposure)
app.post('/api/payments/initiate', authMiddleware, async (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const { planId, provider } = req.body;

  if (!planId || !provider) {
    return res.status(400).json({ error: 'دیاریکردنی جۆری پلان و دەروازەی پارەدان پێویستە.' });
  }

  if (provider !== 'fib' && provider !== 'fastpay') {
    return res.status(400).json({ error: 'تەنها دەروازەکانی FIB و FastPay پەسەندکراون.' });
  }

  const appBaseUrl = `${req.protocol}://${req.get('host')}`;

  try {
    const result = await paymentService.initiateCheckout(user, planId, provider, appBaseUrl);
    return res.json(result);
  } catch (err: any) {
    console.error('Error initiating Iraqi payment:', err);
    return res.status(500).json({ error: err.message || 'هەڵەیەک ڕوویدا لە دەستپێکردنی پارەدان.' });
  }
});

// 4. Verify Payment Status (Server-authoritative status check & Premium activation)
app.post('/api/payments/verify/:orderId', authMiddleware, async (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const orderId = req.params.orderId;

  try {
    const result = await paymentService.verifyAndActivatePayment(orderId, user.id);
    return res.json(result);
  } catch (err: any) {
    console.error('Error verifying payment:', err);
    return res.status(400).json({ error: err.message || 'هەڵە لە پشکنینی دۆخی پارەدان.' });
  }
});

// 5. User Payment History
app.get('/api/payments/history', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as UserProfile;
  const records = paymentService.getUserHistory(user.id);
  return res.json({ records });
});

// 6. FIB Status Callback Webhook
app.post('/api/payments/fib/callback', async (req: Request, res: Response) => {
  const { paymentId, status } = req.body || {};
  if (!paymentId) {
    return res.status(400).json({ error: 'Missing paymentId in callback' });
  }

  try {
    const db = getDb();
    const record = (db.paymentRecords || []).find(r => r.externalReferenceId === paymentId || r.id === paymentId);
    if (record) {
      await paymentService.verifyAndActivatePayment(record.id);
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('FIB Callback error:', err);
    return res.status(500).json({ error: 'Internal callback processing error' });
  }
});

// 7. FastPay IPN Webhook
app.post('/api/payments/fastpay/ipn', async (req: Request, res: Response) => {
  const { order_id, status } = req.body || {};
  if (!order_id) {
    return res.status(400).json({ error: 'Missing order_id in FastPay IPN' });
  }

  try {
    const db = getDb();
    const record = (db.paymentRecords || []).find(r => r.id === order_id);
    if (record) {
      await paymentService.verifyAndActivatePayment(record.id);
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('FastPay IPN error:', err);
    return res.status(500).json({ error: 'Internal IPN processing error' });
  }
});

// 8. Admin Payment Management Endpoints
app.get('/api/admin/payments', authMiddleware, adminMiddleware, (_req: Request, res: Response) => {
  const records = paymentService.getAllRecords();
  const subscriptions = paymentService.getSubscriptions();
  const plans = paymentService.getPlans();
  const db = getDb();
  return res.json({
    records,
    subscriptions,
    plans,
    totalRevenueIqd: db.stats.totalRevenueIqd || 0
  });
});

app.put('/api/admin/plans/:id', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const admin = (req as any).user as UserProfile;
  const planId = req.params.id;
  const { priceIqd } = req.body;

  try {
    const updatedPlan = paymentService.updatePlanPrice(planId, Number(priceIqd), admin.username || admin.id);
    return res.json({ success: true, plan: updatedPlan });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

app.put('/api/admin/subscriptions/:userId', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const admin = (req as any).user as UserProfile;
  const userId = req.params.userId;
  const { action, startDate, durationDays, validUntil } = req.body; // 'active' | 'suspended' | 'cancelled'

  if (!['active', 'suspended', 'cancelled'].includes(action)) {
    return res.status(400).json({ error: 'کرداری نادروست' });
  }

  try {
    const sub = paymentService.updateSubscriptionStatus(
      userId,
      action as any,
      admin.username || admin.id,
      { startDate, durationDays, validUntil }
    );
    if (!sub) {
      return res.status(404).json({ error: 'بەشداریکردن نەدۆزرایەوە' });
    }

    return res.json({ success: true, subscription: sub });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'هەڵە لە نوێکردنەوەی ئەندامێتی' });
  }
});

app.put('/api/admin/subscriptions/:userId/duration', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const admin = (req as any).user as UserProfile;
  const targetUserId = req.params.userId;
  const { startDate, durationDays, validUntil, reason } = req.body || {};

  try {
    const result = paymentService.approveMembershipWithDuration(
      targetUserId,
      { action: 'extend', startDate, durationDays, validUntil, reason },
      admin.username || admin.firstName || admin.id
    );
    return res.json({
      success: true,
      user: result.user,
      subscription: result.subscription,
      messageKu: 'ماوەی ئەندامێتی بە سەرکەوتوویی نوێکرایەوە.'
    });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'هەڵە لە دیاریکردنی ماوەی ئەندامێتی.' });
  }
});

// --------------------------------------------------------------------------
// ADMIN DASHBOARD ROUTES
// --------------------------------------------------------------------------

app.get('/api/admin/stats', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const db = getDb();
  return res.json({
    stats: db.stats,
    usersCount: Object.keys(db.users).length,
    activeCheckinsToday: db.checkins.filter(c => c.date === new Date().toISOString().split('T')[0]).length
  });
});

app.get('/api/admin/users', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const db = getDb();
  const userList = Object.values(db.users).map(u => ({
    id: u.id,
    telegramId: u.telegramId,
    email: u.email,
    phoneNumber: u.phoneNumber || '',
    username: u.username,
    firstName: u.firstName,
    lastName: u.lastName,
    fullName: `${u.firstName} ${u.lastName || ''}`.trim(),
    ageCategory: u.ageCategory,
    isAdultVerified: u.isAdultVerified,
    role: u.role,
    applicationStatus: u.applicationStatus || (u.role === 'admin' ? 'approved' : 'pending'),
    paymentStatus: u.paymentStatus || (u.membership?.tier === 'premium' ? 'paid' : 'unpaid'),
    onboardingCompleted: Boolean(u.onboardingCompleted),
    onboardingCompletedAt: u.onboardingCompletedAt || null,
    streakDays: u.streakDays,
    totalCheckins: u.totalCheckins,
    membershipTier: u.membership?.tier || 'free',
    joinedDate: u.joinedDate,
    mustChangePassword: Boolean(u.mustChangePassword)
  }));
  return res.json({ users: userList });
});

// Dedicated Applicants Section (داواکارییەکانی ئەندامبوون)
app.get('/api/admin/applicants', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const db = getDb();
  const subs = db.subscriptions || [];
  const applicants: MembershipApplicant[] = Object.values(db.users).map(u => {
    const sub = subs.find(s => s.userId === u.id);
    return {
      id: u.id,
      userId: u.id,
      fullName: `${u.firstName} ${u.lastName || ''}`.trim(),
      phoneNumber: u.phoneNumber || '',
      email: u.email || '',
      joinedDate: u.joinedDate,
      onboardingCompleted: Boolean(u.onboardingCompleted),
      onboardingCompletedAt: u.onboardingCompletedAt,
      paymentStatus: u.paymentStatus || (u.membership?.tier === 'premium' ? 'paid' : 'unpaid'),
      applicationStatus: u.applicationStatus || (u.role === 'admin' ? 'approved' : 'pending'),
      role: u.role,
      streakDays: u.streakDays,
      mustChangePassword: Boolean(u.mustChangePassword),
      membershipStartDate: u.membership?.startDate || sub?.startDate,
      membershipValidUntil: u.membership?.validUntil || sub?.validUntil,
      membershipDurationDays: u.membership?.durationDays ?? sub?.durationDays ?? undefined,
      subscriptionStatus: u.membership?.subscriptionStatus || sub?.status
    };
  });
  return res.json({ applicants });
});

// Update Applicant Status (Approve with explicit duration / Restore / Reject / Suspend)
app.post('/api/admin/applicants/:id/status', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const currentAdmin = (req as any).user as UserProfile;
  const targetUserId = req.params.id;
  const { status, reason, startDate, durationDays, validUntil, markPaidManual, paymentNote } = req.body || {}; // 'approved' | 'restored' | 'rejected' | 'suspended'
  const db = getDb();

  let targetUser = db.users[targetUserId];
  if (!targetUser) {
    const found = Object.values(db.users).find(u => u.id === targetUserId);
    if (found) targetUser = found;
  }

  if (!targetUser) {
    return res.status(404).json({ error: 'داواکار نەدۆزرایەوە.' });
  }

  if (!['approved', 'restored', 'rejected', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'دۆخی دیاریکراو نادروستە.' });
  }

  const actionMap: Record<'approved' | 'restored' | 'rejected' | 'suspended', 'approve' | 'restore' | 'reject' | 'suspend'> = {
    approved: 'approve',
    restored: 'restore',
    rejected: 'reject',
    suspended: 'suspend'
  };

  try {
    const result = paymentService.approveMembershipWithDuration(
      targetUser.id,
      {
        action: actionMap[status as 'approved' | 'restored' | 'rejected' | 'suspended'],
        startDate,
        durationDays: durationDays !== undefined ? Number(durationDays) : undefined,
        validUntil,
        reason,
        markPaidManual: Boolean(markPaidManual),
        paymentNote
      },
      currentAdmin.username || currentAdmin.firstName
    );

    return res.json({
      success: true,
      user: result.user,
      subscription: result.subscription,
      messageKu: `دۆخی ئەندام بە سەرکەوتوویی گۆڕدرا بۆ: ${status}`
    });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'هەڵە لە نوێکردنەوەی دۆخی داواکاری.' });
  }
});

// Process Refund for Rejected / Paid Applicant
app.post('/api/admin/applicants/:id/refund', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const currentAdmin = (req as any).user as UserProfile;
  const targetUserId = req.params.id;
  const { action, refundReference, reason } = req.body || {};

  try {
    const refundAction = action === 'mark_refund_required' ? 'mark_refund_required' : 'mark_refunded';
    const result = paymentService.processRefundStatus(
      targetUserId,
      refundAction,
      currentAdmin.username || currentAdmin.firstName,
      refundReference,
      reason
    );

    return res.json({
      success: true,
      user: result.user,
      paymentRecord: result.paymentRecord,
      messageKu: refundAction === 'mark_refunded'
        ? 'گەڕاندنەوەی پارە تۆمارکرا و دۆخی پارەدان بوو بە Refunded.'
        : 'دۆخی پارەدان بوو بە Refund Required.'
    });
  } catch (err: any) {
    const statusCode = String(err.message || '').includes('نەدۆزرایەوە') ? 404 : 400;
    return res.status(statusCode).json({ error: err.message || 'هەڵە لە پرۆسەی گەڕاندنەوەی پارە.' });
  }
});

// Admin Password Recovery Endpoint (Zero-knowledge: Admins NEVER read existing passwords)
app.post('/api/admin/users/:id/reset-password', authMiddleware, adminMiddleware, async (req: Request, res: Response) => {
  const currentAdmin = (req as any).user as UserProfile;
  const targetUserId = req.params.id;
  const { confirmVerification } = req.body;
  const db = getDb();

  let targetUser = db.users[targetUserId];
  if (!targetUser) {
    const found = Object.values(db.users).find(u => u.id === targetUserId);
    if (found) targetUser = found;
  }

  if (!targetUser) {
    return res.status(404).json({ error: 'بەکارهێنەری داواکراو نەدۆزرایەوە.' });
  }

  // 1. Mandatory Identity Verification confirmation
  if (!confirmVerification) {
    return res.status(400).json({ 
      error: 'پێویستە سەرپەرشتیار پێشینەی ناسنامەی بەکارهێنەر بە شێوازی دەستی پشتڕاست بکاتەوە پێش ڕیسێتکردن.' 
    });
  }

  // 2. Server-side Rate Limiting (Max 3 resets per 15 minutes per user)
  const rateLimitStatus = checkResetRateLimit(targetUserId);
  if (!rateLimitStatus.allowed) {
    return res.status(429).json({ 
      error: `ڕێژەی ڕیسێتکردن بۆ ئەم هەژمارە تێپەڕیوە. تکایە پاش ${rateLimitStatus.retryAfterMinutes || 15} خولەک هەوڵبدەرەوە.` 
    });
  }
  recordResetAttempt(targetUserId);

  // 3. Generate strong random temporary password
  const tempPassword = generateSecureTemporaryPassword();

  // 4. Update in Supabase Auth via Admin API (service role)
  const updateResult = await updateSupabaseUserPassword(targetUser.id, tempPassword, true);
  if (!updateResult.success && updateResult.error) {
    return res.status(500).json({ 
      error: `هەڵە لە نوێکردنەوەی وشەی نهێنی لە سێرڤەر: ${updateResult.error}` 
    });
  }

  // 5. Flag user with mustChangePassword
  targetUser.mustChangePassword = true;
  db.users[targetUser.id] = targetUser;

  // 6. Security Audit Log (WITHOUT recording password)
  db.auditLogs.unshift({
    id: `log_admin_pwd_${Date.now()}`,
    actionKu: 'ڕیسێتکردنی وشەی نهێنی کاتی بۆ بەکارهێنەر (پێویستی بە گۆڕینی زۆرەملێ هەیە)',
    adminUsername: currentAdmin.username || currentAdmin.firstName,
    targetKu: `${targetUser.firstName} (${targetUser.email || targetUser.id})`,
    timestamp: new Date().toLocaleString('ckb-IQ')
  });

  saveDb();

  // 7. Return temporary password once to authorized administrator
  return res.json({ 
    success: true, 
    temporaryPassword: tempPassword,
    messageKu: 'وشەی نهێنی کاتی بە سەرکەوتوویی دروستکرا.' 
  });
});

app.post('/api/admin/users/:id/update-role', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const currentAdmin = (req as any).user as UserProfile;
  const targetUserId = req.params.id;
  const { role, isAdultVerified } = req.body;
  const db = getDb();

  const targetUser = db.users[targetUserId];
  if (!targetUser) {
    return res.status(404).json({ error: 'بەکارهێنەر نەدۆزرایەوە' });
  }

  if (role) targetUser.role = role;
  if (isAdultVerified !== undefined) targetUser.isAdultVerified = Boolean(isAdultVerified);

  db.auditLogs.unshift({
    id: `log_${Date.now()}`,
    actionKu: `گۆڕینی ڕۆڵ یان تەمەن بۆ: ${role || ''} ${isAdultVerified ? '(پشتڕاستکراوە)' : ''}`,
    adminUsername: currentAdmin.username || currentAdmin.firstName,
    targetKu: targetUser.firstName,
    timestamp: new Date().toLocaleString('ckb-IQ')
  });

  saveDb();
  return res.json({ user: targetUser });
});

app.get('/api/admin/reports', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const db = getDb();
  return res.json({ reports: db.reports, posts: db.community });
});

app.post('/api/admin/reports/:id/action', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const currentAdmin = (req as any).user as UserProfile;
  const reportId = req.params.id;
  const { action } = req.body; // 'dismiss' | 'hide_post' | 'delete_post'
  const db = getDb();

  const report = db.reports.find(r => r.id === reportId);
  if (!report) {
    return res.status(404).json({ error: 'ڕاپۆرت نەدۆزرایەوە' });
  }

  const post = db.community.find(p => p.id === report.postId);

  if (action === 'hide_post' && post) {
    post.isFlagged = true;
    report.status = 'resolved';
  } else if (action === 'delete_post' && post) {
    db.community = db.community.filter(p => p.id !== post.id);
    report.status = 'resolved';
  } else {
    report.status = 'dismissed';
  }

  db.stats.openReportsCount = Math.max(0, db.reports.filter(r => r.status === 'pending').length);

  db.auditLogs.unshift({
    id: `log_${Date.now()}`,
    actionKu: `کرداری چاودێری (${action}) لەسەر ڕاپۆرتی #${reportId}`,
    adminUsername: currentAdmin.username || currentAdmin.firstName,
    targetKu: post?.authorAlias || 'پۆست',
    timestamp: new Date().toLocaleString('ckb-IQ')
  });

  saveDb();
  return res.json({ success: true, report });
});

app.get('/api/admin/audit-logs', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
  const db = getDb();
  return res.json({ logs: db.auditLogs });
});

// Emergency Techniques & Default Habits
app.get('/api/emergency/techniques', (req: Request, res: Response) => {
  return res.json({ techniques: EMERGENCY_TECHNIQUES, habits: DEFAULT_HABITS });
});

// --------------------------------------------------------------------------
// VITE DEV SERVER OR STATIC PRODUCTION BUILD
// --------------------------------------------------------------------------

async function startServer() {
  const server = http.createServer(app);

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`KURD RESET Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start KURD RESET server:', err);
});
