import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  CheckCircle2,
  ChevronLeft,
  AlertCircle,
  TrendingUp,
  Send
} from 'lucide-react';
import { DailyCheckIn } from '../types/index.ts';
import { api } from '../services/api.ts';
import { dbService } from '../services/supabaseService.ts';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { triggerHaptic } from '../utils/telegram.ts';
import { TabType } from '../components/BottomNav.tsx';
import { getBaghdadDateStr, calculateConsecutiveStreak } from '../utils/date.ts';
import { getNextCheckinCountdown, isCheckinUnlocked } from '../utils/checkinCycle.ts';
import { StreakProgress } from '../components/StreakProgress.tsx';

interface HomeTabProps {
  onOpenCheckin?: () => void;
  onOpenEmergency: () => void;
  onNavigateTab: (tab: TabType) => void;
}

export const HomeTab: React.FC<HomeTabProps> = ({
  onNavigateTab
}) => {
  const { user, patchUserLocal } = useAuth();
  const [checkins, setCheckins] = useState<DailyCheckIn[]>([]);
  const [todayCheckin, setTodayCheckin] = useState<DailyCheckIn | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [moodScore, setMoodScore] = useState<number>(3);
  const [energyScore, setEnergyScore] = useState<number>(3);
  const [focusScore, setFocusScore] = useState<number>(3);
  const [sleepScore, setSleepScore] = useState<number>(3);
  const [controlScore, setControlScore] = useState<number>(3);
  const [note, setNote] = useState<string>('');
  const [autoFilledNotice, setAutoFilledNotice] = useState<number>(0);

  const [todayStr, setTodayStr] = useState<string>(() => getBaghdadDateStr());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const telegramChannelUrl = import.meta.env.VITE_TELEGRAM_CHANNEL_URL || 'https://t.me/kurdreset';

  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      setIsLoading(true);
      try {
        let list: DailyCheckIn[] = [];
        if (isSupabaseConfigured() && user?.id) {
          list = await dbService.fetchCheckins(user.id);
        } else if (user?.id) {
          try {
            const res = await api.getCheckins();
            list = res.checkins || [];
          } catch {
            list = await dbService.fetchCheckins(user.id);
          }
        }

        if (!isMounted) return;

        // Automatically fill any missed past 24h day with moderate (3/5) and save it
        if (user?.id) {
          const fillRes = await dbService.autoFillMissedCheckins(
            user.id,
            list,
            user,
            user.timerStartedAt || user.joinedDate
          );
          if (!isMounted) return;
          list = fillRes.updatedCheckins;
          if (fillRes.createdCount > 0) {
            setAutoFilledNotice(fillRes.createdCount);
            patchUserLocal({
              streakDays: fillRes.updatedProfile.streakDays,
              bestStreak: fillRes.updatedProfile.bestStreak,
              totalCheckins: fillRes.updatedProfile.totalCheckins,
              lastCheckinDate: fillRes.updatedProfile.lastCheckinDate
            });
          }
        }

        setCheckins(list);
        const currentNow = Date.now();
        const found = list.find(c => c.date === todayStr);
        if (found && !isCheckinUnlocked(found, currentNow, todayStr)) {
          setTodayCheckin(found);
          setMoodScore(found.moodScore || 3);
          setEnergyScore(found.energyScore || 3);
          setFocusScore(found.focusScore || 3);
          setSleepScore(found.sleepScore || 3);
          setControlScore(found.controlScore || 3);
          setNote(found.notes || found.reflection || '');
        } else {
          setTodayCheckin(null);
          setMoodScore(3);
          setEnergyScore(3);
          setFocusScore(3);
          setSleepScore(3);
          setControlScore(3);
          setNote('');
        }
      } catch (err) {
        console.warn('Could not load checkins:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadData();

    return () => {
      isMounted = false;
    };
  }, [user?.id, todayStr]);

  // Live 1s check for day rollover / 24h cycle unlock + quiet countdown
  useEffect(() => {
    const tick = () => {
      const nextNow = Date.now();
      setNowMs(nextNow);
      const nextToday = getBaghdadDateStr(new Date(nextNow));
      if (nextToday !== todayStr) {
        setTodayStr(nextToday);
        return;
      }
      if (todayCheckin && isCheckinUnlocked(todayCheckin, nextNow, nextToday)) {
        setTodayCheckin(null);
        setMoodScore(3);
        setEnergyScore(3);
        setFocusScore(3);
        setSleepScore(3);
        setControlScore(3);
        setNote('');
      }
    };

    const interval = window.setInterval(tick, 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [todayStr, todayCheckin]);

  const nextCheckinCountdown = useMemo(
    () => getNextCheckinCountdown(todayCheckin, nowMs),
    [todayCheckin, nowMs]
  );

  const currentStreak = useMemo(() => {
    if (checkins.length > 0) {
      const calc = calculateConsecutiveStreak(checkins);
      return user?.streakDays !== undefined ? Math.max(user.streakDays, calc) : calc;
    }
    return user?.streakDays ?? 0;
  }, [checkins, user?.streakDays]);

  const hour = new Date().getHours();
  const greetingKu = hour < 12
    ? 'بەیانیت باش'
    : hour < 17
    ? 'ڕۆژت باش'
    : 'ئێوارەت باش';

  const handleSaveCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    const scores = [moodScore, energyScore, focusScore, sleepScore, controlScore];
    if (!scores.every(s => Number.isInteger(s) && s >= 1 && s <= 5)) {
      setSaveError('تکایە هەموو پێوەرەکان هەڵبژێرە.');
      return;
    }

    setIsSaving(true);
    triggerHaptic('medium');

    try {
      const isClean = controlScore >= 3;
      const moodMap: Record<number, DailyCheckIn['mood']> = {
        5: 'great',
        4: 'good',
        3: 'neutral',
        2: 'struggling',
        1: 'stressed'
      };
      const payload = {
        date: todayStr,
        mood: moodMap[moodScore] || 'good',
        moodScore,
        energyScore,
        focusScore,
        sleepScore,
        controlScore,
        notes: note.trim(),
        cleanDay: isClean
      };

      let savedCheckin: DailyCheckIn;
      if (user) {
        const sbRes = await dbService.saveCheckin(user.id, payload, user);
        savedCheckin = sbRes.checkin;
        patchUserLocal({
          streakDays: sbRes.updatedProfile.streakDays,
          bestStreak: sbRes.updatedProfile.bestStreak,
          totalCheckins: sbRes.updatedProfile.totalCheckins,
          lastCheckinDate: sbRes.updatedProfile.lastCheckinDate
        });
      } else {
        const res = await api.submitCheckin(payload);
        if (res.user) {
          patchUserLocal({
            streakDays: res.user.streakDays,
            bestStreak: res.user.bestStreak,
            totalCheckins: res.user.totalCheckins,
            lastCheckinDate: res.user.lastCheckinDate
          });
        }
        savedCheckin = res.checkin;
      }

      setTodayCheckin(savedCheckin);
      setAutoFilledNotice(0);
      setCheckins(prev => {
        const filtered = prev.filter(c => c.date !== todayStr);
        return [savedCheckin, ...filtered];
      });
      triggerHaptic('success');
    } catch (err: any) {
      console.error('Failed to save daily checkin:', err);
      triggerHaptic('warning');
      setSaveError(err?.message || 'نەتوانرا تۆمار بکرێت. تکایە دووبارە هەوڵبدەرەوە.');
    } finally {
      setIsSaving(false);
    }
  };

  const indicators = [
    { id: 'mood', titleKu: 'مۆد', value: moodScore, onChange: setMoodScore },
    { id: 'energy', titleKu: 'وزە', value: energyScore, onChange: setEnergyScore },
    { id: 'focus', titleKu: 'سەرنج', value: focusScore, onChange: setFocusScore },
    { id: 'sleep', titleKu: 'خەو', value: sleepScore, onChange: setSleepScore },
    { id: 'control', titleKu: 'کۆنترۆڵ', value: controlScore, onChange: setControlScore }
  ];

  const scoreLabelsKu: Record<number, string> = {
    1: 'زۆر کەم',
    2: 'کەم',
    3: 'مامناوەند',
    4: 'باش',
    5: 'زۆر باش'
  };

  return (
    <div className="space-y-6 text-right pb-4">

      {/* Calm Greeting */}
      <div className="pt-2 px-1 flex items-center justify-between gap-2">
        <h1 className="text-[22px] font-bold text-[#F2F4F7] tracking-tight">
          {greetingKu}، {user?.firstName || 'هاوڕێ'}
        </h1>
        {todayCheckin && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#25B889] whitespace-nowrap">
            <CheckCircle2 className="w-4 h-4" />
            تۆمارکراوە
          </span>
        )}
      </div>

      {/* Hero Streak Ring */}
      <StreakProgress
        currentStreak={currentStreak}
        bestStreak={user?.bestStreak ?? currentStreak}
        startedAt={user?.timerStartedAt}
        userId={user?.id}
      />

      {/* Subtle Auto-fill notice when a missed day was recorded as moderate */}
      {autoFilledNotice > 0 && !todayCheckin && (
        <div className="bg-[#131720] rounded-2xl px-4 py-3 text-xs text-[#9CA3AF] leading-relaxed">
          {autoFilledNotice === 1
            ? 'پشکنینی ڕۆژی ڕابردوو بە شێوەی ئۆتۆماتیکی وەک «مامناوەند» تۆمار کرا.'
            : `${autoFilledNotice} ڕۆژی ڕابردوو بە شێوەی ئۆتۆماتیکی وەک «مامناوەند» تۆمار کران.`}
        </div>
      )}

      {/* Daily Check-in */}
      {isLoading ? (
        <div className="bg-[#131720] rounded-2xl p-6 text-center text-sm text-[#8B93A1]">
          بارکردن...
        </div>
      ) : todayCheckin ? (
        <div className="bg-[#131720] rounded-2xl p-6 text-center space-y-4">
          <div className="w-11 h-11 rounded-full bg-[#25B889]/12 text-[#25B889] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#F2F4F7]">پشکنینی ئەمڕۆت تۆمار کرا</h2>
            <p className="text-[13px] text-[#8B93A1]">
              دەستخۆش بۆ بەردەوامبوونت. پشکنینی داهاتوو دوای{' '}
              <span dir="ltr" className="font-num font-semibold text-[#25B889]">
                {nextCheckinCountdown.clockText}
              </span>
            </p>
          </div>
          <div className="grid grid-cols-5 gap-2 pt-3 border-t border-white/[0.06]">
            {indicators.map((ind) => (
              <div key={ind.id} className="text-center">
                <span className="font-num text-lg font-bold text-[#F2F4F7] block leading-tight">
                  {ind.value}
                </span>
                <span className="text-[11px] text-[#8B93A1] block mt-0.5">
                  {ind.titleKu}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSaveCheckin} className="bg-[#131720] rounded-2xl p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#F2F4F7]">پشکنینی ئەمڕۆ</h2>
            <span className="text-xs text-[#8B93A1]">لە ١ تا ٥</span>
          </div>

          <div className="space-y-4">
            {indicators.map((ind) => (
              <div key={ind.id} className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-[#E5E7EB]">{ind.titleKu}</span>
                  <span className="text-xs font-medium text-[#25B889]">
                    {scoreLabelsKu[ind.value]}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((score) => {
                    const isSelected = ind.value === score;
                    return (
                      <button
                        key={score}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          ind.onChange(score);
                        }}
                        className={`h-11 rounded-xl font-num text-[15px] font-semibold transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#25B889] text-[#06130E]'
                            : 'bg-[#0B0E13] text-[#8B93A1] hover:text-[#F2F4F7] hover:bg-[#1A202B]'
                        }`}
                      >
                        {score}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="تێبینییەک بۆ ئەمڕۆ (ئارەزوومەندانە)"
            maxLength={150}
            className="w-full bg-[#0B0E13] rounded-xl px-4 h-12 text-sm text-[#F2F4F7] placeholder-[#6B7280] outline-none focus:ring-1 focus:ring-[#25B889] transition-shadow"
          />

          {saveError && (
            <div className="p-3 rounded-xl bg-rose-500/10 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="w-full h-12 rounded-xl text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 active:scale-[0.99] bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] disabled:opacity-60"
          >
            {isSaving ? 'تۆمار دەکرێت...' : 'تۆمارکردن'}
          </button>
        </form>
      )}

      {/* Simple Quick Links (Single Clean Group) */}
      <div className="bg-[#131720] rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            onNavigateTab('progress');
          }}
          className="w-full px-4 h-14 flex items-center justify-between text-right hover:bg-[#1A202B] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3 text-sm font-medium text-[#E5E7EB]">
            <TrendingUp className="w-[18px] h-[18px] text-[#25B889]" />
            بینینی پێشکەوتن
          </span>
          <ChevronLeft className="w-4 h-4 text-[#6B7280]" />
        </button>

        <a
          href={telegramChannelUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => triggerHaptic('selection')}
          className="w-full px-4 h-14 flex items-center justify-between text-right hover:bg-[#1A202B] transition-colors"
        >
          <span className="flex items-center gap-3 text-sm font-medium text-[#E5E7EB]">
            <Send className="w-[18px] h-[18px] text-[#25B889]" />
            کەناڵی تێلێگرام
          </span>
          <ChevronLeft className="w-4 h-4 text-[#6B7280]" />
        </a>
      </div>

    </div>
  );
};
