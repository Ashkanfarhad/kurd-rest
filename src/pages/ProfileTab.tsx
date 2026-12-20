import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { 
  ShieldCheck, 
  Star, 
  Bell, 
  Download, 
  Trash2, 
  HeartHandshake, 
  UserCog,
  CheckCircle2,
  Clock,
  ClipboardList,
  X
} from 'lucide-react';
import { api } from '../services/api.ts';
import { dbService } from '../services/supabaseService.ts';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { triggerHaptic } from '../utils/telegram.ts';
import { getRemainingMembershipDays } from '../utils/date.ts';
import { PaymentCheckoutModal } from '../components/PaymentCheckoutModal.tsx';
import { AdultVerificationModal } from '../components/AdultVerificationModal.tsx';
import { OnboardingResponse } from '../types/index.ts';

interface ProfileTabProps {
  onOpenAdmin: () => void;
}

export const ProfileTab: React.FC<ProfileTabProps> = ({ onOpenAdmin }) => {
  const { user, updateUser, logout, refreshUser } = useAuth();
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [showAdultModal, setShowAdultModal] = useState(false);
  const [showOnboardingModal, setShowOnboardingModal] = useState(false);
  const [onboardingData, setOnboardingData] = useState<OnboardingResponse | null>(null);
  const [isLoadingOnboarding, setIsLoadingOnboarding] = useState(false);
  const [reminderTime, setReminderTime] = useState(user?.preferences?.reminderTime || '21:30');
  const [dailyReminder, setDailyReminder] = useState(user?.preferences?.dailyReminder ?? true);
  const [anonymousCommunity, setAnonymousCommunity] = useState(user?.preferences?.anonymousInCommunity ?? true);
  const [isExporting, setIsExporting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    refreshUser().catch(() => {});
  }, []);

  const handleOpenOnboardingReview = async () => {
    setShowOnboardingModal(true);
    setIsLoadingOnboarding(true);
    triggerHaptic('selection');
    try {
      if (isSupabaseConfigured() && user?.id) {
        const response = await dbService.fetchOnboardingResponse(user.id);
        setOnboardingData(response);
      } else {
        const res = await api.getOnboarding();
        if (res.response) {
          setOnboardingData(res.response);
        }
      }
    } catch (err) {
      console.error('Failed to load user onboarding responses:', err);
    } finally {
      setIsLoadingOnboarding(false);
    }
  };

  const handleUpdatePreferences = async (newPref: any) => {
    try {
      await updateUser({
        preferences: {
          ...(user?.preferences || {
            dailyReminder: true,
            reminderTime: '21:30',
            anonymousInCommunity: true,
            allowAudioReflections: true
          }),
          ...newPref
        }
      });
      triggerHaptic('success');
    } catch (err) {
      console.error('Error updating preferences:', err);
    }
  };

  const handleExportData = async () => {
    setIsExporting(true);
    triggerHaptic('medium');
    try {
      let data: any;
      if (isSupabaseConfigured() && user?.id) {
        const [checkins, onboarding] = await Promise.all([
          dbService.fetchCheckins(user.id).catch(() => []),
          dbService.fetchOnboardingResponse(user.id).catch(() => null),
        ]);
        data = {
          exportedAt: new Date().toISOString(),
          profile: {
            id: user.id,
            firstName: user.firstName,
            lastName: user.lastName,
            email: user.email,
            phoneNumber: user.phoneNumber,
            streakDays: user.streakDays,
            bestStreak: user.bestStreak,
            totalCheckins: user.totalCheckins,
            isAdultVerified: user.isAdultVerified,
            membership: user.membership,
            preferences: user.preferences,
          },
          onboarding,
          checkins,
        };
      } else {
        data = await api.exportData();
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kurd_reset_data_${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setActionFeedback({ type: 'success', text: 'داتاکانت بە سەرکەوتوویی دابەزێنران' });
      setTimeout(() => setActionFeedback(null), 3500);
      triggerHaptic('success');
    } catch (err: any) {
      triggerHaptic('error');
      setActionFeedback({
        type: 'error',
        text: String(err?.message || '').includes('API_UNAVAILABLE')
          ? 'داگرتنی داتا لەم دۆخەدا بەردەست نییە. تکایە دواتر هەوڵبدەرەوە.'
          : 'نەتوانرا داتاکانت دابەزێنرێن. تکایە دووبارە هەوڵبدەرەوە.'
      });
      setTimeout(() => setActionFeedback(null), 4500);
      console.error(err.message);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    const confirmed = window.confirm('ئایا دڵنیایت لە سڕینەوەی هەمیشەیی هەژمارەکەت؟ ئەم کارە ناگەڕێتەوە.');
    if (!confirmed) return;

    setIsDeleting(true);
    triggerHaptic('warning');
    try {
      await api.deleteAccount();
      triggerHaptic('success');
      await logout();
    } catch (err: any) {
      triggerHaptic('error');
      const isStaticHost = String(err?.message || '').includes('API_UNAVAILABLE');
      setActionFeedback({
        type: 'error',
        text: isStaticHost
          ? 'بۆ سڕینەوەی هەمیشەیی هەژمارەکەت تکایە پەیوەندی بە بەڕێوەبەرەوە بکە لە ڕێگەی کەناڵی پشتیوانی.'
          : (err?.message || 'نەتوانرا هەژمارەکەت بسڕدرێتەوە. تکایە دووبارە هەوڵبدەرەوە.')
      });
      setTimeout(() => setActionFeedback(null), 5000);
      console.error(err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  const isPremium = user?.membership?.tier === 'premium';
  const membershipStartDate = user?.membership?.startDate;
  const membershipValidUntil = user?.membership?.validUntil;
  const remainingDays = getRemainingMembershipDays(membershipValidUntil);

  return (
    <div className="space-y-4 text-right">
      {/* Header */}
      <div className="pt-1 px-0.5">
        <h1 className="font-display text-lg font-semibold text-[#F2F4F7] tracking-tight">هەژمار و ڕێکخستن</h1>
        <p className="text-xs text-[#8B93A1]">
          بەڕێوەبردنی زانیاری کەسی، ئەندامێتی، و پاراستنی داتا
        </p>
      </div>

      {actionFeedback && (
        <div
          className={`p-3 rounded-xl text-xs text-center border ${
            actionFeedback.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
              : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
          }`}
        >
          {actionFeedback.text}
        </div>
      )}

      {/* 1. Profile Summary Card */}
      <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0E1115] border border-white/[0.08] flex items-center justify-center font-display font-bold text-base text-[#25B889]">
              {user?.firstName?.[0] || 'ڕ'}
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-sm font-semibold text-[#F2F4F7]">
                  {user?.firstName} {user?.lastName || ''}
                </h2>
                {isPremium && (
                  <span className="text-[11px] font-medium text-amber-300">
                    · پریمیۆم
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#8B93A1] font-mono mt-0.5">
                {user?.username ? `@${user.username}` : user?.email || `ئەندامی #${user?.id.slice(-6)}`}
              </p>
            </div>
          </div>

          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onOpenAdmin();
              }}
              className="px-3 py-1.5 bg-[#25B889]/10 hover:bg-[#25B889]/20 text-[#25B889] border border-[#25B889]/25 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <UserCog className="w-3.5 h-3.5" />
              <span>Admin</span>
            </button>
          )}
        </div>

        {/* Hairline-Divided Stat Strip (Zero Nested Boxes) */}
        <div className="grid grid-cols-3 divide-x divide-x-reverse divide-white/[0.07] pt-3 border-t border-white/[0.06] text-center">
          <div className="px-2">
            <span className="font-num text-xl font-bold text-[#25B889] block leading-tight">{user?.streakDays ?? 0}</span>
            <span className="text-[10.5px] text-[#8B93A1] mt-0.5 block">ڕۆژی ئێستا</span>
          </div>
          <div className="px-2">
            <span className="font-num text-xl font-bold text-amber-300 block leading-tight">{user?.bestStreak ?? 0}</span>
            <span className="text-[10.5px] text-[#8B93A1] mt-0.5 block">بەرزترین</span>
          </div>
          <div className="px-2">
            <span className="font-num text-xl font-bold text-[#F2F4F7] block leading-tight">{user?.totalCheckins ?? 0}</span>
            <span className="text-[10.5px] text-[#8B93A1] mt-0.5 block">پشکنینەکان</span>
          </div>
        </div>
      </div>

      {/* 2. Group: ئەندامێتی و ناسنامە */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-semibold text-[#8B93A1] px-1 block">ئەندامێتی و ناسنامە</span>
        <div className="bg-[#151921] border border-white/[0.07] rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
          {/* Membership Row */}
          <div className="p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Star className={`w-4 h-4 ${isPremium ? 'text-amber-400 fill-amber-400' : 'text-[#6B7280]'}`} />
                <div>
                  <span className="text-[13px] font-semibold text-[#F2F4F7] block">
                    {isPremium ? 'ئەندامێتی پریمیۆم' : 'ئەندامێتی بنەڕەتی'}
                  </span>
                  <span className="text-[11px] text-[#8B93A1]">
                    {isPremium ? 'تەواوی بەشەکان کراوەن' : 'دەستگەیشتن بە وانەکانی سەرەتا'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setShowCheckoutModal(true);
                }}
                className="py-1.5 px-3 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-[11px] rounded-lg transition-colors active:scale-[0.98] cursor-pointer shrink-0"
              >
                {isPremium ? 'نوێکردنەوە' : 'پریمیۆم'}
              </button>
            </div>

            {membershipValidUntil && (
              <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-[11px] text-[#8B93A1]">
                  <Clock className="w-3.5 h-3.5 text-[#25B889] shrink-0" />
                  <span>
                    تەواو دەبێت لە:{' '}
                    <strong className="font-num font-semibold text-[#F2F4F7]" dir="ltr">
                      {membershipValidUntil}
                    </strong>
                  </span>
                  {membershipStartDate && (
                    <span className="text-[#6B7280] hidden xs:inline">
                      (دەستپێک: <span className="font-num" dir="ltr">{membershipStartDate}</span>)
                    </span>
                  )}
                </div>

                {remainingDays !== null && (
                  <span
                    className={`font-num text-[11px] font-semibold ${
                      remainingDays === 0
                        ? 'text-rose-300'
                        : remainingDays <= 3
                        ? 'text-amber-300'
                        : 'text-[#25B889]'
                    }`}
                  >
                    {remainingDays === 0
                      ? 'ماوەکەی تەواو بووە'
                      : remainingDays === 1
                      ? 'ئەمڕۆ کۆتا ڕۆژە'
                      : `${remainingDays} ڕۆژ ماوە`}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Adult Verification Row */}
          <div className="p-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#25B889]" />
              <div>
                <span className="text-[13px] font-semibold text-[#F2F4F7] block">تەمەنی سەروو ١٨ ساڵ</span>
                <span className="text-[11px] text-[#8B93A1]">
                  {user?.isAdultVerified ? 'پشتڕاستکراوەتەوە (١٨+)' : 'پێویستە بۆ بەشەکانی چاکسازی'}
                </span>
              </div>
            </div>

            {user?.isAdultVerified ? (
              <span className="text-[11px] font-semibold text-[#25B889]">
                پشتڕاستکراو
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setShowAdultModal(true);
                }}
                className="py-1.5 px-3 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/25 font-semibold text-[11px] rounded-lg cursor-pointer transition-colors shrink-0"
              >
                پشتڕاستکردنەوە
              </button>
            )}
          </div>

          {/* User's Own Onboarding Self-Assessment Row */}
          <div className="p-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <ClipboardList className="w-4 h-4 text-[#25B889]" />
              <div>
                <span className="text-[13px] font-semibold text-[#F2F4F7] block">هەڵسەنگاندنی کەسی</span>
                <span className="text-[11px] text-[#8B93A1]">
                  وەڵامەکانی فۆڕمی ٦ پرسیاری دەستپێک
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenOnboardingReview}
              className="py-1.5 px-3 bg-[#0E1115] hover:bg-[#1C212C] text-[#25B889] border border-white/[0.08] font-semibold text-[11px] rounded-lg cursor-pointer transition-colors shrink-0"
            >
              بینین
            </button>
          </div>
        </div>
      </div>

      {/* 3. Group: هەڵبژاردنەکان */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-semibold text-[#8B93A1] px-1 block">هەڵبژاردنەکان</span>
        <div className="bg-[#151921] border border-white/[0.07] rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
          {/* Daily Reminder Toggle */}
          <div className="p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Bell className="w-4 h-4 text-[#25B889]" />
              <span className="text-xs font-medium text-[#E5E7EB]">ئاگاداری ڕۆژانە بۆ پشکنین</span>
            </div>
            <div className="flex items-center gap-2">
              {dailyReminder && (
                <input
                  type="time"
                  value={reminderTime}
                  onChange={(e) => {
                    const val = e.target.value;
                    setReminderTime(val);
                    handleUpdatePreferences({ reminderTime: val });
                  }}
                  className="bg-[#0E1115] border border-white/[0.08] text-[#F2F4F7] px-2 py-1 rounded-lg text-[11px] font-num outline-none"
                />
              )}
              <input
                type="checkbox"
                checked={dailyReminder}
                onChange={(e) => {
                  const val = e.target.checked;
                  setDailyReminder(val);
                  handleUpdatePreferences({ dailyReminder: val });
                }}
                className="accent-[#25B889] w-4 h-4 cursor-pointer"
              />
            </div>
          </div>

          {/* Anonymity in Community */}
          <div className="p-3.5 flex items-center justify-between">
            <span className="text-xs font-medium text-[#E5E7EB]">پۆستکردن بە ناوی خوازراو</span>
            <input
              type="checkbox"
              checked={anonymousCommunity}
              onChange={(e) => {
                const val = e.target.checked;
                setAnonymousCommunity(val);
                handleUpdatePreferences({ anonymousInCommunity: val });
              }}
              className="accent-[#25B889] w-4 h-4 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* 4. Group: داتا و بەڕێوەبردن */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-semibold text-[#8B93A1] px-1 block">داتا و بەڕێوەبردن</span>
        <div className="bg-[#151921] border border-white/[0.07] rounded-2xl divide-y divide-white/[0.06] overflow-hidden text-xs">
          {/* Telegram Channel */}
          <div className="p-3.5 flex items-center justify-between">
            <div>
              <span className="text-[#E5E7EB] font-medium block">کەناڵی تێلێگرام</span>
              <span className="text-[11px] text-[#8B93A1]">بەرنامە و ڕێنماییەکان</span>
            </div>
            <a
              href={import.meta.env.VITE_TELEGRAM_CHANNEL_URL || 'https://t.me/kurdreset'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => triggerHaptic('selection')}
              className="py-1.5 px-3 bg-[#0E1115] hover:bg-[#1C212C] border border-white/[0.08] text-[#25B889] text-[11px] font-semibold rounded-lg transition-colors"
            >
              کەناڵ
            </a>
          </div>

          {/* Export Data */}
          <div className="p-3.5 flex items-center justify-between">
            <span className="text-[#8B93A1] text-xs">داگرتنی داتای پشکنینەکان</span>
            <button
              type="button"
              onClick={handleExportData}
              disabled={isExporting}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0E1115] border border-white/[0.08] hover:border-[#25B889]/50 text-[#E5E7EB] rounded-lg cursor-pointer transition-colors text-[11px] font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              <span>داگرتن</span>
            </button>
          </div>

          {/* Sign Out */}
          <div className="p-3.5 flex items-center justify-between">
            <span className="text-[#8B93A1] text-xs">چوونەدەرەوە لە هەژمار</span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                logout();
              }}
              className="px-3 py-1.5 bg-[#0E1115] border border-white/[0.08] hover:border-amber-400/50 text-amber-300 rounded-lg cursor-pointer transition-colors text-[11px] font-medium"
            >
              دەرچوون
            </button>
          </div>

          {/* Delete Account */}
          <div className="p-3.5 flex items-center justify-between">
            <span className="text-rose-300 text-xs">سڕینەوەی هەمیشەیی هەژمار</span>
            <button
              type="button"
              onClick={handleDeleteAccount}
              disabled={isDeleting}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/10 border border-rose-500/25 text-rose-300 rounded-lg hover:bg-rose-500/20 cursor-pointer transition-colors text-[11px] font-medium"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>سڕینەوە</span>
            </button>
          </div>
        </div>
      </div>

      {/* Clinical Disclaimer */}
      <p className="px-1 text-right text-[11px] text-[#6B7280] leading-relaxed">
        تێبینی: کورد ڕیسێت پلاتفۆرمێکی دیجیتاڵی خۆڕێکخستنەوەیە و جێگرەوەی ڕاوێژی پزیشکی نییە.
      </p>

      {/* Modals */}
      <PaymentCheckoutModal
        isOpen={showCheckoutModal}
        onClose={() => setShowCheckoutModal(false)}
      />

      <AdultVerificationModal
        isOpen={showAdultModal}
        onClose={() => setShowAdultModal(false)}
      />

      {/* Private Onboarding Review Modal */}
      {showOnboardingModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 selection:bg-[#25B889] selection:text-[#06130E] font-sans" dir="rtl">
          <div className="bg-[#151921] border border-white/[0.08] rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl relative max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#0E1115] border border-white/[0.08] flex items-center justify-center text-[#25B889]">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#F2F4F7]">هەڵسەنگاندنی کەسی</h3>
                  <p className="text-[11px] text-[#8B93A1]">وەڵامەکانت لە فۆڕمی شەش پرسیاری دەستپێک</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOnboardingModal(false)}
                className="w-8 h-8 rounded-lg bg-[#0E1115] hover:bg-[#1C212C] flex items-center justify-center text-[#8B93A1] hover:text-[#F2F4F7] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-3 flex-1 text-right text-xs pr-1">
              {isLoadingOnboarding ? (
                <div className="py-12 text-center text-[#8B93A1] space-y-2">
                  <div className="w-6 h-6 border-2 border-[#25B889] border-t-transparent rounded-full animate-spin mx-auto" />
                  <span className="text-[11px]">بارکردنی وەڵامە پارێزراوەکان...</span>
                </div>
              ) : !onboardingData ? (
                <div className="py-8 text-center text-[#8B93A1]">
                  هیچ وەڵامێک تۆمار نەکراوە بۆ ئەم هەژمارە.
                </div>
              ) : (
                <>
                  <div className="bg-[#0E1115] border border-white/[0.07] rounded-xl divide-y divide-white/[0.06]">
                    <div className="p-3 space-y-1">
                      <span className="text-[10.5px] text-[#6B7280] block font-num">١. مەبەستی سەرەکی لە بەکارهێنانی کورد ڕیسێت چییە؟</span>
                      <span className="font-semibold text-[#F2F4F7] text-xs block">{onboardingData.primaryGoalKu}</span>
                    </div>

                    <div className="p-3 space-y-1">
                      <span className="text-[10.5px] text-[#6B7280] block font-num">٢. چەند کاتژمێر لە ڕۆژێکدا شاشە بەکاردەهێنیت؟</span>
                      <span className="font-semibold text-[#F2F4F7] text-xs block font-num">{onboardingData.screenTimeHoursKu}</span>
                    </div>

                    <div className="p-3 space-y-1">
                      <span className="text-[10.5px] text-[#6B7280] block font-num">٣. کام جۆری ناوەڕۆک زۆرترین کاتت دەگرێت؟</span>
                      <span className="font-semibold text-[#F2F4F7] text-xs block">{onboardingData.contentCategoryKu}</span>
                    </div>

                    <div className="p-3 space-y-1">
                      <span className="text-[10.5px] text-[#6B7280] block font-num">٤. بەکارهێنانی شاشە چەندە کاریگەری لەسەر خەو و سەرنجت دروستکردووە؟</span>
                      <span className="font-semibold text-[#F2F4F7] text-xs block">{onboardingData.sleepImpactLevelKu}</span>
                    </div>

                    <div className="p-3 space-y-1.5">
                      <span className="text-[10.5px] text-[#6B7280] block font-num">٥. حەز دەکەیت چ جۆرە هاوکارییەکت هەبێت؟</span>
                      <div className="flex flex-wrap gap-1.5">
                        {onboardingData.desiredSupportKu?.map((item, idx) => (
                          <span key={idx} className="px-2 py-0.5 rounded-md bg-[#151921] text-[#25B889] border border-[#25B889]/25 text-[10.5px] font-medium">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="p-3 space-y-1">
                      <span className="text-[10.5px] text-[#6B7280] block font-num">٦. چەندە ئامادەیت بۆ دەستپێکردنی ڕێڕەوی ڕیسێت؟</span>
                      <span className="font-bold text-[#25B889] text-xs block">{onboardingData.commitmentLevelKu}</span>
                    </div>
                  </div>

                  <p className="text-[10.5px] text-[#6B7280] text-center pt-1.5">
                    ئەم داتایە تەنها بۆ خودی خۆتە و بەڕێوەبەر ناتوانێت وردەکارییەکەی ببینێت.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
