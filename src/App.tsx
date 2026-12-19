import React, { useState, useEffect, useCallback } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AuthView } from './components/auth/AuthView.tsx';
import { AdminLoginView } from './components/auth/AdminLoginView.tsx';
import { MandatoryPasswordChangeScreen } from './components/auth/MandatoryPasswordChangeScreen.tsx';
import { OnboardingFlow } from './components/OnboardingFlow.tsx';
import { InitialAccessCheckout } from './components/payments/InitialAccessCheckout.tsx';
import { ApplicationStatusScreen } from './components/auth/ApplicationStatusScreen.tsx';
import { Header } from './components/Header.tsx';
import { BottomNav, TabType } from './components/BottomNav.tsx';
import { HomeTab } from './pages/HomeTab.tsx';
import { ProgressTab } from './pages/ProgressTab.tsx';
import { CommunityTab } from './pages/CommunityTab.tsx';
import { ProfileTab } from './pages/ProfileTab.tsx';
import { AdminTab } from './pages/AdminTab.tsx';
import { EmergencyModal } from './components/EmergencyModal.tsx';
import { CheckInModal } from './components/CheckInModal.tsx';
import { setupTelegramBackButton } from './utils/telegram.ts';
import { AppRoute, normalizeRoutePath, resolveAdminRouteDecision } from './utils/adminRouting.ts';
import { AlertCircle, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';

function MainApp() {
  const { 
    user, 
    isAdmin, 
    isApplicationApproved, 
    isInitialAccessPaid,
    isMembershipExpired,
    isLoading, 
    roleLookupError,
    refreshUser,
    logout
  } = useAuth();

  const [route, setRoute] = useState<AppRoute>(() =>
    normalizeRoutePath(window.location.pathname, window.location.search)
  );
  const [activeTab, setActiveTab] = useState<TabType | 'admin'>('home');
  const [isEmergencyOpen, setIsEmergencyOpen] = useState(false);
  const [isCheckinOpen, setIsCheckinOpen] = useState(false);

  const navigate = useCallback((to: AppRoute, replace = false) => {
    if (window.location.pathname !== to || window.location.search.includes('admin=1')) {
      if (replace) {
        window.history.replaceState({}, '', to);
      } else {
        window.history.pushState({}, '', to);
      }
    }
    setRoute(to);
  }, []);

  // Listen to browser back/forward history changes
  useEffect(() => {
    const handlePopState = () => {
      setRoute(normalizeRoutePath(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Normalize legacy ?admin=1 or /admin/dashboard URLs cleanly
  useEffect(() => {
    const normalized = normalizeRoutePath(window.location.pathname, window.location.search);
    if (window.location.pathname !== normalized || window.location.search.includes('admin=1')) {
      window.history.replaceState({}, '', normalized);
      setRoute(normalized);
    }
  }, []);

  const adminDecision = resolveAdminRouteDecision({
    route,
    isLoading,
    user,
    roleLookupError
  });

  // Redirect between /admin/login <-> /admin based on strict verified role state
  useEffect(() => {
    if (adminDecision === 'redirect_admin_dashboard') {
      navigate('/admin', true);
    } else if (adminDecision === 'redirect_admin_login') {
      navigate('/admin/login', true);
    }
  }, [adminDecision, navigate]);

  // Synchronize native Telegram BackButton where running in WebApp
  useEffect(() => {
    if (isEmergencyOpen) {
      setupTelegramBackButton(() => setIsEmergencyOpen(false));
    } else if (isCheckinOpen) {
      setupTelegramBackButton(() => setIsCheckinOpen(false));
    } else if (route === '/admin') {
      setupTelegramBackButton(() => {
        setActiveTab('profile');
        navigate('/');
      });
    } else {
      setupTelegramBackButton(undefined);
    }

    return () => {
      setupTelegramBackButton(undefined);
    };
  }, [isEmergencyOpen, isCheckinOpen, route, navigate]);

  // Guard admin tab on non-admin routes
  useEffect(() => {
    if (activeTab === 'admin' && !isAdmin) {
      setActiveTab('profile');
    }
  }, [activeTab, isAdmin]);

  if (isLoading || adminDecision === 'redirect_admin_dashboard') {
    return (
      <div className="min-h-screen bg-[#0E1115] flex flex-col items-center justify-center space-y-3.5 p-4 text-center">
        <div className="w-12 h-12 rounded-xl bg-[#151921] border border-white/[0.08] flex items-center justify-center">
          <span className="font-display text-xl font-bold text-[#25B889]">ڕ</span>
        </div>
        <div className="space-y-0.5">
          <h2 className="font-display text-sm font-semibold text-[#F2F4F7]">کورد ڕیسێت</h2>
          <p className="text-[11px] text-[#8B93A1]">پلاتفۆرمی خۆڕێکخستنەوە</p>
        </div>
      </div>
    );
  }

  // Protected Admin Route: Real Supabase role lookup error (never silently fall back to 'user')
  if (adminDecision === 'role_error' || (roleLookupError && route !== '/')) {
    return (
      <div className="min-h-screen bg-[#080A0D] text-[#F2F4F7] flex flex-col justify-center items-center p-4 font-sans" dir="rtl">
        <div className="w-full max-w-sm bg-[#151921] border border-rose-500/25 rounded-2xl p-5 space-y-4 text-right">
          <div className="flex items-center gap-2 text-rose-400">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <h2 className="text-sm font-bold text-[#F2F4F7]">هەڵە لە پشکنینی دەسەڵاتی سەرپەرشتیار</h2>
          </div>
          <p className="text-xs text-rose-200 leading-relaxed break-words bg-[#0E1115] border border-white/[0.07] rounded-xl p-3">
            {roleLookupError}
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => refreshUser()}
              className="flex-1 py-2.5 px-3 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>دووبارە پشکنین</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/admin/login', true);
              }}
              className="flex-1 py-2.5 px-3 bg-[#0E1115] hover:bg-[#1C212C] border border-white/[0.08] text-[#D1D5DB] font-semibold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>دەرچوون</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Protected Admin Route: Non-admin authenticated user attempting /admin or /admin/login
  if (adminDecision === 'access_denied') {
    return (
      <div className="min-h-screen bg-[#080A0D] text-[#F2F4F7] flex flex-col justify-center items-center p-4 font-sans" dir="rtl">
        <div className="w-full max-w-sm bg-[#151921] border border-rose-500/25 rounded-2xl p-5 space-y-4 text-center">
          <div className="w-11 h-11 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-[#F2F4F7]">دەسەڵاتی سەرپەرشتیار بوونی نییە</h2>
            <p className="text-xs text-[#8B93A1] leading-relaxed">
              ئەم هەژمارە ({user?.email || user?.username}) دەسەڵاتی <span className="font-mono text-rose-300">admin</span> لە <span className="font-mono text-[#D1D5DB]">user_roles</span> نییە و ناتوانێت بچێتە پانێڵی سەرپەرشتیار.
            </p>
          </div>
          <div className="space-y-2 pt-2">
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/admin/login', true);
              }}
              className="w-full py-2.5 px-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>دەرچوون و چوونەژوورەوە بە هەژماری Admin</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/', true)}
              className="w-full py-2.5 px-3 bg-[#0E1115] hover:bg-[#1C212C] border border-white/[0.08] text-[#D1D5DB] font-semibold rounded-xl text-xs cursor-pointer"
            >
              گەڕانەوە بۆ پەڕەی بەکارهێنەر
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 1. Dedicated Administrator Login Route (/admin/login or unauthenticated /admin redirect)
  if (adminDecision === 'render_admin_login' || adminDecision === 'redirect_admin_login') {
    return (
      <AdminLoginView
        onBackToUserAuth={() => navigate('/')}
        onSuccess={() => navigate('/admin', true)}
      />
    );
  }

  // 2. Protected Administrator Dashboard Route (/admin)
  if (adminDecision === 'render_admin_dashboard' && user?.role === 'admin') {
    return (
      <div className="min-h-[100dvh] w-full bg-[#080A0D] text-[#F2F4F7] flex justify-center font-sans selection:bg-[#25B889] selection:text-[#06130E] overflow-x-hidden">
        <div className="w-full max-w-[430px] min-h-[100dvh] bg-[#0E1115] border-x border-white/[0.06] flex flex-col relative">
          <Header
            onOpenEmergency={() => setIsEmergencyOpen(true)}
            onOpenCheckin={() => setIsCheckinOpen(true)}
            activeTab="admin"
          />
          <main className="flex-1 w-full px-3.5 pt-2 pb-[max(6.5rem,calc(env(safe-area-inset-bottom)+5.5rem))]">
            <AdminTab
              onBack={() => {
                setActiveTab('profile');
                navigate('/');
              }}
              onLogout={async () => {
                await logout();
                navigate('/admin/login', true);
              }}
            />
          </main>
          <BottomNav
            activeTab="profile"
            onChangeTab={(tab) => {
              setActiveTab(tab);
              navigate('/');
            }}
          />
        </div>
        <EmergencyModal isOpen={isEmergencyOpen} onClose={() => setIsEmergencyOpen(false)} />
        <CheckInModal isOpen={isCheckinOpen} onClose={() => setIsCheckinOpen(false)} />
      </div>
    );
  }

  // 3. Normal User Portal Auth Screen (/)
  if (!user) {
    return <AuthView onNavigateAdmin={() => navigate('/admin/login')} />;
  }

  // 4. Mandatory password change if set by admin
  if (user.mustChangePassword) {
    return <MandatoryPasswordChangeScreen />;
  }

  // 5. Admin users on normal user routes bypass onboarding & payment gates
  if (isAdmin) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#080A0D] text-[#F2F4F7] flex justify-center font-sans selection:bg-[#25B889] selection:text-[#06130E] overflow-x-hidden">
        <div className="w-full max-w-[430px] min-h-[100dvh] bg-[#0E1115] border-x border-white/[0.06] flex flex-col relative">
          <Header
            onOpenEmergency={() => setIsEmergencyOpen(true)}
            onOpenCheckin={() => setIsCheckinOpen(true)}
            activeTab={activeTab}
          />
          <main className="flex-1 w-full px-3.5 pt-2 pb-[max(6.5rem,calc(env(safe-area-inset-bottom)+5.5rem))]">
            {activeTab === 'home' && (
              <HomeTab
                onOpenCheckin={() => setIsCheckinOpen(true)}
                onOpenEmergency={() => setIsEmergencyOpen(true)}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            )}
            {activeTab === 'progress' && (
              <ProgressTab
                onNavigateTab={(tab) => setActiveTab(tab)}
                onOpenCheckin={() => setIsCheckinOpen(true)}
              />
            )}
            {activeTab === 'community' && <CommunityTab />}
            {activeTab === 'profile' && (
              <ProfileTab onOpenAdmin={() => navigate('/admin')} />
            )}
            {activeTab === 'admin' && (
              <AdminTab
                onBack={() => setActiveTab('profile')}
                onLogout={async () => {
                  await logout();
                  navigate('/admin/login', true);
                }}
              />
            )}
          </main>
          <BottomNav
            activeTab={activeTab === 'admin' ? 'profile' : activeTab}
            onChangeTab={(tab) => setActiveTab(tab)}
          />
        </div>
        <EmergencyModal isOpen={isEmergencyOpen} onClose={() => setIsEmergencyOpen(false)} />
        <CheckInModal isOpen={isCheckinOpen} onClose={() => setIsCheckinOpen(false)} />
      </div>
    );
  }

  // 6. Gate: First-time Onboarding Questionnaire (6 questions)
  if (!user.onboardingCompleted) {
    return (
      <OnboardingFlow
        onComplete={() => {
          refreshUser();
        }}
      />
    );
  }

  // 7. Gate: Payment Screen OR Waiting for Administrator Approval
  //    - Admin-approved users (free invite OR paid) bypass both gates immediately
  //    - Pending unpaid users see InitialAccessCheckout after onboarding (while already visible to Admin)
  //    - Paid pending, rejected, suspended, or expired users see ApplicationStatusScreen
  if (!isApplicationApproved) {
    if (
      user.applicationStatus === 'rejected' ||
      user.applicationStatus === 'suspended' ||
      isMembershipExpired ||
      isInitialAccessPaid
    ) {
      return <ApplicationStatusScreen />;
    }
    return <InitialAccessCheckout onPaymentSuccess={() => refreshUser()} />;
  }

  return (
    <div className="min-h-[100dvh] w-full bg-[#080A0D] text-[#F2F4F7] flex justify-center font-sans selection:bg-[#25B889] selection:text-[#06130E] overflow-x-hidden">
      {/* Centered Mobile App Shell */}
      <div className="w-full max-w-[430px] min-h-[100dvh] bg-[#0E1115] border-x border-white/[0.06] flex flex-col relative">
        {/* Mobile Header */}
        <Header
          onOpenEmergency={() => setIsEmergencyOpen(true)}
          onOpenCheckin={() => setIsCheckinOpen(true)}
          activeTab={activeTab}
        />

        {/* Scrollable Mobile Content */}
        <main className="flex-1 w-full px-3.5 pt-2 pb-[max(6.5rem,calc(env(safe-area-inset-bottom)+5.5rem))]">
          {activeTab === 'home' && (
            <HomeTab
              onOpenCheckin={() => setIsCheckinOpen(true)}
              onOpenEmergency={() => setIsEmergencyOpen(true)}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'progress' && (
            <ProgressTab
              onNavigateTab={(tab) => setActiveTab(tab)}
              onOpenCheckin={() => setIsCheckinOpen(true)}
            />
          )}

          {activeTab === 'community' && <CommunityTab />}

          {activeTab === 'profile' && (
            <ProfileTab onOpenAdmin={() => navigate('/admin')} />
          )}
        </main>

        {/* Single Mobile Bottom Navigation Bar (4 Items) */}
        <BottomNav
          activeTab={activeTab === 'admin' ? 'profile' : activeTab}
          onChangeTab={(tab) => setActiveTab(tab)}
        />
      </div>

      {/* Universal Modals */}
      <EmergencyModal
        isOpen={isEmergencyOpen}
        onClose={() => setIsEmergencyOpen(false)}
      />

      <CheckInModal
        isOpen={isCheckinOpen}
        onClose={() => setIsCheckinOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainApp />
    </AuthProvider>
  );
}
