import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { 
  Smile, 
  Zap, 
  Target, 
  Moon, 
  ShieldCheck, 
  CheckCircle2, 
  Flame, 
  TrendingUp, 
  Send, 
  ExternalLink, 
  ShieldAlert,
  ChevronLeft,
  AlertCircle
} from 'lucide-react';
import { DailyCheckIn } from '../types/index.ts';
import { api } from '../services/api.ts';
import { dbService } from '../services/supabaseService.ts';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { triggerHaptic } from '../utils/telegram.ts';
import { TabType } from '../components/BottomNav.tsx';
import { getBaghdadDateStr, calculateConsecutiveStreak } from '../utils/date.ts';
import { StreakProgress } from '../components/StreakProgress.tsx';

interface HomeTabProps {
  onOpenCheckin?: () => void;
  onOpenEmergency: () => void;
  onNavigateTab: (tab: TabType) => void;
}

export const HomeTab: React.FC<HomeTabProps> = ({
  onOpenEmergency,
  onNavigateTab
}) => {
  const { user, updateUser } = useAuth();
  const [checkins, setCheckins] = useState<DailyCheckIn[]>([]);
  const [todayCheckin, setTodayCheckin] = useState<DailyCheckIn | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Five daily assessment indicators (scale 1 to 5)
  const [moodScore, setMoodScore] = useState<number>(4);
  const [energyScore, setEnergyScore] = useState<number>(4);
  const [focusScore, setFocusScore] = useState<number>(4);
  const [sleepScore, setSleepScore] = useState<number>(4);
  const [controlScore, setControlScore] = useState<number>(4);
  const [note, setNote] = useState<string>('');

  const todayStr = getBaghdadDateStr();
  const telegramChannelUrl = import.meta.env.VITE_TELEGRAM_CHANNEL_URL || 'https://t.me/kurdreset';

  // Load user checkins and determine today's status
  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      setIsLoading(true);
      try {
        let list: DailyCheckIn[] = [];
        if (isSupabaseConfigured() && user?.id) {
          list = await dbService.fetchCheckins(user.id);
        } else {
          try {
            const res = await api.getCheckins();
            list = res.checkins || [];
          } catch {
            list = [];
          }
        }

        if (!isMounted) return;

        setCheckins(list);
        const found = list.find(c => c.date === todayStr);
        if (found) {
          setTodayCheckin(found);
          setMoodScore(found.moodScore || 4);
          setEnergyScore(found.energyScore || 4);
          setFocusScore(found.focusScore || 4);
          setSleepScore(found.sleepScore || 4);
          setControlScore(found.controlScore || 4);
          setNote(found.notes || found.reflection || '');
        } else {
          setTodayCheckin(null);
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

  // Calculate dynamic consecutive daily streak based on Asia/Baghdad dates
  const currentStreak = useMemo(() => {
    if (checkins.length > 0) {
      const calc = calculateConsecutiveStreak(checkins);
      return user?.streakDays !== undefined ? Math.max(user.streakDays, calc) : calc;
    }
    return user?.streakDays ?? 0;
  }, [checkins, user?.streakDays]);

  // Kurdish greeting
  const hour = new Date().getHours();
  const greetingKu = hour < 12 
    ? 'بەیانیت باش' 
    : hour < 17 
    ? 'ڕۆژت باش' 
    : 'ئێوارەت باش';

  // Today formatted in Kurdish
  const todayFormattedKu = useMemo(() => {
    try {
      const d = new Date();
      const formatted = d.toLocaleDateString('ckb-IQ', { weekday: 'long', month: 'short', day: 'numeric' });
      return formatted !== 'Invalid Date' ? formatted : todayStr;
    } catch {
      return todayStr;
    }
  }, [todayStr]);

  // Handle Check-in Submission
  const handleSaveCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    // Validate all 5 indicators are selected (1-5)
    const scores = [moodScore, energyScore, focusScore, sleepScore, controlScore];
    const isValid = scores.every(s => Number.isInteger(s) && s >= 1 && s <= 5);
    if (!isValid) {
      setSaveError('تکایە هەموو پێوەرەکان (١ تا ٥) هەڵبژێرە پێش تۆمارکردن.');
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
      if (isSupabaseConfigured() && user) {
        const sbRes = await dbService.saveCheckin(user.id, payload, user);
        savedCheckin = sbRes.checkin;
        updateUser(sbRes.updatedProfile);
      } else {
        const res = await api.submitCheckin(payload);
        if (res.user) {
          updateUser(res.user);
        }
        savedCheckin = res.checkin;
      }

      setTodayCheckin(savedCheckin);
      setCheckins(prev => {
        const filtered = prev.filter(c => c.date !== todayStr);
        return [savedCheckin, ...filtered];
      });
      triggerHaptic('success');
    } catch (err) {
      console.error('Failed to save daily checkin:', err);
      triggerHaptic('warning');
      setSaveError('نەتوانرا پشکنینی ئەمڕۆ خەزن بکرێت. تکایە دووبارە هەوڵ بدەرەوە.');
    } finally {
      setIsSaving(false);
    }
  };

  const indicators = [
    {
      id: 'mood',
      titleKu: 'مۆدم',
      subKu: 'ئەمڕۆ چۆن هەست دەکەیت؟',
      icon: Smile,
      value: moodScore,
      onChange: setMoodScore
    },
    {
      id: 'energy',
      titleKu: 'وزەم',
      subKu: 'ئاستی وزە و چالاکی ڕۆژانە',
      icon: Zap,
      value: energyScore,
      onChange: setEnergyScore
    },
    {
      id: 'focus',
      titleKu: 'سەرنجم',
      subKu: 'تەرکیز و بەرهەمداری لە کاردا',
      icon: Target,
      value: focusScore,
      onChange: setFocusScore
    },
    {
      id: 'sleep',
      titleKu: 'خەوم',
      subKu: 'کوالێتی و ئاسوودەیی خەوی شەو',
      icon: Moon,
      value: sleepScore,
      onChange: setSleepScore
    },
    {
      id: 'control',
      titleKu: 'کۆنترۆڵی عادەتەکانم',
      subKu: 'ڕادەی ڕازیبوون لە خۆکۆنتڕۆڵکردن',
      icon: ShieldCheck,
      value: controlScore,
      onChange: setControlScore
    }
  ];

  const scoreLabelsKu: Record<number, string> = {
    1: 'زۆر کەم',
    2: 'کەم',
    3: 'مامناوەند',
    4: 'باش',
    5: 'زۆر باش'
  };

  return (
    <div className="space-y-4 text-right">
      
      {/* 1. Welcome Header */}
      <div className="pt-1 px-0.5 flex items-center justify-between gap-2">
        <h1 className="font-display text-lg font-semibold text-[#F2F4F7] tracking-tight">
          {greetingKu}، {user?.firstName || 'هاوڕێ'}
        </h1>

        {todayCheckin && (
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#25B889]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>ئەمڕۆ تۆمارکراوە</span>
          </div>
        )}
      </div>

      {/* 2. Streak Progress Ring */}
      <StreakProgress
        currentStreak={currentStreak}
        bestStreak={user?.bestStreak ?? currentStreak}
      />

      {/* 3. Daily Check-in */}
      {todayCheckin ? (
        <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-5 text-center flex flex-col items-center justify-center space-y-2">
          <div className="w-10 h-10 rounded-full bg-[#25B889]/12 text-[#25B889] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <h3 className="font-display text-sm font-semibold text-[#F2F4F7]">پشکنینی ئەمڕۆت تۆمار کرا</h3>
          <p className="text-xs text-[#8B93A1] leading-relaxed max-w-[280px]">
            بەردەوامیت بۆ ئەمڕۆ لە کاتی عێراق تۆمار کرا. فۆڕمی پشکنین لە سبەینێی نوێدا دەردەکەوێتەوە.
          </p>
        </div>
      ) : (
        <div className="bg-[#151921] border border-white/[0.07] rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
            <h2 className="font-display text-sm font-semibold text-[#F2F4F7]">پشکنینی خێرای ئەمڕۆ</h2>
            <span className="font-num text-[11px] font-medium text-[#8B93A1]">
              ١ تا ٥
            </span>
          </div>

          <form onSubmit={handleSaveCheckin} className="divide-y divide-white/[0.06]">
            {indicators.map((ind) => {
              const Icon = ind.icon;
              return (
                <div key={ind.id} className="px-4 py-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 text-[#25B889] shrink-0" />
                      <span className="text-[13px] font-semibold text-[#F2F4F7]">{ind.titleKu}</span>
                      <span className="text-[11px] text-[#6B7280] hidden xs:inline">· {ind.subKu}</span>
                    </div>
                    <span className="text-[11px] font-medium text-[#25B889]">
                      {scoreLabelsKu[ind.value]} <span className="font-num">({ind.value})</span>
                    </span>
                  </div>

                  {/* 1-5 One-Tap Selection Buttons */}
                  <div className="grid grid-cols-5 gap-1.5">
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
                          className={`py-2 rounded-xl font-num text-sm font-semibold transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#25B889] text-[#06130E]'
                              : 'bg-[#0E1115] border border-white/[0.06] text-[#8B93A1] hover:text-[#F2F4F7] hover:bg-[#1C212C]'
                          }`}
                        >
                          {score}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="p-4 space-y-3 bg-[#12161E]">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="تێبینییەکی کورت بۆ ئەمڕۆ (ئارەزوومەندانە)..."
                maxLength={150}
                className="w-full bg-[#0E1115] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-[#F2F4F7] placeholder-[#6B7280] outline-none focus:border-[#25B889] transition-colors"
              />

              {saveError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{saveError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-3 px-4 rounded-xl text-[13px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 active:scale-[0.99] min-h-[44px] bg-[#25B889] hover:bg-[#1FA479] text-[#06130E]"
              >
                {isSaving ? (
                  <span>خەزنکردن...</span>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>تۆمارکردنی پشکنینی ئەمڕۆ</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Next Action: View Progress Chart */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic('selection');
          onNavigateTab('progress');
        }}
        className="w-full text-right bg-[#151921] border border-white/[0.07] hover:border-white/[0.14] rounded-2xl p-4 transition-colors cursor-pointer group space-y-1.5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0E1115] border border-white/[0.07] text-[#25B889] flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] font-medium text-[#25B889] block leading-tight">هەنگاوی دواتر</span>
              <h3 className="font-display font-semibold text-[13px] text-[#F2F4F7] group-hover:text-[#25B889] transition-colors">
                سەیری هێڵکاری گۆڕانکارییەکانت بکە
              </h3>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-[#6B7280] group-hover:text-[#F2F4F7] transition-colors" />
        </div>
        <p className="text-[11.5px] text-[#8B93A1] leading-relaxed">
          لە بەشی پێشکەوتنم، گۆڕانکارییەکانی مۆد، وزە، سەرنج، خەو و کۆنترۆڵ بە ڕوونی ببینە.
        </p>
      </button>

      {/* Link to External Telegram Channel */}
      <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#0E1115] border border-white/[0.07] text-[#25B889] flex items-center justify-center">
            <Send className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-[13px] font-semibold text-[#F2F4F7] block">کەناڵی فەرمی تێلێگرام</span>
            <span className="text-[11px] text-[#8B93A1] block">بەرنامە و ڕێنماییەکان</span>
          </div>
        </div>
        <a
          href={telegramChannelUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => triggerHaptic('selection')}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0E1115] hover:bg-[#1C212C] border border-white/[0.08] text-[11px] font-semibold text-[#25B889] transition-colors"
        >
          <span>سەردان</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* Emergency Grounding Bar */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic('heavy');
          onOpenEmergency();
        }}
        className="w-full py-3 px-4 rounded-2xl bg-[#151921] hover:bg-[#1C161A] border border-white/[0.07] hover:border-rose-500/30 text-xs font-medium text-[#8B93A1] hover:text-rose-300 transition-colors cursor-pointer flex items-center justify-between min-h-[44px]"
      >
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
          <span className="text-xs">پێویستت بە فریاگوزاری یان هێمنبوونەوەیە؟</span>
        </div>
        <ChevronLeft className="w-4 h-4 text-[#6B7280]" />
      </button>

    </div>
  );
};
