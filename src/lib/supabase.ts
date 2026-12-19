import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

// Security guard: Ensure service-role keys are NEVER embedded in client code
if (supabaseKey.includes('service_role') || supabaseKey.startsWith('sbp_')) {
  console.error('CRITICAL SECURITY ERROR: A Supabase service-role secret key was provided to the browser client. Only the anon/publishable key may be used.');
}

/**
 * Returns optional application redirect origin for email confirmations & password resets.
 * Strictly uses VITE_APP_URL if defined, falling back to window.location.origin during development and preview.
 * Never invents an unverified production URL.
 */
export const getAppRedirectUrl = (): string => {
  const envUrl = (import.meta.env.VITE_APP_URL || '').trim();
  if (envUrl && envUrl.startsWith('http')) {
    return envUrl.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return '';
};

/**
 * Checks whether Supabase environment variables are provided and meet basic schema criteria.
 * Returns safe boolean flags without printing secret keys or credentials in logs.
 */
export const getSupabaseConfigStatus = () => {
  const hasUrl = Boolean(supabaseUrl && !supabaseUrl.includes('your-project') && supabaseUrl.startsWith('https://'));
  const hasKey = Boolean(supabaseKey && !supabaseKey.includes('your-') && supabaseKey.length > 20);
  const isServiceRole = supabaseKey.includes('service_role') || supabaseKey.startsWith('sbp_');
  
  return {
    isConfigured: hasUrl && hasKey && !isServiceRole,
    hasUrl,
    hasKey,
    hasAppUrl: Boolean(import.meta.env.VITE_APP_URL),
    isServiceRoleViolated: isServiceRole
  };
};

export const isSupabaseConfigured = (): boolean => {
  return getSupabaseConfigStatus().isConfigured;
};

// Safe fallback placeholder for client compilation and local development simulation
const safeUrl = isSupabaseConfigured() ? supabaseUrl : 'https://placeholder-kurd-reset.supabase.co';
const safeKey = isSupabaseConfigured() ? supabaseKey : 'placeholder-anon-key';

export const supabase: SupabaseClient = createClient(safeUrl, safeKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
  },
});
