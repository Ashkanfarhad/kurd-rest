import React, { useState } from 'react';
import { X, CheckCircle2, Flame, Smile, Zap, Target, Moon, ShieldCheck } from 'lucide-react';
import { DailyCheckIn } from '../types/index.ts';
import { api } from '../services/api.ts';
import { dbService } from '../services/supabaseService.ts';
import { getBaghdadDateStr } from '../utils/date.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { triggerHaptic } from '../utils/telegram.ts';

interface CheckInModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (checkin: DailyCheckIn) => void;
}

export const CheckInModal: React.FC<CheckInModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { user, patchUserLocal } = useAuth();
  const [moodScore, setMoodScore] = useState(3);
  const [energyScore, setEnergyScore] = useState(3);
  const [focusScore, setFocusScore] = useState(3);
  const [sleepScore, setSleepScore] = useState(3);
  const [controlScore, setControlScore] = useState(3);
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showEncouragement, setShowEncouragement] = useState(false);

  if (!isOpen) return null;

  const indicators = [
    { id: 'mood', titleKu: 'مۆدم', icon: Smile, value: moodScore, onChange: setMoodScore },
    { id: 'energy', titleKu: 'وزەم', icon: Zap, value: energyScore, onChange: setEnergyScore },
    { id: 'focus', titleKu: 'سەرنجم', icon: Target, value: focusScore, onChange: setFocusScore },
    { id: 'sleep', titleKu: 'خەوم', icon: Moon, value: sleepScore, onChange: setSleepScore },
    { id: 'control', titleKu: 'کۆنترۆڵی عادەتەکانم', icon: ShieldCheck, value: controlScore, onChange: setControlScore }
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setIsSubmitting(true);

    try {
      let savedCheckin: DailyCheckIn;
      const moodMap: Record<number, DailyCheckIn['mood']> = {
        5: 'great',
        4: 'good',
        3: 'neutral',
        2: 'struggling',
        1: 'stressed'
      };
      const payload = {
        date: getBaghdadDateStr(),
        mood: moodMap[moodScore] || 'good',
        moodScore,
        energyScore,
        focusScore,
        sleepScore,
        controlScore,
        notes: note.trim(),
        cleanDay: controlScore >= 3
      };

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
        savedCheckin = res.checkin;
      }

      triggerHaptic('success');
      setShowEncouragement(true);

      setTimeout(() => {
        setShowEncouragement(false);
        onSuccess?.(savedCheckin);
        onClose();
      }, 1200);
    } catch (err: any) {
      triggerHaptic('error');
      console.error('Checkin failed:', err);
      setSaveError(err?.message || 'نەتوانرا پشکنین تۆمار بکرێت. تکایە دووبارە هەوڵبدەرەوە.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        role="presentation"
        aria-hidden="true"
        className="fixed inset-0" 
        onClick={onClose} 
      />

      <div className="relative z-10 bg-[#151921] border-t sm:border border-white/[0.08] rounded-t-3xl sm:rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/[0.07] bg-[#0E1115]/70">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#25B889] fill-[#25B889]/15" />
            <h3 className="font-display font-bold text-[#F2F4F7] text-xs">پشکنینی خێرای ڕۆژانە</h3>
          </div>
          <button
            type="button"
            aria-label="داخستن"
            onClick={onClose}
            className="text-[#8B93A1] hover:text-white p-1 rounded-xl hover:bg-[#1C212C] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showEncouragement ? (
          <div className="p-8 text-center space-y-3 my-auto">
            <div className="w-12 h-12 rounded-2xl bg-[#0E1115] border border-[#25B889]/35 text-[#25B889] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h4 className="font-display text-sm font-bold text-[#F2F4F7]">پشکنینەکەت تۆمارکرا!</h4>
            <p className="text-xs text-[#8B93A1]">دەستخۆش، بەردەوامبە لە هۆشیاری و خۆڕاگری.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 overflow-y-auto space-y-3 text-right">
            <div className="bg-[#0E1115] border border-white/[0.07] rounded-2xl divide-y divide-white/[0.06]">
              {indicators.map((ind) => {
                const Icon = ind.icon;
                return (
                  <div key={ind.id} className="p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 text-[#25B889]" />
                        <span className="text-xs font-semibold text-[#E5E7EB]">{ind.titleKu}</span>
                      </div>
                      <span className="text-xs font-num font-bold text-[#25B889]">{ind.value} / ٥</span>
                    </div>

                    <div className="grid grid-cols-5 gap-1">
                      {[1, 2, 3, 4, 5].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            ind.onChange(val);
                          }}
                          className={`py-1.5 rounded-lg text-xs font-num font-bold transition-all cursor-pointer ${
                            ind.value === val
                              ? 'bg-[#25B889] text-[#06130E]'
                              : 'bg-[#151921] border border-white/[0.06] text-[#8B93A1] hover:text-[#F2F4F7]'
                          }`}
                        >
                          {val}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="تێبینییەکی کورت (ئارەزوومەندانە)..."
              maxLength={120}
              className="w-full bg-[#0E1115] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-[#F2F4F7] placeholder-[#6B7280] outline-none focus:border-[#25B889]"
            />

            {saveError && (
              <div className="p-3 rounded-xl bg-rose-500/10 text-rose-300 text-xs leading-relaxed">
                {saveError}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-12 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold rounded-xl text-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? 'تۆمار دەکرێت...' : 'تۆمارکردنی پشکنین'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
