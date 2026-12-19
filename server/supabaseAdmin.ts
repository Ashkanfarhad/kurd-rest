import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Load Supabase environment variables on server
const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

let supabaseAdminClient: SupabaseClient | null = null;

export function isSupabaseAdminConfigured(): boolean {
  return Boolean(
    supabaseUrl && 
    supabaseUrl.startsWith('https://') && 
    serviceRoleKey && 
    serviceRoleKey.length > 20 &&
    !serviceRoleKey.includes('placeholder')
  );
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseAdminConfigured()) return null;
  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });
  }
  return supabaseAdminClient;
}

export async function verifySupabaseJwt(
  token: string
): Promise<{ id: string; email?: string; fullName?: string; role: 'user' | 'moderator' | 'admin' } | null> {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const anonKey = (
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  if (!url || !anonKey || !token) return null;

  try {
    const client = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } }
    });
    const { data: userRes, error } = await client.auth.getUser(token);
    if (error || !userRes?.user) return null;

    let verifiedRole: 'user' | 'moderator' | 'admin' = 'user';
    const { data: roleRow } = await client
      .from('user_roles')
      .select('role')
      .eq('user_id', userRes.user.id)
      .maybeSingle();

    if (roleRow?.role === 'admin' || roleRow?.role === 'moderator') {
      verifiedRole = roleRow.role;
    }

    return {
      id: userRes.user.id,
      email: userRes.user.email,
      fullName: (userRes.user.user_metadata?.full_name || userRes.user.user_metadata?.first_name || '') as string,
      role: verifiedRole
    };
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// Rate Limiter for Password Reset Actions (Max 3 resets per 15 minutes per user)
// ----------------------------------------------------------------------------
interface RateLimitEntry {
  count: number;
  firstAttemptTime: number;
}

const resetRateLimits = new Map<string, RateLimitEntry>();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_RESETS_PER_WINDOW = 3;

export function checkResetRateLimit(userId: string): { allowed: boolean; remainingAttempts: number; retryAfterMinutes?: number } {
  const now = Date.now();
  const entry = resetRateLimits.get(userId);

  if (!entry) {
    return { allowed: true, remainingAttempts: MAX_RESETS_PER_WINDOW };
  }

  // Check if window has expired
  if (now - entry.firstAttemptTime > RATE_LIMIT_WINDOW_MS) {
    resetRateLimits.delete(userId);
    return { allowed: true, remainingAttempts: MAX_RESETS_PER_WINDOW };
  }

  if (entry.count >= MAX_RESETS_PER_WINDOW) {
    const retryAfterMs = RATE_LIMIT_WINDOW_MS - (now - entry.firstAttemptTime);
    const retryAfterMinutes = Math.ceil(retryAfterMs / 60000);
    return { allowed: false, remainingAttempts: 0, retryAfterMinutes };
  }

  return { allowed: true, remainingAttempts: MAX_RESETS_PER_WINDOW - entry.count };
}

export function recordResetAttempt(userId: string): void {
  const now = Date.now();
  const entry = resetRateLimits.get(userId);

  if (!entry || now - entry.firstAttemptTime > RATE_LIMIT_WINDOW_MS) {
    resetRateLimits.set(userId, { count: 1, firstAttemptTime: now });
  } else {
    entry.count += 1;
  }
}

// ----------------------------------------------------------------------------
// Crypto-Random Temporary Password Generator
// ----------------------------------------------------------------------------
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // Exclude ambiguous chars like I, O
const LOWER = 'abcdefghijkmnopqrstuvwxyz'; // Exclude l
const NUMBERS = '23456789'; // Exclude 0, 1
const SYMBOLS = '!@#$%^&*_-+=';

export function generateSecureTemporaryPassword(): string {
  // Ensure at least 2 of each category for strength
  const getRandomChar = (str: string) => str[crypto.randomInt(0, str.length)];

  const requiredChars = [
    getRandomChar(UPPER),
    getRandomChar(UPPER),
    getRandomChar(LOWER),
    getRandomChar(LOWER),
    getRandomChar(NUMBERS),
    getRandomChar(NUMBERS),
    getRandomChar(SYMBOLS),
    getRandomChar(SYMBOLS)
  ];

  const allChars = UPPER + LOWER + NUMBERS + SYMBOLS;
  const remainingLength = 14 - requiredChars.length; // Total length: 14

  for (let i = 0; i < remainingLength; i++) {
    requiredChars.push(getRandomChar(allChars));
  }

  // Shuffle securely using Fisher-Yates
  for (let i = requiredChars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const temp = requiredChars[i];
    requiredChars[i] = requiredChars[j];
    requiredChars[j] = temp;
  }

  return requiredChars.join('');
}

// ----------------------------------------------------------------------------
// Update User Password via Supabase Auth Admin
// ----------------------------------------------------------------------------
export async function updateSupabaseUserPassword(
  userId: string, 
  newPassword: string, 
  mustChangePassword = true
): Promise<{ success: boolean; isLiveUpdated: boolean; error?: string }> {
  const adminClient = getSupabaseAdmin();

  if (adminClient) {
    try {
      const { error } = await adminClient.auth.admin.updateUserById(userId, {
        password: newPassword,
        user_metadata: {
          must_change_password: mustChangePassword
        }
      });

      if (error) {
        return { success: false, isLiveUpdated: false, error: error.message };
      }

      return { success: true, isLiveUpdated: true };
    } catch (err: any) {
      return { success: false, isLiveUpdated: false, error: err.message || 'Error updating password in Supabase' };
    }
  }

  // If live service role key is not configured (e.g. preview / offline demo mode)
  return { success: true, isLiveUpdated: false };
}

// ----------------------------------------------------------------------------
// Direct Confirmed User Registration via Supabase Auth Admin (when service role key is set)
// ----------------------------------------------------------------------------
export async function createConfirmedSupabaseUser(params: {
  email: string;
  password: string;
  fullName: string;
  phoneNumber: string;
}): Promise<{
  configured: boolean;
  success: boolean;
  userId?: string;
  code?: string;
  error?: string;
}> {
  const adminClient = getSupabaseAdmin();
  if (!adminClient) {
    return { configured: false, success: false };
  }

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanFullName = params.fullName.trim();
  const cleanPhone = params.phoneNumber.trim();

  try {
    // 1. Check duplicate Iraqi phone number before creating auth user
    if (cleanPhone) {
      const { data: existingPhone } = await adminClient
        .from('profiles')
        .select('id')
        .eq('phone_number', cleanPhone)
        .maybeSingle();

      if (existingPhone) {
        return {
          configured: true,
          success: false,
          code: 'duplicate_phone',
          error: 'ئەم ژمارە مۆبایلە پێشتر لەسەر هەژمارێکی تر تۆمارکراوە.'
        };
      }
    }

    // 2. Check duplicate email in profiles (fast path before auth.admin)
    const { data: existingEmail } = await adminClient
      .from('profiles')
      .select('id')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (existingEmail) {
      return {
        configured: true,
        success: false,
        code: 'email_exists',
        error: 'ئەم ئیمەیڵە پێشتر لە پلاتفۆرمەکەدا تۆمارکراوە. تکایە بچۆ ژوورەوە یان ئیمەیڵێکی تر بەکاربهێنە.'
      };
    }

    // 3. Create confirmed user directly in Supabase Auth (no confirmation email sent)
    const { data, error } = await adminClient.auth.admin.createUser({
      email: cleanEmail,
      password: params.password,
      email_confirm: true,
      user_metadata: {
        full_name: cleanFullName,
        first_name: cleanFullName,
        phone_number: cleanPhone
      }
    });

    if (error) {
      const msg = (error.message || '').toLowerCase();
      const code = (error.code || '').toLowerCase();
      if (
        code === 'email_exists' ||
        code === 'user_already_exists' ||
        msg.includes('already registered') ||
        msg.includes('already exists')
      ) {
        return {
          configured: true,
          success: false,
          code: 'email_exists',
          error: 'ئەم ئیمەیڵە پێشتر لە پلاتفۆرمەکەدا تۆمارکراوە. تکایە بچۆ ژوورەوە یان ئیمەیڵێکی تر بەکاربهێنە.'
        };
      }
      if (msg.includes('database error saving new user')) {
        return {
          configured: true,
          success: false,
          code: 'duplicate_phone',
          error: 'بنکەدراوەی Supabase نەیتوانی هەژمارە نوێیەکە پاشەکەوت بکات (زۆربەی کات لەبەر ئەوەیە ئەم ژمارە مۆبایلە پێشتر بەکارهاتووە).'
        };
      }
      return {
        configured: true,
        success: false,
        code: code || 'signup_failed',
        error: error.message
      };
    }

    if (!data?.user?.id) {
      return {
        configured: true,
        success: false,
        code: 'signup_failed',
        error: 'دروستکردنی هەژمار لە Supabase سەرکەوتوو نەبوو.'
      };
    }

    return {
      configured: true,
      success: true,
      userId: data.user.id
    };
  } catch (err: any) {
    return {
      configured: true,
      success: false,
      code: 'signup_failed',
      error: err?.message || 'هەڵەیەک ڕوویدا لە دروستکردنی هەژمار لە سێرڤەر.'
    };
  }
}

