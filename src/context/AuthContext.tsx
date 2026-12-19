import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { UserProfile } from '../types/index.ts';
import { BetaAccessStatus } from '../types/database.ts';
import { authService, dbService } from '../services/supabaseService.ts';
import { isSupabaseConfigured, supabase } from '../lib/supabase.ts';
import { isTelegramEnvironment, initTelegramApp, triggerHaptic } from '../utils/telegram.ts';
import { getStoredToken, setStoredToken, removeStoredToken, api } from '../services/api.ts';
import { getBaghdadDateStr } from '../utils/date.ts';

interface AuthContextType {
  user: UserProfile | null;
  betaStatus: BetaAccessStatus;
  isAdmin: boolean;
  isBetaApproved: boolean;
  isLoading: boolean;
  isTelegramEnv: boolean;
  isConfigured: boolean;
  isDemoMode: boolean;
  applicationStatus: 'pending' | 'approved' | 'rejected' | 'suspended';
  paymentStatus: 'unpaid' | 'pending' | 'paid' | 'refund_required' | 'refunded';
  isApplicationApproved: boolean;
  isInitialAccessPaid: boolean;
  isMembershipExpired: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  adminSignIn: (email: string, password: string) => Promise<void>;
  signUp: (fullName: string, phoneNumber: string, email: string, password: string) => Promise<{ requiresEmailConfirmation?: boolean }>;
  signOut: () => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ success: boolean; message?: string }>;
  acceptInvitation: (password: string) => Promise<void>;
  changeMandatoryPassword: (newPassword: string) => Promise<void>;
  loginDemo: (type: 'admin' | 'user' | 'new') => Promise<void>;
  switchSimulationUser: (type: 'admin' | 'tester' | 'pending') => Promise<void>;
  updateUser: (profile: Partial<UserProfile>) => Promise<void>;
  verifyAdultStatus: () => Promise<boolean>;
  refreshUser: () => Promise<void>;
  error: string | null;
  errorCode: string | null;
  roleLookupError: string | null;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [betaStatus, setBetaStatus] = useState<BetaAccessStatus>('pending');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [roleLookupError, setRoleLookupError] = useState<string | null>(null);
  const [isTelegramEnv, setIsTelegramEnv] = useState(false);
  const isConfigured = isSupabaseConfigured();
  const isAdminAuthInFlightRef = useRef(false);

  const syncBackendToken = async (role: 'admin' | 'user' | 'new') => {
    // Only used when running offline mock/demo mode (never when live Supabase is configured)
    if (isConfigured) return;
    try {
      const res = await api.authDemo(role);
      if (res?.token) {
        setStoredToken(res.token);
      }
    } catch {
      setStoredToken(`demo_${role}`);
    }
  };

  const loadCurrentUserData = async () => {
    try {
      const session = await authService.getSession();
      if (!session?.user) {
        if (!isConfigured) {
          const savedSession = localStorage.getItem('kurd_reset_supabase_mock_current_session');
          if (savedSession) {
            const parsed = JSON.parse(savedSession);
            const data = await authService.getUserData(parsed.user.id, parsed.user);
            setUser(data.profile);
            setBetaStatus(data.betaStatus);
            setRoleLookupError(null);
            if (!getStoredToken()) {
              await syncBackendToken(data.profile.role === 'admin' ? 'admin' : 'user');
            }
            return;
          } else {
            await authService.signIn('admin@kurdreset.com', 'kurdreset2026');
            const data = await authService.getUserData('usr_admin');
            setUser(data.profile);
            setBetaStatus(data.betaStatus);
            setRoleLookupError(null);
            await syncBackendToken('admin');
            return;
          }
        }
        setUser(null);
        setBetaStatus('pending');
        setRoleLookupError(null);
        return;
      }

      const { profile, betaStatus: status } = await authService.getUserData(session.user.id, session.user);
      setUser(profile);
      setBetaStatus(status);
      setRoleLookupError(null);
      if (!isConfigured && !getStoredToken()) {
        await syncBackendToken(profile.role === 'admin' ? 'admin' : 'user');
      }
    } catch (err: any) {
      console.error('Error loading current user data:', err);
      if (err?.code === 'role_lookup_failed') {
        setRoleLookupError(err.message || 'هەڵە لە پشکنینی دەسەڵاتی بەکارهێنەر (user_roles).');
        setUser(null);
        setErrorCode('role_lookup_failed');
      }
      setError(err.message || 'هەڵەیەک ڕوویدا لە وەرگرتنی زانیاری بەکارهێنەر');
    }
  };

  const initAuth = async () => {
    setIsLoading(true);
    setError(null);
    setErrorCode(null);
    setRoleLookupError(null);
    initTelegramApp();
    setIsTelegramEnv(isTelegramEnvironment());

    try {
      await loadCurrentUserData();
    } catch (err: any) {
      console.error('Auth initialization error:', err);
      setError(err.message || 'هەڵەیەک ڕوویدا لە دەستپێکردنی ناسنامە');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    initAuth();

    if (!isConfigured) return;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (isAdminAuthInFlightRef.current) return;

      if (event === 'SIGNED_OUT' || !session?.user) {
        setUser(null);
        setBetaStatus('pending');
        setRoleLookupError(null);
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        loadCurrentUserData();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    setError(null);
    setErrorCode(null);
    setRoleLookupError(null);
    try {
      triggerHaptic('medium');
      const res = await authService.signIn(email, password);
      if (res.user) {
        const { profile, betaStatus: status } = await authService.getUserData(res.user.id, res.user);
        setUser(profile);
        setBetaStatus(status);
        setRoleLookupError(null);
        if (!isConfigured) {
          await syncBackendToken(profile.role === 'admin' ? 'admin' : 'user');
        }
        triggerHaptic('success');
      }
    } catch (err: any) {
      triggerHaptic('error');
      if (err?.code === 'role_lookup_failed') {
        setRoleLookupError(err.message);
      }
      setError(err.message || 'ئیمەیڵ یان وشەی نهێنی نادروستە.');
      setErrorCode(err.code || null);
      throw err;
    }
  };

  const adminSignIn = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    isAdminAuthInFlightRef.current = true;
    setError(null);
    setErrorCode(null);
    setRoleLookupError(null);
    try {
      triggerHaptic('medium');
      // 1. Authenticate with Supabase Auth & verify public.user_roles.role === 'admin'
      const res = await authService.adminSignIn(cleanEmail, password);
      if (res.user) {
        const { profile } = await authService.getUserData(res.user.id, res.user);
        if (profile.role !== 'admin') {
          await authService.signOut();
          setUser(null);
          const deniedErr = new Error('دەسەڵاتی سەرپەرشتیار بوونی نییە بۆ ئەم هەژمارە. ئەم پەڕەیە تەنها تایبەتە بە کارگێڕی پلاتفۆرم.') as any;
          deniedErr.code = 'access_denied';
          throw deniedErr;
        }
        setUser(profile);
        setBetaStatus('approved');
        setRoleLookupError(null);
        if (!isConfigured) {
          try {
            const backendRes = await api.adminLogin({ email: cleanEmail, password });
            if (backendRes.token) {
              setStoredToken(backendRes.token);
            }
          } catch {
            await syncBackendToken('admin');
          }
        }
        triggerHaptic('success');
      }
    } catch (err: any) {
      triggerHaptic('error');
      setUser(null);
      if (err?.code === 'role_lookup_failed') {
        setRoleLookupError(err.message);
      }
      setError(err.message || 'چوونەژوورەوەی سەرپەرشتیار سەرکەوتوو نەبوو.');
      setErrorCode(err.code || null);
      throw err;
    } finally {
      isAdminAuthInFlightRef.current = false;
    }
  };

  const signUp = async (
    fullName: string,
    phoneNumber: string,
    email: string,
    password: string
  ): Promise<{ requiresEmailConfirmation?: boolean }> => {
    setError(null);
    setErrorCode(null);
    setRoleLookupError(null);
    try {
      triggerHaptic('medium');

      if (isConfigured) {
        // Live Supabase Auth registration (atomic trigger creates profile, user_roles & beta_access)
        const sbRes = await authService.signUp(email, password, fullName, phoneNumber);
        if ((sbRes as any)?.requiresEmailConfirmation) {
          triggerHaptic('success');
          return { requiresEmailConfirmation: true };
        }
        if (sbRes.user && (sbRes as any).session) {
          const { profile, betaStatus: status } = await authService.getUserData(sbRes.user.id, sbRes.user);
          setUser(profile);
          setBetaStatus(status);
        }
      } else {
        // Local Express development mode only when Supabase is NOT configured
        const res = await api.register({ fullName, phoneNumber, email, password });
        if (res.token) {
          setStoredToken(res.token);
        }
        setUser(res.user);
        setBetaStatus('pending');
      }

      triggerHaptic('success');
      return { requiresEmailConfirmation: false };
    } catch (err: any) {
      triggerHaptic('error');
      setError(err.message || 'هەڵەیەک ڕوویدا لە دروستکردنی هەژمار.');
      setErrorCode(err.code || null);
      throw err;
    }
  };

  const signOut = async () => {
    try {
      triggerHaptic('selection');
      removeStoredToken();
      await authService.signOut();
      setUser(null);
      setBetaStatus('pending');
      setError(null);
      setErrorCode(null);
      setRoleLookupError(null);
    } catch (err: any) {
      console.error('Sign out error:', err);
    }
  };

  const resetPassword = async (email: string) => {
    setError(null);
    setErrorCode(null);
    try {
      triggerHaptic('medium');
      await authService.resetPassword(email);
      triggerHaptic('success');
      return { success: true, message: 'ڕێنمایی نوێکردنەوەی وشەی نهێنی بۆ ئیمەیڵەکەت نێردرا.' };
    } catch (err: any) {
      triggerHaptic('error');
      setError(err.message || 'هەڵەیەک ڕوویدا لە ناردنی ئیمەیڵ');
      setErrorCode(err.code || null);
      throw err;
    }
  };

  const acceptInvitation = async (password: string) => {
    setError(null);
    try {
      triggerHaptic('medium');
      await authService.acceptInvitation(password);
      await loadCurrentUserData();
      triggerHaptic('success');
    } catch (err: any) {
      triggerHaptic('error');
      setError(err.message || 'هەڵەیەک ڕوویدا لە چالاککردنی بانگهێشتنامە');
      throw err;
    }
  };

  const changeMandatoryPassword = async (newPassword: string) => {
    setError(null);
    try {
      triggerHaptic('medium');
      await authService.changePassword(newPassword);
      if (!isConfigured) {
        await api.changeMandatoryPassword(newPassword);
      }
      setUser(prev => prev ? { ...prev, mustChangePassword: false } : null);
      triggerHaptic('success');
    } catch (err: any) {
      triggerHaptic('error');
      setError(err.message || 'هەڵەیەک ڕوویدا لە نوێکردنەوەی وشەی نهێنی');
      throw err;
    }
  };

  const switchSimulationUser = async (type: 'admin' | 'tester' | 'pending') => {
    setIsLoading(true);
    setError(null);
    try {
      triggerHaptic('selection');
      const emailMap = {
        admin: 'admin@kurdreset.com',
        tester: 'tester@kurdreset.com',
        pending: 'pending@kurdreset.com'
      };
      await authService.signIn(emailMap[type], 'kurdreset2026');
      const mockId = `usr_${type}`;
      const { profile, betaStatus: status } = await authService.getUserData(mockId);
      setUser(profile);
      setBetaStatus(status);
      const roleMap: Record<string, 'admin' | 'user' | 'new'> = {
        admin: 'admin',
        tester: 'user',
        pending: 'new'
      };
      await syncBackendToken(roleMap[type]);
      triggerHaptic('success');
    } catch (err: any) {
      triggerHaptic('error');
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const updateUser = async (profileData: Partial<UserProfile>) => {
    if (!user) return;
    try {
      if (isConfigured) {
        await dbService.updateProfile(user.id, profileData);
      }
      setUser(prev => prev ? { ...prev, ...profileData } : null);
      triggerHaptic('success');
    } catch (err: any) {
      triggerHaptic('error');
      throw err;
    }
  };

  const verifyAdultStatus = async (): Promise<boolean> => {
    if (!user) return false;
    if (user.ageCategory === 'under_18') {
      throw new Error('بۆ بەکارهێنەرانی خوار تەمەنی ١٨ ساڵ، بەشی ناوەڕۆکی پێگەیشتووان ناچالاک دەمێنێتەوە.');
    }
    if (user.role !== 'admin') {
      throw new Error('پشتڕاستکردنەوەی تەمەنی سەروو ١٨ ساڵ تەنها لەلایەن سەرپەرشتیارەوە ئەنجام دەدرێت.');
    }
    try {
      if (isConfigured) {
        await authService.adminSetAdultVerification(user.id, true, 'Verified by admin');
      } else {
        await api.verifyAge();
      }
      setUser(prev => prev ? { ...prev, isAdultVerified: true } : null);
      triggerHaptic('success');
      return true;
    } catch (err: any) {
      triggerHaptic('error');
      throw err;
    }
  };

  const refreshUser = async () => {
    await loadCurrentUserData();
  };

  const clearError = () => {
    setError(null);
    setErrorCode(null);
    setRoleLookupError(null);
  };

  const isAdmin = user?.role === 'admin';
  const baghdadToday = getBaghdadDateStr();
  const validUntilDate = user?.membership?.validUntil;
  const subStatus = user?.membership?.subscriptionStatus;
  const isMembershipExpired = Boolean(
    !isAdmin && (
      subStatus === 'expired' ||
      (validUntilDate && /^\d{4}-\d{2}-\d{2}$/.test(validUntilDate) && validUntilDate < baghdadToday)
    )
  );
  const applicationStatus = user?.applicationStatus || (isAdmin ? 'approved' : 'pending');
  const paymentStatus = user?.paymentStatus || 'unpaid';
  const isInitialAccessPaid = isAdmin || paymentStatus === 'paid';
  const isApplicationApproved = Boolean(
    isAdmin || (
      Boolean(user?.onboardingCompleted) &&
      applicationStatus === 'approved' &&
      (betaStatus === 'approved' || !isConfigured) &&
      !isMembershipExpired &&
      subStatus !== 'suspended' &&
      subStatus !== 'cancelled'
    )
  );
  const isBetaApproved = isApplicationApproved;

  const isDemoMode = !isConfigured;

  const loginDemo = async (type: 'admin' | 'user' | 'new') => {
    if (type === 'admin') await switchSimulationUser('admin');
    else if (type === 'new') await switchSimulationUser('pending');
    else await switchSimulationUser('tester');
  };

  const logout = async () => {
    await signOut();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        betaStatus,
        applicationStatus,
        paymentStatus,
        isAdmin,
        isBetaApproved,
        isApplicationApproved,
        isInitialAccessPaid,
        isMembershipExpired,
        isLoading,
        isTelegramEnv,
        isConfigured,
        isDemoMode,
        error,
        errorCode,
        roleLookupError,
        signIn,
        adminSignIn,
        signUp,
        signOut,
        logout,
        resetPassword,
        acceptInvitation,
        changeMandatoryPassword,
        loginDemo,
        switchSimulationUser,
        updateUser,
        verifyAdultStatus,
        refreshUser,
        clearError
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
