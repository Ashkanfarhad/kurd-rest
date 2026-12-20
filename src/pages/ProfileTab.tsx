import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  ShieldCheck,
  Star,
  Bell,
  Download,
  Trash2,
  UserCog,
  Clock,
  ClipboardList,
  X,
  LogOut,
  Send,
  ChevronLeft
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
      setActionFeedback({ type: 'success', text: 'داتاکانت بە سەرکەوتوویی دابەزێنران.' });
      setTimeout(() => setActionFeedback(null), 3500);
      triggerHaptic('success');
    } catch (err: any) {
      triggerHaptic('error');
      setActionFeedback({
        type: 'error',
        text: String(err?.message || '').includes('API_UNAVAILABLE')
          ? 'داگرتنی داتا لەم دۆخەدا بەردەست نییە.'
          : 'نەتوانرا داتاکانت دابەزێنرێن.'
      });
      setTimeout(() => setActionFeedback(null), 4500);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    const confirmed = window.confirm('ئایا دڵنیایت لە سڕینەوەی هەمیشەیی هەژمارەکەت؟');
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
          ? 'بۆ سڕینەوەی هەمیشەیی هەژمار تکایە پەیوەندی بە بەڕێوەبەرەوە بکە.'
          : (err?.message || 'نەتوانرا هەژمارەکەت بسڕدرێتەوە.')
      });
      setTimeout(() => setActionFeedback(null), 5000);
    } finally {
      setIsDeleting(false);
    }
  };

  const isPremium = user?.membership?.tier === 'premium';
  const membershipStartDate = user?.membership?.startDate;
  const membershipValidUntil = user?.membership?.validUntil;
  const remainingDays = getRemainingMembershipDays(membershipValidUntil);

  return (
    <div className="space-y-5 text-right pb-4">
      <div className="pt-2 px-1 flex items-center justify-between gap-2">
        <h1 className="text-[22px] font-bold text-[#F2F4F7]">هەژمار</h1>
        {user?.role === 'admin' && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onOpenAdmin();
            }}
            className="px-3.5 h-9 bg-[#25B889]/12 hover:bg-[#25B889]/20 text-[#25B889] rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <UserCog className="w-4 h-4" />
            <span>بەڕێوەبەر</span>
          </button>
        )}
      </div>

      {actionFeedback && (
        <div
          className={`p-3 rounded-xl text-xs text-center ${
            actionFeedback.type === 'error'
              ? 'bg-rose-500/10 text-rose-300'
              : 'bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {actionFeedback.text}
        </div>
      )}

      {/* Clean Profile Card */}
      <div className="bg-[#131720] rounded-2xl p-5 space-y-5">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#0B0E13] flex items-center justify-center font-bold text-lg text-[#25B889] shrink-0">
            {user?.firstName?.[0] || 'ڕ'}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#F2F4F7] truncate">
              {user?.firstName} {user?.lastName || ''}
            </h2>
            <p className="text-xs text-[#8B93A1] truncate mt-0.5" dir="ltr">
              {user?.email || (user?.username ? `@${user.username}` : '')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-x-reverse divide-white/[0.06] pt-4 border-t border-white/[0.06] text-center">
          <div>
            <span className="font-num text-xl font-bold text-[#25B889] block leading-tight">{user?.streakDays ?? 0}</span>
            <span className="text-xs text-[#8B93A1] block mt-0.5">ڕۆژی ئێستا</span>
          </div>
          <div>
            <span className="font-num text-xl font-bold text-[#F2F4F7] block leading-tight">{user?.bestStreak ?? 0}</span>
            <span className="text-xs text-[#8B93A1] block mt-0.5">بەرزترین</span>
          </div>
          <div>
            <span className="font-num text-xl font-bold text-[#F2F4F7] block leading-tight">{user?.totalCheckins ?? 0}</span>
            <span className="text-xs text-[#8B93A1] block mt-0.5">پشکنین</span>
          </div>
        </div>
      </div>

      {/* Membership & Expiry (Strictly shown here on ProfileTab) */}
      <div className="bg-[#131720] rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <Star className={`w-5 h-5 ${isPremium ? 'text-amber-400 fill-amber-400' : 'text-[#6B7280]'}`} />
              <div>
                <span className="text-sm font-semibold text-[#F2F4F7] block">
                  {isPremium ? 'ئەندامێتی پریمیۆم' : 'ئەندامێتی بنەڕەتی'}
                </span>
                {membershipValidUntil && remainingDays !== null && (
                  <span
                    className={`text-xs font-medium block mt-0.5 ${
                      remainingDays === 0 ? 'text-rose-300' : remainingDays <= 3 ? 'text-amber-300' : 'text-[#25B889]'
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
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setShowCheckoutModal(true);
              }}
              className="h-9 px-3.5 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs rounded-xl transition-colors cursor-pointer shrink-0"
            >
              {isPremium ? 'نوێکردنەوە' : 'پریمیۆم'}
            </button>
          </div>

          {membershipValidUntil && (
            <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs text-[#8B93A1] flex-wrap">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#25B889] shrink-0" />
                تەواو دەبێت: <strong className="font-num text-[#F2F4F7]" dir="ltr">{membershipValidUntil}</strong>
              </span>
              {membershipStartDate && (
                <span>
                  دەستپێک: <span className="font-num" dir="ltr">{membershipStartDate}</span>
                </span>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleOpenOnboardingReview}
          className="w-full px-4 h-14 flex items-center justify-between hover:bg-[#1A202B] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3 text-sm font-medium text-[#E5E7EB]">
            <ClipboardList className="w-[18px] h-[18px] text-[#25B889]" />
            هەڵسەنگاندنی کەسی
          </span>
          <ChevronLeft className="w-4 h-4 text-[#6B7280]" />
        </button>

        {!user?.isAdultVerified && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setShowAdultModal(true);
            }}
            className="w-full px-4 h-14 flex items-center justify-between hover:bg-[#1A202B] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-[#E5E7EB]">
              <ShieldCheck className="w-[18px] h-[18px] text-amber-400" />
              پشتڕاستکردنەوەی تەمەن (١٨+)
            </span>
            <ChevronLeft className="w-4 h-4 text-[#6B7280]" />
          </button>
        )}
      </div>

      {/* Preferences */}
      <div className="bg-[#131720] rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
        <div className="px-4 h-14 flex items-center justify-between">
          <span className="flex items-center gap-3 text-sm font-medium text-[#E5E7EB]">
            <Bell className="w-[18px] h-[18px] text-[#25B889]" />
            ئاگاداری ڕۆژانە
          </span>
          <div className="flex items-center gap-2.5">
            {dailyReminder && (
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => {
                  const val = e.target.value;
                  setReminderTime(val);
                  handleUpdatePreferences({ reminderTime: val });
                }}
                className="bg-[#0B0E13] text-[#F2F4F7] px-2 h-8 rounded-lg text-xs font-num outline-none"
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
              className="accent-[#25B889] w-5 h-5 cursor-pointer"
            />
          </div>
        </div>

        <div className="px-4 h-14 flex items-center justify-between">
          <span className="text-sm font-medium text-[#E5E7EB]">پۆست بە ناوی خوازراو</span>
          <input
            type="checkbox"
            checked={anonymousCommunity}
            onChange={(e) => {
              const val = e.target.checked;
              setAnonymousCommunity(val);
              handleUpdatePreferences({ anonymousInCommunity: val });
            }}
            className="accent-[#25B889] w-5 h-5 cursor-pointer"
          />
        </div>
      </div>

      {/* Account Actions */}
      <div className="bg-[#131720] rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
        <a
          href={import.meta.env.VITE_TELEGRAM_CHANNEL_URL || 'https://t.me/kurdreset'}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => triggerHaptic('selection')}
          className="w-full px-4 h-14 flex items-center justify-between hover:bg-[#1A202B] transition-colors"
        >
          <span className="flex items-center gap-3 text-sm font-medium text-[#E5E7EB]">
            <Send className="w-[18px] h-[18px] text-[#25B889]" />
            کەناڵی تێلێگرام
          </span>
          <ChevronLeft className="w-4 h-4 text-[#6B7280]" />
        </a>

        <button
          type="button"
          onClick={handleExportData}
          disabled={isExporting}
          className="w-full px-4 h-14 flex items-center justify-between hover:bg-[#1A202B] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3 text-sm font-medium text-[#E5E7EB]">
            <Download className="w-[18px] h-[18px] text-[#8B93A1]" />
            داگرتنی داتاکانم
          </span>
          <ChevronLeft className="w-4 h-4 text-[#6B7280]" />
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('medium');
            logout();
          }}
          className="w-full px-4 h-14 flex items-center justify-between hover:bg-[#1A202B] transition-colors cursor-pointer text-amber-300"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            <LogOut className="w-[18px] h-[18px]" />
            چوونەدەرەوە
          </span>
        </button>

        <button
          type="button"
          onClick={handleDeleteAccount}
          disabled={isDeleting}
          className="w-full px-4 h-14 flex items-center justify-between hover:bg-[#1A202B] transition-colors cursor-pointer text-rose-300"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            <Trash2 className="w-[18px] h-[18px]" />
            سڕینەوەی هەژمار
          </span>
        </button>
      </div>

      <p className="px-1 text-center text-xs text-[#6B7280] leading-relaxed">
        کورد ڕیسێت پلاتفۆرمێکی خۆڕێکخستنەوەیە و جێگرەوەی ڕاوێژی پزیشکی نییە.
      </p>

      <PaymentCheckoutModal
        isOpen={showCheckoutModal}
        onClose={() => setShowCheckoutModal(false)}
      />

      <AdultVerificationModal
        isOpen={showAdultModal}
        onClose={() => setShowAdultModal(false)}
      />

      {showOnboardingModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" dir="rtl">
          <div className="bg-[#131720] rounded-3xl w-full max-w-md p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <h3 className="text-base font-bold text-[#F2F4F7]">هەڵسەنگاندنی کەسی</h3>
              <button
                type="button"
                onClick={() => setShowOnboardingModal(false)}
                className="w-9 h-9 rounded-xl hover:bg-[#1A202B] flex items-center justify-center text-[#8B93A1] hover:text-[#F2F4F7] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-3 flex-1 text-right text-sm">
              {isLoadingOnboarding ? (
                <div className="py-10 text-center text-[#8B93A1]">بارکردن...</div>
              ) : !onboardingData ? (
                <div className="py-10 text-center text-[#8B93A1]">هیچ وەڵامێک تۆمار نەکراوە.</div>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  <div className="py-3 space-y-1">
                    <span className="text-xs text-[#8B93A1] block">١. مەبەستی سەرەکی</span>
                    <span className="font-semibold text-[#F2F4F7] block">{onboardingData.primaryGoalKu}</span>
                  </div>
                  <div className="py-3 space-y-1">
                    <span className="text-xs text-[#8B93A1] block">٢. کاتی سەخت</span>
                    <span className="font-semibold text-[#F2F4F7] block">{onboardingData.screenTimeHoursKu}</span>
                  </div>
                  <div className="py-3 space-y-1">
                    <span className="text-xs text-[#8B93A1] block">٣. کاریگەری</span>
                    <span className="font-semibold text-[#F2F4F7] block">{onboardingData.contentCategoryKu}</span>
                  </div>
                  <div className="py-3 space-y-1">
                    <span className="text-xs text-[#8B93A1] block">٤. لایەنی باشترکردن</span>
                    <span className="font-semibold text-[#F2F4F7] block">{onboardingData.sleepImpactLevelKu}</span>
                  </div>
                  <div className="py-3 space-y-1.5">
                    <span className="text-xs text-[#8B93A1] block">٥. ئامانجەکان</span>
                    <p className="font-semibold text-[#25B889] leading-relaxed">
                      {onboardingData.desiredSupportKu?.join(' · ')}
                    </p>
                  </div>
                  <div className="py-3 space-y-1">
                    <span className="text-xs text-[#8B93A1] block">٦. پشتیوانی دڵخواز</span>
                    <span className="font-semibold text-[#F2F4F7] block">{onboardingData.commitmentLevelKu}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
