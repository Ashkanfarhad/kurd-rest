import { supabase, isSupabaseConfigured, getAppRedirectUrl } from '../lib/supabase.ts';
import { 
  DbProfile, 
  DbBetaAccess, 
  DbUserRole, 
  DbDailyCheckIn, 
  DbCommunityPost, 
  DbCommunityComment, 
  DbReport, 
  DbAdminAuditLog,
  BetaAccessStatus,
  UserRoleType
} from '../types/database.ts';
import { 
  UserProfile, 
  DailyCheckIn, 
  Challenge, 
  AcademyArticle, 
  CommunityPost, 
  AdminStats, 
  AuditLogEntry,
  OnboardingResponse
} from '../types/index.ts';
import { normalizeAndValidateEmail } from '../utils/email.ts';
import { AuthServiceError, mapSupabaseAuthError } from '../utils/supabaseErrors.ts';
import { getBaghdadDateStr, calculateConsecutiveStreak } from '../utils/date.ts';
import {
  buildAutoModeratePayload,
  getMissingPastDates,
  mergeCheckins,
  readLocalCheckins,
  writeLocalCheckins,
  readPendingSyncDates,
  markPendingSyncDate,
  clearPendingSyncDate
} from '../utils/checkinCycle.ts';
export { AuthServiceError, mapSupabaseAuthError };
import { 
  SEED_CHALLENGES, 
  SEED_ACADEMY_ARTICLES, 
  SEED_COMMUNITY_POSTS, 
  INITIAL_ADMIN_STATS, 
  INITIAL_AUDIT_LOGS 
} from '../../server/seedData.ts';

// ----------------------------------------------------------------------------
// LOCAL MOCK STATE (Used when live Supabase credentials are not yet configured)
// ----------------------------------------------------------------------------
const STORAGE_PREFIX = 'kurd_reset_supabase_mock_';

function getMockData<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    // ignore
  }
  return defaultValue;
}

function setMockData<T>(key: string, value: T): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch (e) {
    // ignore
  }
}

// ----------------------------------------------------------------------------
// AUTHENTICATION SERVICES
// ----------------------------------------------------------------------------
export const authService = {
  // Sign in with email and password
  async signIn(email: string, password: string) {
    const emailCheck = normalizeAndValidateEmail(email);
    const cleanEmail = emailCheck.normalized || email.trim().toLowerCase();

    if (!isSupabaseConfigured()) {
      throw new AuthServiceError(
        'پلاتفۆرمەکە هێشتا بە بنکەدراوەی Supabaseـەوە نەبەستراوەتەوە. تکایە ڕێکخستنەکانی ژینگە (VITE_SUPABASE_URL و VITE_SUPABASE_PUBLISHABLE_KEY) زیاد بکە.',
        'supabase_not_configured'
      );
    }

    let data: any;
    let error: any;
    try {
      const res = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      data = res.data;
      error = res.error;
    } catch (networkErr: any) {
      const mapped = mapSupabaseAuthError(networkErr);
      throw new AuthServiceError(mapped.message, mapped.code);
    }

    if (error) {
      const mapped = mapSupabaseAuthError(error);
      throw new AuthServiceError(mapped.message, mapped.code);
    }
    return { user: data.user, error: null };
  },

  // Normal User Registration (Full name, phone, email, password)
  async signUp(email: string, password: string, fullName: string, phoneNumber: string) {
    const emailCheck = normalizeAndValidateEmail(email);
    if (!emailCheck.valid) {
      throw new AuthServiceError(emailCheck.error || 'تکایە ئیمەیڵێکی دروست بنووسە.', 'invalid_email');
    }
    const cleanEmail = emailCheck.normalized;
    const cleanFullName = fullName.trim();
    const cleanPhone = phoneNumber.trim();

    if (!isSupabaseConfigured()) {
      throw new AuthServiceError(
        'پلاتفۆرمەکە هێشتا بە بنکەدراوەی Supabaseـەوە نەبەستراوەتەوە. تکایە ڕێکخستنەکانی ژینگە (VITE_SUPABASE_URL و VITE_SUPABASE_PUBLISHABLE_KEY) زیاد بکە.',
        'supabase_not_configured'
      );
    }

    // Prefer direct server-side confirmed registration if SUPABASE_SERVICE_ROLE_KEY is configured
    try {
      const serverRegRes = await fetch('/api/auth/supabase-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: cleanFullName,
          phoneNumber: cleanPhone,
          email: cleanEmail,
          password
        })
      });

      const contentType = serverRegRes.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');

      if (serverRegRes.ok && isJson) {
        const regBody = await serverRegRes.json().catch(() => null);
        if (regBody?.created === true) {
          const signInRes = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password
          });
          if (signInRes.error) {
            const mapped = mapSupabaseAuthError(signInRes.error);
            throw new AuthServiceError(mapped.message, mapped.code);
          }
          return {
            user: signInRes.data.user,
            session: signInRes.data.session,
            requiresEmailConfirmation: false,
            error: null
          };
        }
      }

      if (isJson && serverRegRes.status !== 501 && serverRegRes.status !== 404 && serverRegRes.status !== 405) {
        let errBody: any = null;
        try {
          errBody = await serverRegRes.json();
        } catch {
          // ignore non-json
        }
        if (errBody && !errBody.fallbackToClient && errBody.error) {
          throw new AuthServiceError(errBody.error, errBody.code || 'signup_failed');
        }
      }
    } catch (serverErr: any) {
      if (serverErr instanceof AuthServiceError) {
        throw serverErr;
      }
      // Network or unavailable endpoint -> fall through to direct client Supabase signUp
    }

    let data: any;
    let error: any;
    const redirectOrigin = getAppRedirectUrl();
    try {
      const res = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: redirectOrigin ? `${redirectOrigin}/` : undefined,
          data: {
            full_name: cleanFullName,
            first_name: cleanFullName,
            phone_number: cleanPhone
          }
        }
      });
      data = res.data;
      error = res.error;
    } catch (networkErr: any) {
      const mapped = mapSupabaseAuthError(networkErr);
      throw new AuthServiceError(mapped.message, mapped.code);
    }

    if (error) {
      const mapped = mapSupabaseAuthError(error);
      throw new AuthServiceError(mapped.message, mapped.code);
    }

    // Supabase returns empty identities when Confirm Email is ON and account already exists
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new AuthServiceError(
        'ئەم ئیمەیڵە پێشتر لە پلاتفۆرمەکەدا تۆمارکراوە. تکایە بچۆ ژوورەوە یان ئیمەیڵێکی تر بەکاربهێنە.',
        'email_exists'
      );
    }

    if (!data?.user) {
      throw new AuthServiceError(
        'دروستکردنی هەژمار لە Supabase سەرکەوتوو نەبوو. تکایە دووبارە هەوڵبدەرەوە.',
        'signup_failed'
      );
    }

    // If Confirm Email is ON in Supabase Auth, the user is created in auth.users & profiles,
    // but session is null until the email confirmation link is clicked (or Confirm Email is turned OFF).
    if (!data?.session) {
      return {
        user: data.user,
        session: null,
        requiresEmailConfirmation: true,
        error: null
      };
    }

    // Verify atomic profile creation from handle_new_user() trigger and update safe contact fields if needed
    const { data: existingProfile, error: profileReadError } = await supabase
      .from('profiles')
      .select('id, phone_number, first_name')
      .eq('id', data.user.id)
      .maybeSingle();

    if (profileReadError) {
      const mapped = mapSupabaseAuthError(profileReadError);
      throw new AuthServiceError(mapped.message, mapped.code);
    }

    if (!existingProfile) {
      throw new AuthServiceError(
        'پڕۆفایلی بەکارهێنەر لە بنکەدراوەی Supabase دروست نەبوو. تکایە دڵنیابە لە جێبەجێکردنی سکریپتە SQL ـەکان (handle_new_user).',
        'missing_schema_or_rls'
      );
    }

    if (existingProfile.phone_number !== cleanPhone || existingProfile.first_name !== cleanFullName) {
      const { error: profileUpdateError } = await supabase
        .from('profiles')
        .update({
          first_name: cleanFullName,
          phone_number: cleanPhone,
          updated_at: new Date().toISOString()
        })
        .eq('id', data.user.id);

      if (profileUpdateError) {
        const mapped = mapSupabaseAuthError(profileUpdateError);
        throw new AuthServiceError(mapped.message, mapped.code);
      }
    }

    return { user: data.user, session: data.session, requiresEmailConfirmation: false, error: null };
  },

  // Dedicated Administrator Login (/admin/login)
  async adminSignIn(email: string, password: string) {
    const res = await this.signIn(email, password);
    if (!res.user) {
      throw new AuthServiceError('چوونەژوورەوەی سەرپەرشتیار سەرکەوتوو نەبوو.', 'invalid_credentials');
    }

    if (!isSupabaseConfigured()) {
      // Offline simulation check
      if (!email.toLowerCase().includes('admin')) {
        await this.signOut();
        throw new AuthServiceError('دەسەڵاتی سەرپەرشتیار بوونی نییە بۆ ئەم هەژمارە. ئەم پەڕەیە تەنها تایبەتە بە کارگێڕی پلاتفۆرم.', 'access_denied');
      }
      return res;
    }

    // Database authorization verification via public.user_roles table
    const { data: roleData, error: roleError } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', res.user.id)
      .maybeSingle();

    if (roleError) {
      await this.signOut();
      const codeSuffix = roleError.code ? ` [${roleError.code}]` : '';
      throw new AuthServiceError(
        `هەڵە لە پشکنینی دەسەڵاتی سەرپەرشتیار (user_roles)${codeSuffix}: ${roleError.message}`,
        'role_lookup_failed'
      );
    }

    if (!roleData || roleData.role !== 'admin') {
      await this.signOut();
      throw new AuthServiceError(
        'دەسەڵاتی سەرپەرشتیار بوونی نییە بۆ ئەم هەژمارە. ئەم پەڕەیە تەنها تایبەتە بە کارگێڕی پلاتفۆرم.',
        'access_denied'
      );
    }

    return res;
  },

  // Invite-based activation / Sign up
  async acceptInvitation(password: string) {
    if (!isSupabaseConfigured()) {
      return { success: true };
    }
    const { data, error } = await supabase.auth.updateUser({ password });
    if (error) throw new Error(error.message);
    return data;
  },

  // Change user password (used for mandatory reset or voluntary change)
  async changePassword(password: string) {
    if (!isSupabaseConfigured()) {
      return { success: true };
    }
    const { data, error } = await supabase.auth.updateUser({ 
      password,
      data: { must_change_password: false }
    });
    if (error) {
      const mapped = mapSupabaseAuthError(error);
      throw new AuthServiceError(mapped.message, mapped.code);
    }
    return data;
  },

  // Adult 18+ verification is admin-controlled (self-service verification removed for safety)
  async verifyAdult(): Promise<boolean> {
    throw new AuthServiceError(
      'پشتڕاستکردنەوەی تەمەنی سەروو ١٨ ساڵ تەنها لەلایەن سەرپەرشتیارەوە ئەنجام دەدرێت.',
      'admin_required'
    );
  },

  async adminSetAdultVerification(targetUserId: string, verified: boolean, reason?: string): Promise<boolean> {
    if (!isSupabaseConfigured()) {
      return verified;
    }
    const { data, error } = await supabase.rpc('admin_set_adult_verification', {
      p_target_user_id: targetUserId,
      p_verified: verified,
      p_reason: reason || null
    });
    if (error) {
      const mapped = mapSupabaseAuthError(error);
      throw new AuthServiceError(mapped.message, mapped.code);
    }
    return Boolean((data as any)?.is_adult_verified ?? verified);
  },

  // Request password recovery email
  async resetPassword(email: string) {
    const emailCheck = normalizeAndValidateEmail(email);
    const cleanEmail = emailCheck.normalized || email.trim().toLowerCase();

    if (!isSupabaseConfigured()) {
      throw new AuthServiceError(
        'پلاتفۆرمەکە هێشتا بە بنکەدراوەی Supabaseـەوە نەبەستراوەتەوە.',
        'supabase_not_configured'
      );
    }
    const redirectOrigin = getAppRedirectUrl();
    const { data, error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: redirectOrigin ? `${redirectOrigin}/#reset-password` : undefined,
    });
    if (error) {
      const mapped = mapSupabaseAuthError(error);
      throw new AuthServiceError(mapped.message, mapped.code);
    }
    return data;
  },

  // Sign out
  async signOut() {
    if (!isSupabaseConfigured()) {
      localStorage.removeItem(STORAGE_PREFIX + 'current_session');
      return;
    }
    await supabase.auth.signOut();
  },

  // Get current user session
  async getSession() {
    if (!isSupabaseConfigured()) {
      return null;
    }
    const { data } = await supabase.auth.getSession();
    return data.session;
  },

  // Fetch full user profile & permissions
  async getUserData(
    userId: string,
    authUser?: { email?: string; user_metadata?: Record<string, any> }
  ): Promise<{ profile: UserProfile; betaStatus: BetaAccessStatus }> {
    if (!isSupabaseConfigured()) {
      throw new AuthServiceError(
        'پلاتفۆرمەکە هێشتا بە بنکەدراوەی Supabaseـەوە نەبەستراوەتەوە.',
        'supabase_not_configured'
      );
    }

    // Live Supabase queries with RLS
    const [profileRes, roleRes, betaRes, subRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', userId).maybeSingle(),
      supabase.from('beta_access').select('status, approved_at').eq('user_id', userId).maybeSingle(),
      supabase.from('subscriptions').select('*').eq('user_id', userId).maybeSingle()
    ]);

    // Never silently swallow a role lookup failure
    if (roleRes.error) {
      const codeSuffix = roleRes.error.code ? ` [${roleRes.error.code}]` : '';
      throw new AuthServiceError(
        `هەڵە لە پشکنینی دەسەڵاتی بەکارهێنەر (user_roles)${codeSuffix}: ${roleRes.error.message}`,
        'role_lookup_failed'
      );
    }

    const role: UserRoleType = (roleRes.data?.role as UserRoleType) || 'user';

    if (profileRes.error && role !== 'admin') {
      const mapped = mapSupabaseAuthError(profileRes.error);
      throw new AuthServiceError(mapped.message, mapped.code);
    }

    if (!profileRes.data && role !== 'admin') {
      throw new AuthServiceError(
        'زانیاری پڕۆفایل لە بنکەدراوەی Supabase نەدۆزرایەوە. تکایە دڵنیابە لە جێبەجێکردنی سکریپتە SQL ـەکان.',
        'missing_schema_or_rls'
      );
    }

    const p = profileRes.data;
    const betaStatus: BetaAccessStatus = (betaRes.data?.status as BetaAccessStatus) || (role === 'admin' ? 'approved' : 'pending');
    const sub = subRes.data;
    const baghdadToday = getBaghdadDateStr();
    const fallbackEmail = p?.email || authUser?.email || '';

    const isSubActiveAndWithinDates = Boolean(
      sub &&
      sub.status === 'active' &&
      sub.start_date &&
      sub.valid_until &&
      sub.start_date <= baghdadToday &&
      sub.valid_until >= baghdadToday
    );

    const appStatus = (p?.application_status as any) || (role === 'admin' ? 'approved' : betaStatus);
    const payStatus = (p?.payment_status as any) || 'unpaid';
    const isEffectivePremium =
      role === 'admin' ||
      (Boolean(p?.onboarding_completed) && appStatus === 'approved' && betaStatus === 'approved' && isSubActiveAndWithinDates);

    const profile: UserProfile = {
      id: userId,
      email: fallbackEmail || undefined,
      username: fallbackEmail ? fallbackEmail.split('@')[0] : 'user',
      firstName: p?.first_name || authUser?.user_metadata?.full_name || authUser?.user_metadata?.first_name || (role === 'admin' ? 'سەرپەرشتیار' : 'ئەندامی ڕیسێت'),
      lastName: p?.last_name || '',
      ageCategory: p?.age_category || '18_24',
      isAdultVerified: Boolean(p?.is_adult_verified),
      role,
      goals: [],
      streakDays: p?.streak_days || 0,
      bestStreak: p?.best_streak || 0,
      totalCheckins: p?.total_checkins || 0,
      lastCheckinDate: p?.last_checkin_date,
      joinedDate: p?.created_at ? p.created_at.split('T')[0] : baghdadToday,
      membership: {
        tier: isEffectivePremium ? 'premium' : 'free',
        startDate: sub?.start_date ? String(sub.start_date).split('T')[0] : undefined,
        validUntil: sub?.valid_until ? String(sub.valid_until).split('T')[0] : undefined,
        durationDays: sub?.duration_days ?? undefined,
        subscriptionStatus: sub?.status,
        subscriptionId: sub?.id,
        autoRenew: false
      },
      currentChallengeId: p?.current_challenge_id || 'challenge_7_day',
      completedChallengeDays: {},
      bookmarks: [],
      phoneNumber: p?.phone_number,
      applicationStatus: appStatus,
      paymentStatus: payStatus,
      onboardingCompleted: role === 'admin' ? true : Boolean(p?.onboarding_completed),
      onboardingCompletedAt: p?.onboarding_completed_at,
      timerStartedAt: (betaRes.data as any)?.approved_at || sub?.approved_at || p?.onboarding_completed_at || p?.created_at || undefined,
      mustChangePassword: Boolean(p?.must_change_password),
      preferences: {
        dailyReminder: p?.daily_reminder ?? true,
        reminderTime: p?.reminder_time || '21:30',
        anonymousInCommunity: p?.anonymous_in_community ?? true,
        allowAudioReflections: true
      }
    };

    return { profile, betaStatus };
  }
};

// ----------------------------------------------------------------------------
// DATABASE SERVICE (Check-ins, Challenges, Academy, Community, Admin)
// ----------------------------------------------------------------------------
export const dbService = {
  // DAILY CHECK-INS
  async fetchCheckins(userId: string): Promise<DailyCheckIn[]> {
    const localCached = readLocalCheckins(userId);

    if (!isSupabaseConfigured()) {
      return getMockData<DailyCheckIn[]>(`checkins_${userId}`, localCached);
    }

    let remoteList: DailyCheckIn[] = [];
    try {
      const { data, error } = await supabase
        .from('daily_checkins')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false });

      if (error) {
        console.warn('Could not fetch remote checkins, using local cache:', error.message);
        return localCached;
      }

      remoteList = (data || []).map(d => ({
        id: d.id,
        userId: d.user_id,
        date: d.date,
        mood: d.mood,
        moodScore: Number(d.mood_score) || (d.mood === 'great' ? 5 : d.mood === 'good' ? 4 : d.mood === 'neutral' ? 3 : 2),
        energyScore: Number(d.energy_score) || 3,
        focusScore: Number(d.focus_score) || 3,
        sleepScore: Number(d.sleep_score) || 3,
        controlScore: Number(d.control_score) || (d.clean_day ? 5 : 2),
        cleanDay: d.clean_day,
        urgeIntensity: d.urge_intensity,
        completedHabits: d.completed_habits || [],
        reflection: d.reflection,
        notes: d.notes || d.reflection || '',
        createdAt: d.created_at
      }));
    } catch (err) {
      console.warn('Network error fetching remote checkins, using local cache:', err);
      return localCached;
    }

    const merged = mergeCheckins(remoteList, localCached);
    writeLocalCheckins(userId, merged);

    // Best-effort background sync of any locally saved pending check-ins
    const pendingDates = readPendingSyncDates(userId);
    if (pendingDates.length > 0) {
      const { data: authData } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
      const effectiveUserId = authData?.user?.id || userId;
      for (const pDate of pendingDates) {
        const localItem = merged.find(c => c.date === pDate);
        if (!localItem) {
          clearPendingSyncDate(userId, pDate);
          continue;
        }
        try {
          const rowPayload = {
            user_id: effectiveUserId,
            date: localItem.date,
            mood: localItem.mood || 'neutral',
            mood_score: Number(localItem.moodScore || 3),
            energy_score: Number(localItem.energyScore || 3),
            focus_score: Number(localItem.focusScore || 3),
            sleep_score: Number(localItem.sleepScore || 3),
            control_score: Number(localItem.controlScore || 3),
            clean_day: Boolean(localItem.cleanDay ?? true),
            urge_intensity: Number(localItem.urgeIntensity || 0),
            completed_habits: localItem.completedHabits || [],
            reflection: localItem.reflection || '',
            notes: localItem.notes || localItem.reflection || ''
          };
          const { data: existingRow } = await supabase
            .from('daily_checkins')
            .select('id')
            .eq('user_id', effectiveUserId)
            .eq('date', localItem.date)
            .maybeSingle();

          const writeRes = existingRow?.id
            ? await supabase
                .from('daily_checkins')
                .update(rowPayload)
                .eq('id', existingRow.id)
                .eq('user_id', effectiveUserId)
                .select()
                .single()
            : await supabase
                .from('daily_checkins')
                .insert(rowPayload)
                .select()
                .single();

          if (!writeRes.error && writeRes.data) {
            clearPendingSyncDate(userId, pDate);
          }
        } catch {
          // Will retry on next load
        }
      }
    }

    return merged;
  },

  async saveCheckin(userId: string, data: Partial<DailyCheckIn>, currentProfile: UserProfile): Promise<{ checkin: DailyCheckIn; updatedProfile: UserProfile }> {
    const today = data.date || getBaghdadDateStr();
    const nowIso = data.createdAt || new Date().toISOString();

    const localRecord: DailyCheckIn = {
      id: data.id || `chk_${today}_${Date.now()}`,
      userId,
      date: today,
      mood: data.mood || 'neutral',
      moodScore: Number(data.moodScore || 3),
      energyScore: Number(data.energyScore || 3),
      focusScore: Number(data.focusScore || 3),
      sleepScore: Number(data.sleepScore || 3),
      controlScore: Number(data.controlScore || (data.cleanDay === false ? 2 : 3)),
      cleanDay: data.cleanDay !== undefined ? Boolean(data.cleanDay) : Number(data.controlScore || 3) >= 3,
      urgeIntensity: Number(data.urgeIntensity || 0),
      completedHabits: data.completedHabits || [],
      reflection: data.reflection || '',
      notes: data.notes || data.reflection || '',
      createdAt: nowIso
    };

    const computeLocalProfile = (checkinsList: DailyCheckIn[]): UserProfile => {
      const calcStreak = calculateConsecutiveStreak(checkinsList);
      const latestDate = checkinsList.map(c => c.date).sort().pop() || today;
      return {
        ...currentProfile,
        streakDays: Math.max(calcStreak, localRecord.cleanDay ? 1 : 0),
        bestStreak: Math.max(currentProfile.bestStreak || 0, calcStreak, localRecord.cleanDay ? 1 : 0),
        totalCheckins: Math.max(currentProfile.totalCheckins || 0, checkinsList.length),
        lastCheckinDate: latestDate
      };
    };

    const persistLocalRecord = (record: DailyCheckIn, markPending: boolean) => {
      const existingList = readLocalCheckins(userId);
      const updatedList = [record, ...existingList.filter(c => c.date !== record.date)]
        .sort((a, b) => b.date.localeCompare(a.date));
      writeLocalCheckins(userId, updatedList);
      if (markPending) {
        markPendingSyncDate(userId, record.date);
      } else {
        clearPendingSyncDate(userId, record.date);
      }
      return updatedList;
    };

    if (!isSupabaseConfigured()) {
      const mockList = getMockData<DailyCheckIn[]>(`checkins_${userId}`, []);
      const updatedMock = [localRecord, ...mockList.filter(c => c.date !== today)]
        .sort((a, b) => b.date.localeCompare(a.date));
      const updatedProfile = computeLocalProfile(updatedMock);
      setMockData(`checkins_${userId}`, updatedMock);
      setMockData(`profile_${userId}`, updatedProfile);
      writeLocalCheckins(userId, updatedMock);
      return { checkin: localRecord, updatedProfile };
    }

    // Save locally first so a user's check-in is never lost even if remote RLS/schema blocks temporarily
    const localUpdatedList = persistLocalRecord(localRecord, true);

    try {
      // Verify active authenticated user id for RLS (auth.uid() = user_id)
      const { data: authData } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
      const effectiveUserId = authData?.user?.id || userId;

      const rowPayload = {
        user_id: effectiveUserId,
        date: today,
        mood: localRecord.mood || 'neutral',
        mood_score: localRecord.moodScore,
        energy_score: localRecord.energyScore,
        focus_score: localRecord.focusScore,
        sleep_score: localRecord.sleepScore,
        control_score: localRecord.controlScore,
        clean_day: Boolean(localRecord.cleanDay),
        urge_intensity: localRecord.urgeIntensity || 0,
        completed_habits: localRecord.completedHabits || [],
        reflection: localRecord.reflection || '',
        notes: localRecord.notes || localRecord.reflection || ''
      };

      // Check if today's row already exists (avoids ON CONFLICT constraint mismatch issues)
      const { data: existingRow, error: findError } = await supabase
        .from('daily_checkins')
        .select('id')
        .eq('user_id', effectiveUserId)
        .eq('date', today)
        .maybeSingle();

      if (findError) {
        throw findError;
      }

      const writeQuery = existingRow?.id
        ? supabase
            .from('daily_checkins')
            .update(rowPayload)
            .eq('id', existingRow.id)
            .eq('user_id', effectiveUserId)
            .select()
            .single()
        : supabase
            .from('daily_checkins')
            .insert(rowPayload)
            .select()
            .single();

      const { data: inserted, error } = await writeQuery;
      if (error) {
        throw error;
      }

      const savedCheckin: DailyCheckIn = {
        id: inserted.id,
        userId: inserted.user_id,
        date: inserted.date,
        mood: inserted.mood,
        moodScore: Number(inserted.mood_score) || localRecord.moodScore,
        energyScore: Number(inserted.energy_score) || localRecord.energyScore,
        focusScore: Number(inserted.focus_score) || localRecord.focusScore,
        sleepScore: Number(inserted.sleep_score) || localRecord.sleepScore,
        controlScore: Number(inserted.control_score) || localRecord.controlScore,
        cleanDay: inserted.clean_day,
        urgeIntensity: inserted.urge_intensity,
        completedHabits: inserted.completed_habits,
        reflection: inserted.reflection,
        notes: inserted.notes || inserted.reflection || '',
        createdAt: inserted.created_at || nowIso
      };

      persistLocalRecord(savedCheckin, false);

      // Read authoritative streak & totals computed by PostgreSQL trigger
      const { data: refreshedProfile } = await supabase
        .from('profiles')
        .select('streak_days, best_streak, total_checkins, last_checkin_date')
        .eq('id', effectiveUserId)
        .maybeSingle();

      const fallbackProfile = computeLocalProfile(
        [savedCheckin, ...localUpdatedList.filter(c => c.date !== today)]
      );

      const updatedProfile: UserProfile = {
        ...currentProfile,
        streakDays: refreshedProfile?.streak_days ?? fallbackProfile.streakDays,
        bestStreak: refreshedProfile?.best_streak ?? fallbackProfile.bestStreak,
        totalCheckins: refreshedProfile?.total_checkins ?? fallbackProfile.totalCheckins,
        lastCheckinDate: refreshedProfile?.last_checkin_date ?? today
      };

      return { checkin: savedCheckin, updatedProfile };
    } catch (err: any) {
      // Never block the user from completing their daily check-in; keep local record queued for sync
      console.warn('Remote checkin write deferred (saved locally and queued for sync):', err?.code || '', err?.message || err);
      const updatedProfile = computeLocalProfile(localUpdatedList);
      return { checkin: localRecord, updatedProfile };
    }
  },

  async autoFillMissedCheckins(
    userId: string,
    existingCheckins: DailyCheckIn[],
    currentProfile: UserProfile,
    startIso?: string
  ): Promise<{ createdCount: number; updatedCheckins: DailyCheckIn[]; updatedProfile: UserProfile }> {
    const todayStr = getBaghdadDateStr();
    const missingDates = getMissingPastDates(
      existingCheckins,
      startIso || currentProfile.timerStartedAt || currentProfile.joinedDate,
      todayStr
    );

    if (missingDates.length === 0) {
      return { createdCount: 0, updatedCheckins: existingCheckins, updatedProfile: currentProfile };
    }

    let currentList = [...existingCheckins];
    let latestProfile = currentProfile;
    let createdCount = 0;

    for (const dateStr of missingDates) {
      try {
        const autoPayload = buildAutoModeratePayload(dateStr);
        const res = await this.saveCheckin(userId, autoPayload, latestProfile);
        currentList = [res.checkin, ...currentList.filter(c => c.date !== dateStr)];
        latestProfile = res.updatedProfile;
        createdCount += 1;
      } catch (err) {
        console.warn(`Could not auto-fill missed checkin for ${dateStr}:`, err);
      }
    }

    currentList.sort((a, b) => b.date.localeCompare(a.date));
    return { createdCount, updatedCheckins: currentList, updatedProfile: latestProfile };
  },

  // CHALLENGES
  async fetchChallenges(): Promise<Challenge[]> {
    if (!isSupabaseConfigured()) {
      return SEED_CHALLENGES;
    }

    const { data, error } = await supabase.from('challenges').select('*');
    if (error || !data || data.length === 0) {
      return SEED_CHALLENGES;
    }

    // Merge with seed challenge week curricula
    return SEED_CHALLENGES.map(sc => {
      const dbItem = data.find(d => d.id === sc.id);
      if (dbItem) {
        return {
          ...sc,
          titleKu: dbItem.title_ku || sc.titleKu,
          summaryKu: dbItem.summary_ku || sc.summaryKu,
          enrolledCount: dbItem.enrolled_count || sc.enrolledCount
        };
      }
      return sc;
    });
  },

  async enrollChallenge(userId: string, challengeId: string): Promise<void> {
    if (!isSupabaseConfigured()) {
      return;
    }

    await supabase.from('user_challenge_progress').upsert({
      user_id: userId,
      challenge_id: challengeId,
      status: 'active'
    }, { onConflict: 'user_id,challenge_id' });

    await supabase.from('profiles').update({ current_challenge_id: challengeId }).eq('id', userId);
  },

  async completeChallengeDay(userId: string, challengeId: string, dayNumber: number, existingDays: number[]): Promise<number[]> {
    const updated = Array.from(new Set([...existingDays, dayNumber])).sort((a, b) => a - b);

    if (!isSupabaseConfigured()) {
      const prof = getMockData<UserProfile>(`profile_${userId}`, null as any);
      if (prof) {
        if (!prof.completedChallengeDays) prof.completedChallengeDays = {};
        prof.completedChallengeDays[challengeId] = updated;
        setMockData(`profile_${userId}`, prof);
      }
      return updated;
    }

    await supabase.from('user_challenge_progress').upsert({
      user_id: userId,
      challenge_id: challengeId,
      completed_days: updated,
      status: 'active'
    }, { onConflict: 'user_id,challenge_id' });

    return updated;
  },

  // ACADEMY
  async fetchAcademy(isAdultVerified: boolean): Promise<AcademyArticle[]> {
    if (!isSupabaseConfigured()) {
      return SEED_ACADEMY_ARTICLES.map(art => {
        if (art.isAgeGated && !isAdultVerified) {
          return {
            ...art,
            contentKu: ['ئەم بابەتە تایبەتە بە ئەندامانی پێگەیشتووی سەروو ١٨ ساڵ. تکایە لە بەشی هەژمار تەمەنت پشتڕاست بکەرەوە.'],
            keyTakeawayKu: 'پێویستی بە تەمەنی سەروو ١٨ ساڵ هەیە.'
          };
        }
        return art;
      });
    }

    const { data: courses } = await supabase.from('courses').select('*');
    if (!courses || courses.length === 0) {
      return SEED_ACADEMY_ARTICLES;
    }

    return SEED_ACADEMY_ARTICLES;
  },

  // COMMUNITY
  async fetchCommunityPosts(isAdultVerified: boolean): Promise<CommunityPost[]> {
    if (!isSupabaseConfigured()) {
      const posts = getMockData<CommunityPost[]>('community_posts', SEED_COMMUNITY_POSTS);
      return posts.filter(p => !p.isFlagged && (!p.isAdultSection || isAdultVerified));
    }

    let query = supabase.from('community_posts').select('*').eq('is_flagged', false).order('created_at', { ascending: false });
    if (!isAdultVerified) {
      query = query.eq('is_adult_section', false);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const posts = data || [];
    const postIds = posts.map((p: any) => p.id);
    const commentsByPost = new Map<string, any[]>();

    if (postIds.length > 0) {
      const { data: commentsData } = await supabase
        .from('community_comments')
        .select('*')
        .in('post_id', postIds)
        .order('created_at', { ascending: true });

      for (const c of commentsData || []) {
        const list = commentsByPost.get(c.post_id) || [];
        list.push({
          id: c.id,
          authorId: c.author_id,
          authorAlias: c.author_alias,
          contentKu: c.content_ku,
          createdAt: c.created_at ? String(c.created_at).split('T')[0] : ''
        });
        commentsByPost.set(c.post_id, list);
      }
    }

    return posts.map((d: any) => ({
      id: d.id,
      authorId: d.author_id,
      authorAlias: d.author_alias,
      authorTier: 'free',
      category: d.category,
      categoryKu: d.category_ku,
      contentKu: d.content_ku,
      streakDayAtPost: d.streak_day_at_post,
      likesCount: d.likes_count,
      isAdultSection: d.is_adult_section,
      replies: commentsByPost.get(d.id) || [],
      createdAt: d.created_at ? String(d.created_at).split('T')[0] : ''
    }));
  },

  async createCommunityComment(postId: string, userId: string, authorAlias: string, contentKu: string) {
    const { data, error } = await supabase
      .from('community_comments')
      .insert({
        post_id: postId,
        author_id: userId,
        author_alias: authorAlias,
        content_ku: contentKu.trim()
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    return {
      id: data.id,
      authorId: data.author_id,
      authorAlias: data.author_alias,
      contentKu: data.content_ku,
      createdAt: data.created_at ? String(data.created_at).split('T')[0] : ''
    };
  },

  async reportCommunityPost(postId: string, userId: string, reasonKu: string) {
    const { error } = await supabase.from('reports').insert({
      post_id: postId,
      reported_by: userId,
      reason_ku: reasonKu
    });
    if (error) throw new Error(error.message);
    return { success: true, message: 'ڕاپۆرتەکەت گەیشتە دەستەی چاودێری.' };
  },

  async fetchMembershipPlans() {
    const { data, error } = await supabase
      .from('membership_plans')
      .select('*')
      .eq('is_active', true);

    if (error) throw new Error(error.message);

    return (data || []).map((pl: any) => ({
      id: pl.id,
      planType: pl.plan_type || 'one_time',
      nameKu: pl.name_ku,
      descriptionKu: pl.description_ku,
      priceIqd: pl.price_iqd,
      durationDays: pl.duration_days ?? null,
      isActive: Boolean(pl.is_active),
      featuresKu: Array.isArray(pl.features_ku) ? pl.features_ku : []
    }));
  },

  async createPost(userId: string, authorAlias: string, contentKu: string, category: any, isAdultSection: boolean, streakDayAtPost = 0): Promise<CommunityPost> {
    const categoryLabels: Record<string, string> = {
      celebration: 'سەرکەوتنی گەورە',
      reflection: 'تێڕامان و ئەزموون',
      question: 'پرسیار و گفتوگۆ',
      encouragement: 'هاندانی هاوڕێیان'
    };

    if (!isSupabaseConfigured()) {
      const posts = getMockData<CommunityPost[]>('community_posts', SEED_COMMUNITY_POSTS);
      const newPost: CommunityPost = {
        id: `post_${Date.now()}`,
        authorId: userId,
        authorAlias,
        authorTier: 'free',
        category,
        categoryKu: categoryLabels[category] || 'تێڕامان',
        contentKu: contentKu.trim(),
        streakDayAtPost,
        likesCount: 0,
        replies: [],
        createdAt: new Date().toISOString().split('T')[0],
        isAdultSection
      };
      posts.unshift(newPost);
      setMockData('community_posts', posts);
      return newPost;
    }

    const { data, error } = await supabase.from('community_posts').insert({
      author_id: userId,
      author_alias: authorAlias,
      content_ku: contentKu.trim(),
      category,
      category_ku: categoryLabels[category] || 'تێڕامان',
      streak_day_at_post: Math.max(0, Math.round(streakDayAtPost)),
      is_adult_section: isAdultSection
    }).select().single();

    if (error) throw new Error(error.message);

    return {
      id: data.id,
      authorId: data.author_id,
      authorAlias: data.author_alias,
      authorTier: 'free',
      category: data.category,
      categoryKu: data.category_ku,
      contentKu: data.content_ku,
      streakDayAtPost: data.streak_day_at_post,
      likesCount: data.likes_count,
      isAdultSection: data.is_adult_section,
      replies: [],
      createdAt: data.created_at.split('T')[0]
    };
  },

  // PROFILE UPDATES (Permitted non-sensitive columns only; restricted flags enforced in PostgreSQL)
  async updateProfile(userId: string, data: Partial<UserProfile>): Promise<void> {
    if (!isSupabaseConfigured()) {
      const prof = getMockData<UserProfile>(`profile_${userId}`, null as any);
      if (prof) {
        Object.assign(prof, data);
        setMockData(`profile_${userId}`, prof);
      }
      return;
    }

    const payload: Record<string, any> = { updated_at: new Date().toISOString() };
    if (data.firstName) payload.first_name = data.firstName;
    if (data.lastName !== undefined) payload.last_name = data.lastName;
    if (data.phoneNumber !== undefined) payload.phone_number = data.phoneNumber;
    if (data.currentChallengeId) payload.current_challenge_id = data.currentChallengeId;
    if (data.preferences) {
      if (data.preferences.dailyReminder !== undefined) payload.daily_reminder = data.preferences.dailyReminder;
      if (data.preferences.reminderTime) payload.reminder_time = data.preferences.reminderTime;
      if (data.preferences.anonymousInCommunity !== undefined) payload.anonymous_in_community = data.preferences.anonymousInCommunity;
    }

    if (Object.keys(payload).length <= 1) {
      return;
    }

    const { error } = await supabase.from('profiles').update(payload).eq('id', userId);
    if (error) {
      if (
        (error.code === '42501' || error.message.toLowerCase().includes('permission denied')) &&
        'phone_number' in payload
      ) {
        const fallbackPayload = { ...payload };
        delete fallbackPayload.phone_number;
        if (Object.keys(fallbackPayload).length <= 1) {
          return;
        }
        const retryRes = await supabase.from('profiles').update(fallbackPayload).eq('id', userId);
        if (!retryRes.error) return;
        throw new Error(retryRes.error.message);
      }
      throw new Error(error.message);
    }
  },

  // ACCESS & ADMIN MANAGEMENT
  async fetchBetaTesters(): Promise<DbBetaAccess[]> {
    if (!isSupabaseConfigured()) {
      return [];
    }

    const { data, error } = await supabase.from('beta_access').select('*').order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  },

  async updateBetaStatus(userId: string, status: BetaAccessStatus, adminUserId: string): Promise<void> {
    if (!isSupabaseConfigured()) {
      throw new AuthServiceError('پلاتفۆرمەکە هێشتا بە بنکەدراوەی Supabaseـەوە نەبەستراوەتەوە.', 'supabase_not_configured');
    }

    const { error } = await supabase
      .from('beta_access')
      .update({
        status,
        approved_at: status === 'approved' ? new Date().toISOString() : null,
        approved_by: adminUserId
      })
      .eq('user_id', userId);

    if (error) throw new Error(error.message);
  },

  async fetchAdminAuditLogs(): Promise<AuditLogEntry[]> {
    if (!isSupabaseConfigured()) {
      return INITIAL_AUDIT_LOGS;
    }

    const { data } = await supabase.from('admin_audit_logs').select('*').order('created_at', { ascending: false });
    if (!data || data.length === 0) return INITIAL_AUDIT_LOGS;

    return data.map(d => ({
      id: d.id,
      actionKu: d.action_ku,
      adminUsername: d.admin_username || 'سەرپەرشتیار',
      targetKu: d.target_ku || 'سیستەم',
      timestamp: d.created_at ? d.created_at.split('T')[0] : '٢٠٢٦-١٠-٣١'
    }));
  },

  // PRIVATE ONBOARDING QUESTIONNAIRE (RLS isolated to owner only)
  async saveOnboardingResponse(
    userId: string,
    payload: {
      primaryReason: string;
      difficultMoments: string;
      lifeInterference: string;
      desiredImprovement: string;
      thirtyDayGoals: string[];
      supportPreference: string;
    }
  ): Promise<{ completedAt: string }> {
    const completedAt = new Date().toISOString();
    if (!isSupabaseConfigured()) {
      return { completedAt };
    }

    // One-time INSERT only (DB trigger handle_onboarding_submission updates profiles.onboarding_completed automatically)
    const { error: insertError } = await supabase
      .from('onboarding_responses')
      .insert({
        user_id: userId,
        primary_reason: payload.primaryReason,
        difficult_moments: payload.difficultMoments,
        life_interference: payload.lifeInterference,
        desired_improvement: payload.desiredImprovement,
        thirty_day_goals: payload.thirtyDayGoals,
        support_preference: payload.supportPreference,
        completed_at: completedAt
      });

    if (insertError) {
      const mapped = mapSupabaseAuthError(insertError);
      throw new AuthServiceError(mapped.message, mapped.code);
    }

    return { completedAt };
  },

  async fetchOnboardingResponse(userId: string): Promise<OnboardingResponse | null> {
    if (!isSupabaseConfigured()) {
      return null;
    }

    const { data, error } = await supabase
      .from('onboarding_responses')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return {
      id: data.id,
      userId: data.user_id,
      primaryGoalKu: data.primary_reason,
      screenTimeHoursKu: data.difficult_moments,
      contentCategoryKu: data.life_interference,
      sleepImpactLevelKu: data.desired_improvement,
      desiredSupportKu: Array.isArray(data.thirty_day_goals) ? data.thirty_day_goals : [],
      commitmentLevelKu: data.support_preference,
      primaryReason: data.primary_reason,
      difficultMoments: data.difficult_moments,
      lifeInterference: data.life_interference,
      desiredImprovement: data.desired_improvement,
      thirtyDayGoals: Array.isArray(data.thirty_day_goals) ? data.thirty_day_goals : [],
      supportPreference: data.support_preference,
      completedAt: data.completed_at
    };
  },

  // LIVE SUPABASE ADMIN DASHBOARD DATA & RPC ACTIONS (Strictly via authenticated admin RLS)
  async fetchAdminDashboardData() {
    const [
      profilesRes,
      rolesRes,
      betaRes,
      subsRes,
      paymentsRes,
      plansRes,
      reportsRes,
      postsRes,
      logsRes
    ] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('user_roles').select('user_id, role'),
      supabase.from('beta_access').select('*').order('created_at', { ascending: false }),
      supabase.from('subscriptions').select('*').order('created_at', { ascending: false }),
      supabase.from('payment_records').select('*').order('created_at', { ascending: false }),
      supabase.from('membership_plans').select('*').eq('is_active', true),
      supabase.from('reports').select('*').order('created_at', { ascending: false }),
      supabase.from('community_posts').select('*').order('created_at', { ascending: false }),
      supabase.from('admin_audit_logs').select('*').order('created_at', { ascending: false })
    ]);

    if (profilesRes.error) {
      throw new Error(`هەڵە لە خوێندنەوەی پڕۆفایلەکان: ${profilesRes.error.message}`);
    }
    if (rolesRes.error) {
      throw new Error(`هەڵە لە خوێندنەوەی دەسەڵاتەکان: ${rolesRes.error.message}`);
    }

    const roleMap = new Map<string, UserRoleType>();
    for (const r of rolesRes.data || []) {
      roleMap.set(r.user_id, r.role as UserRoleType);
    }

    const subMap = new Map<string, any>();
    for (const s of subsRes.data || []) {
      subMap.set(s.user_id, s);
    }

    const profiles = profilesRes.data || [];

    const users = profiles.map((p: any) => {
      const sub = subMap.get(p.id);
      const userRole = roleMap.get(p.id) || 'user';
      return {
        id: p.id,
        email: p.email || '',
        phoneNumber: p.phone_number || '',
        username: p.email ? p.email.split('@')[0] : p.id.slice(0, 8),
        firstName: p.first_name || '',
        lastName: p.last_name || '',
        ageCategory: p.age_category || '18_24',
        isAdultVerified: Boolean(p.is_adult_verified),
        role: userRole,
        streakDays: p.streak_days || 0,
        totalCheckins: p.total_checkins || 0,
        membershipTier: sub?.status === 'active' || userRole === 'admin' ? 'premium' : 'free',
        joinedDate: p.created_at ? String(p.created_at).split('T')[0] : '',
        mustChangePassword: Boolean(p.must_change_password)
      };
    });

    const applicants = profiles.map((p: any) => {
      const sub = subMap.get(p.id);
      const userRole = roleMap.get(p.id) || 'user';
      return {
        id: p.id,
        userId: p.id,
        fullName: `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.email || p.id,
        phoneNumber: p.phone_number || '',
        email: p.email || '',
        joinedDate: p.created_at ? String(p.created_at).split('T')[0] : '',
        createdAt: p.created_at,
        onboardingCompleted: Boolean(p.onboarding_completed),
        onboardingCompletedAt: p.onboarding_completed_at,
        paymentStatus: p.payment_status || 'unpaid',
        applicationStatus: p.application_status || (userRole === 'admin' ? 'approved' : 'pending'),
        role: userRole,
        streakDays: p.streak_days || 0,
        mustChangePassword: Boolean(p.must_change_password),
        membershipStartDate: sub?.start_date ? String(sub.start_date).split('T')[0] : undefined,
        membershipValidUntil: sub?.valid_until ? String(sub.valid_until).split('T')[0] : undefined,
        membershipDurationDays: sub?.duration_days ?? undefined,
        subscriptionStatus: sub?.status
      };
    });

    const betaTesters = (betaRes.data || []).map((b: any) => ({
      userId: b.user_id,
      email: b.email,
      fullName: b.email ? b.email.split('@')[0] : 'tester',
      status: b.status as BetaAccessStatus,
      approvedAt: b.approved_at,
      notes: b.status === 'approved' ? 'پەسەندکراوە' : b.status === 'suspended' ? 'ڕاگیراوە' : 'لە چاوەڕوانیدایە'
    }));

    const records = (paymentsRes.data || []).map((r: any) => ({
      id: r.id,
      userId: r.user_id,
      provider: r.provider,
      planId: r.plan_id,
      planType: r.plan_type || 'one_time',
      amountIqd: r.amount_iqd,
      currency: r.currency || 'IQD',
      status: r.status,
      externalReferenceId: r.external_reference_id,
      paymentUrl: r.payment_url,
      qrCodeData: r.qr_code_data,
      readableCode: r.readable_code,
      errorMessage: r.error_message,
      metadata: r.metadata,
      createdAt: r.created_at,
      paidAt: r.paid_at
    }));

    const subscriptions = (subsRes.data || []).map((s: any) => ({
      id: s.id,
      userId: s.user_id,
      tier: s.tier || 'free',
      planId: s.plan_id,
      planType: s.plan_type || 'one_time',
      provider: s.provider,
      status: s.status,
      durationDays: s.duration_days ?? undefined,
      startDate: s.start_date ? String(s.start_date).split('T')[0] : undefined,
      validUntil: s.valid_until ? String(s.valid_until).split('T')[0] : undefined,
      autoRenew: false as const,
      approvedBy: s.approved_by,
      approvedAt: s.approved_at,
      lastPaymentRecordId: s.last_payment_record_id
    }));

    const plans = (plansRes.data || []).map((pl: any) => ({
      id: pl.id,
      planType: pl.plan_type || 'one_time',
      nameKu: pl.name_ku,
      descriptionKu: pl.description_ku,
      priceIqd: pl.price_iqd,
      durationDays: pl.duration_days ?? null,
      isActive: Boolean(pl.is_active),
      featuresKu: Array.isArray(pl.features_ku) ? pl.features_ku : []
    }));

    const totalRevenueIqd = records
      .filter((r: any) => r.status === 'paid')
      .reduce((acc: number, r: any) => acc + Number(r.amountIqd || 0), 0);

    const reports = (reportsRes.data || []).map((rep: any) => ({
      id: rep.id,
      postId: rep.post_id,
      reportedBy: rep.reported_by,
      reasonKu: rep.reason_ku,
      status: rep.status,
      createdAt: rep.created_at
    }));

    const posts = (postsRes.data || []).map((d: any) => ({
      id: d.id,
      authorId: d.author_id,
      authorAlias: d.author_alias,
      authorTier: 'free' as const,
      category: d.category,
      categoryKu: d.category_ku,
      contentKu: d.content_ku,
      streakDayAtPost: d.streak_day_at_post,
      likesCount: d.likes_count,
      isAdultSection: d.is_adult_section,
      isFlagged: d.is_flagged,
      replies: [],
      createdAt: d.created_at ? String(d.created_at).split('T')[0] : ''
    }));

    const logs = (logsRes.data || []).map((d: any) => ({
      id: d.id,
      actionKu: d.action_ku,
      adminUsername: d.admin_username || 'سەرپەرشتیار',
      targetKu: d.target_ku || 'سیستەم',
      timestamp: d.created_at ? String(d.created_at).split('T')[0] : ''
    }));

    return {
      users,
      applicants,
      betaTesters,
      records,
      subscriptions,
      plans,
      totalRevenueIqd,
      reports,
      posts,
      logs
    };
  },

  async adminManageMembership(params: {
    targetUserId: string;
    action: 'approve' | 'extend' | 'suspend' | 'restore' | 'reject';
    startDate?: string;
    durationDays?: number;
    validUntil?: string;
    reason?: string;
    markPaidManual?: boolean;
  }) {
    const rpcPayload: Record<string, any> = {
      p_target_user_id: params.targetUserId,
      p_action: params.action,
      p_start_date: params.startDate || null,
      p_duration_days: params.durationDays ?? null,
      p_valid_until: params.validUntil || null,
      p_reason: params.reason || null,
      p_mark_paid_manual: Boolean(params.markPaidManual)
    };
    const { data, error } = await supabase.rpc('admin_manage_membership_approval', rpcPayload);
    if (error) {
      if (!params.markPaidManual && /Could not find the function/i.test(error.message)) {
        const { p_mark_paid_manual: _ignored, ...sixArgPayload } = rpcPayload;
        const retry = await supabase.rpc('admin_manage_membership_approval', sixArgPayload);
        if (retry.error) throw new Error(retry.error.message);
        return retry.data;
      }
      throw new Error(error.message);
    }
    return data;
  },

  async adminManageRefund(params: {
    targetUserId: string;
    action: 'mark_refund_required' | 'mark_refunded';
    refundReference?: string;
    reason?: string;
  }) {
    const { data, error } = await supabase.rpc('admin_manage_payment_refund', {
      p_target_user_id: params.targetUserId,
      p_action: params.action,
      p_refund_reference: params.refundReference || null,
      p_reason: params.reason || null
    });
    if (error) throw new Error(error.message);
    return data;
  },

  async adminUpdatePlanPrice(planId: string, priceIqd: number) {
    if (!Number.isFinite(priceIqd) || priceIqd <= 0) {
      throw new Error('نرخی پلان دەبێت لە سفر گەورەتر بێت.');
    }
    const { data, error } = await supabase
      .from('membership_plans')
      .update({ price_iqd: Math.round(priceIqd), updated_at: new Date().toISOString() })
      .eq('id', planId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return {
      id: data.id,
      planType: data.plan_type || 'one_time',
      nameKu: data.name_ku,
      descriptionKu: data.description_ku,
      priceIqd: data.price_iqd,
      durationDays: data.duration_days ?? null,
      isActive: Boolean(data.is_active),
      featuresKu: Array.isArray(data.features_ku) ? data.features_ku : []
    };
  },

  async adminModerateReport(reportId: string, postId: string | undefined, action: 'dismiss' | 'hide_post' | 'delete_post') {
    if (action === 'hide_post' && postId) {
      const { error: postErr } = await supabase.from('community_posts').update({ is_flagged: true }).eq('id', postId);
      if (postErr) throw new Error(postErr.message);
    } else if (action === 'delete_post' && postId) {
      const { error: postErr } = await supabase.from('community_posts').delete().eq('id', postId);
      if (postErr) throw new Error(postErr.message);
    }
    const nextStatus = action === 'dismiss' ? 'dismissed' : 'resolved';
    const { error } = await supabase.from('reports').update({ status: nextStatus }).eq('id', reportId);
    if (error) throw new Error(error.message);
  }
};

export const betaAccessService = {
  async getBetaTesters() {
    const list = await dbService.fetchBetaTesters();
    return list.map(b => ({
      userId: b.user_id,
      email: b.email,
      fullName: b.email.split('@')[0],
      status: b.status,
      notes: b.status === 'approved' ? 'پەسەندکراوە' : b.status === 'suspended' ? 'ڕاگیراوە' : 'لە چاوەڕوانیدایە'
    }));
  },

  async updateBetaStatus(userId: string, newStatus: BetaAccessStatus, adminUserId?: string) {
    let resolvedAdminId = adminUserId;
    if (isSupabaseConfigured() && (!resolvedAdminId || resolvedAdminId === 'admin')) {
      const { data } = await supabase.auth.getUser();
      resolvedAdminId = data?.user?.id || '';
    }
    await dbService.updateBetaStatus(userId, newStatus, resolvedAdminId || 'admin');
  },

  async inviteBetaTester(email: string, fullName: string, invitedBy: string) {
    if (!isSupabaseConfigured()) {
      throw new AuthServiceError('پلاتفۆرمەکە هێشتا بە بنکەدراوەی Supabaseـەوە نەبەستراوەتەوە.', 'supabase_not_configured');
    }

    const { error } = await supabase.from('beta_access').insert({
      email: email.toLowerCase(),
      status: 'pending',
      invited_by: invitedBy
    });
    if (error) throw new Error(error.message);
  }
};

