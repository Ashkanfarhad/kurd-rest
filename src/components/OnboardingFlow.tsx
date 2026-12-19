import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import { dbService } from '../services/supabaseService.ts';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { ArrowLeft, ArrowRight, Check, Shield } from 'lucide-react';
import { triggerHaptic } from '../utils/telegram.ts';

interface OnboardingFlowProps {
  onComplete: () => void;
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({ onComplete }) => {
  const { user, updateUser } = useAuth();
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Responses state
  const [primaryReason, setPrimaryReason] = useState<string>('');
  const [difficultMoments, setDifficultMoments] = useState<string>('');
  const [lifeInterference, setLifeInterference] = useState<string>('');
  const [desiredImprovement, setDesiredImprovement] = useState<string>('');
  const [thirtyDayGoals, setThirtyDayGoals] = useState<string[]>([]);
  const [supportPreference, setSupportPreference] = useState<string>('');

  // 1. Question Definitions
  const q1Options = [
    { id: 'control_habits', labelKu: 'دەمەوێت کۆنترۆڵی باشترم هەبێت بەسەر ئەو عادەتانەی دەمەوێت بیانگۆڕم.' },
    { id: 'improve_focus', labelKu: 'دەمەوێت ئاستی سەرنج و تەرکیزم باشتر بکەم.' },
    { id: 'regain_time', labelKu: 'دەمەوێت کۆنترۆڵی کاتەکانم وەربگرمەوە.' },
    { id: 'healthier_routine', labelKu: 'دەمەوێت ڕۆتینێکی ڕۆژانەی تەندروستترم هەبێت.' },
    { id: 'self_discipline', labelKu: 'دەمەوێت خۆڕاگری و دیسپلینی کەسیم بەهێزتر بکەم.' },
    { id: 'other', labelKu: 'هۆکاری تر.' }
  ];

  const q2Options = [
    { id: 'late_night', labelKu: 'درەنگانی شەو.' },
    { id: 'bored', labelKu: 'کاتی بێزاری و بێکاری.' },
    { id: 'stressed', labelKu: 'کاتێک هەست بە سترێس و گوشار دەکەم.' },
    { id: 'alone', labelKu: 'کاتێک بە تەنیا دەبم.' },
    { id: 'social_media', labelKu: 'کاتی بەکارهێنانی تۆڕە کۆمەڵایەتییەکان.' },
    { id: 'other', labelKu: 'هۆکاری تر.' },
    { id: 'prefer_not_to_say', labelKu: 'پێم باشترە وەڵام نەدەمەوە.' }
  ];

  const q3Options = [
    { id: 'not_at_all', labelKu: 'هیچ کاریگەرییەکی نییە.' },
    { id: 'a_little', labelKu: 'کەمێک.' },
    { id: 'moderately', labelKu: 'بەشێوەیەکی مامناوەند.' },
    { id: 'significantly', labelKu: 'بەشێوەیەکی بەرچاو و زۆر.' },
    { id: 'prefer_not_to_say', labelKu: 'پێم باشترە وەڵام نەدەمەوە.' }
  ];

  const q4Options = [
    { id: 'focus', labelKu: 'سەرنج و تەرکیز.' },
    { id: 'sleep', labelKu: 'خەو و پشوودان.' },
    { id: 'energy', labelKu: 'وزەی ڕۆژانە.' },
    { id: 'emotional_wellbeing', labelKu: 'ئارامی دەروونی و هەستیاری.' },
    { id: 'self_control', labelKu: 'خۆکۆنترۆڵکردن.' },
    { id: 'time_management', labelKu: 'بەڕێوەبردنی کات.' }
  ];

  const q5Options = [
    { id: 'routine', labelKu: 'دروستکردنی ڕۆتینێکی ڕۆژانەی تەندروست.' },
    { id: 'concentration', labelKu: 'بەرزکردنەوەی ئاستی سەرنج و تەرکیز.' },
    { id: 'digital_habits', labelKu: 'کەمکردنەوەی عادەتە دیجیتاڵییە نەخوازراوەکان.' },
    { id: 'sleep_consistency', labelKu: 'ڕێکخستنی کاتەکانی خەو.' },
    { id: 'self_discipline_growth', labelKu: 'پەرەپێدانی خۆڕاگری و دیسپلینی کەسی.' }
  ];

  const q6Options = [
    { id: 'daily_checkins', labelKu: 'پشکنینی ڕۆژانەی تایبەت (Daily Check-in).' },
    { id: 'progress_charts', labelKu: 'هێڵکارییەکانی پێشکەوتنی کەسی.' },
    { id: 'gentle_reminders', labelKu: 'بیرخەرەوەی هێمن و بەسوود.' },
    { id: 'practical_guidance', labelKu: 'ڕێنمایی و هەنگاوی کرداری.' },
    { id: 'telegram_programs', labelKu: 'بەرنامە و ڕێنمایی ڕێکخراو لە ڕێگەی کەناڵی فەرمی تێلێگرام.' }
  ];

  const toggleQ5Goal = (goalText: string) => {
    triggerHaptic('selection');
    setThirtyDayGoals(prev => 
      prev.includes(goalText) ? prev.filter(g => g !== goalText) : [...prev, goalText]
    );
  };

  const handleNext = async () => {
    setErrorMessage(null);

    // Validation for each step
    if (currentStep === 1 && !primaryReason) {
      setErrorMessage('تکایە بژاردەیەک هەڵبژێرە بۆ بەردەوامبوون.');
      return;
    }
    if (currentStep === 2 && !difficultMoments) {
      setErrorMessage('تکایە بژاردەیەک هەڵبژێرە بۆ بەردەوامبوون.');
      return;
    }
    if (currentStep === 3 && !lifeInterference) {
      setErrorMessage('تکایە بژاردەیەک هەڵبژێرە بۆ بەردەوامبوون.');
      return;
    }
    if (currentStep === 4 && !desiredImprovement) {
      setErrorMessage('تکایە بژاردەیەک هەڵبژێرە بۆ بەردەوامبوون.');
      return;
    }
    if (currentStep === 5 && thirtyDayGoals.length === 0) {
      setErrorMessage('تکایە لانیکەم یەک ئامانج دیاریبکە بۆ ٣٠ ڕۆژی داهاتوو.');
      return;
    }
    if (currentStep === 6 && !supportPreference) {
      setErrorMessage('تکایە جۆری پشتیوانی دڵخوازی خۆت هەڵبژێرە.');
      return;
    }

    triggerHaptic('selection');

    if (currentStep < 6) {
      setCurrentStep(prev => prev + 1);
    } else {
      // Step 6 completed: Submit onboarding responses
      setIsSubmitting(true);
      triggerHaptic('medium');
      try {
        const payload = {
          primaryReason,
          difficultMoments,
          lifeInterference,
          desiredImprovement,
          thirtyDayGoals,
          supportPreference
        };
        let completedAt = new Date().toISOString();
        if (isSupabaseConfigured() && user?.id) {
          const sbRes = await dbService.saveOnboardingResponse(user.id, payload);
          completedAt = sbRes.completedAt;
        } else {
          await api.submitOnboarding(payload);
        }
        await updateUser({
          onboardingCompleted: true,
          onboardingCompletedAt: completedAt,
          goals: thirtyDayGoals
        });
        triggerHaptic('success');
        onComplete();
      } catch (err: any) {
        setErrorMessage(err.message || 'هەڵەیەک ڕوویدا لە تۆمارکردنی ڕاپرسییەکە.');
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleBack = () => {
    triggerHaptic('selection');
    setErrorMessage(null);
    if (currentStep > 1) {
      setCurrentStep(prev => prev - 1);
    }
  };

  const progressPercent = Math.round((currentStep / 6) * 100);

  return (
    <div className="min-h-[100dvh] bg-[#080A0D] text-[#F2F4F7] flex justify-center font-sans selection:bg-[#25B889] selection:text-[#06130E]" dir="rtl">
      <div className="w-full max-w-[430px] min-h-[100dvh] bg-[#0E1115] border-x border-white/[0.06] flex flex-col justify-between p-5 relative">
        
        {/* Top Header & Progress Indicator */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#151921] border border-white/[0.08] flex items-center justify-center font-display text-[#25B889] font-bold text-xs">
                ڕ
              </div>
              <span className="font-display font-semibold text-xs text-[#F2F4F7]">کورد ڕیسێت · ڕاپرسی پێشینە</span>
            </div>
            <span className="font-num text-xs text-[#25B889] font-semibold">
              پرسیاری {currentStep} لە ٦
            </span>
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-[#151921] h-1.5 rounded-full overflow-hidden">
            <div 
              className="bg-[#25B889] h-full transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Question Body */}
        <div className="my-auto py-6 space-y-5">
          
          {/* Step 1 */}
          {currentStep === 1 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <span className="text-[11px] text-[#25B889] font-semibold">هەنگاوی یەکەم</span>
                <h2 className="font-display text-base font-semibold text-[#F2F4F7] leading-snug">
                  هۆکاری سەرەکیت بۆ بەشداریکردن لە کورد ڕیسێت چییە؟
                </h2>
              </div>
              <div className="space-y-2">
                {q1Options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setPrimaryReason(opt.labelKu);
                    }}
                    className={`w-full text-right p-3.5 rounded-xl border text-xs leading-relaxed transition-colors flex items-center justify-between cursor-pointer ${
                      primaryReason === opt.labelKu
                        ? 'bg-[#151921] border-[#25B889] text-[#F2F4F7]'
                        : 'bg-[#11141B] hover:bg-[#151921] border-white/[0.07] text-[#9CA3AF] hover:text-[#F2F4F7]'
                    }`}
                  >
                    <span>{opt.labelKu}</span>
                    <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mr-2 ${
                      primaryReason === opt.labelKu ? 'border-[#25B889] bg-[#25B889]' : 'border-[#6B7280]'
                    }`}>
                      {primaryReason === opt.labelKu && <div className="w-1.5 h-1.5 bg-[#06130E] rounded-full" />}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Step 2 */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <span className="text-[11px] text-[#25B889] font-semibold">هەنگاوی دووەم</span>
                <h2 className="font-display text-base font-semibold text-[#F2F4F7] leading-snug">
                  کەی بەڕێوەبردنی عادەتە نەخوازراوەکان بۆ تۆ سەختترینە؟
                </h2>
              </div>
              <div className="space-y-2">
                {q2Options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setDifficultMoments(opt.labelKu);
                    }}
                    className={`w-full text-right p-3.5 rounded-xl border text-xs leading-relaxed transition-colors flex items-center justify-between cursor-pointer ${
                      difficultMoments === opt.labelKu
                        ? 'bg-[#151921] border-[#25B889] text-[#F2F4F7]'
                        : 'bg-[#11141B] hover:bg-[#151921] border-white/[0.07] text-[#9CA3AF] hover:text-[#F2F4F7]'
                    }`}
                  >
                    <span>{opt.labelKu}</span>
                    <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mr-2 ${
                      difficultMoments === opt.labelKu ? 'border-[#25B889] bg-[#25B889]' : 'border-[#6B7280]'
                    }`}>
                      {difficultMoments === opt.labelKu && <div className="w-1.5 h-1.5 bg-[#06130E] rounded-full" />}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Step 3 */}
          {currentStep === 3 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <span className="text-[11px] text-[#25B889] font-semibold">هەنگاوی سێیەم</span>
                <h2 className="font-display text-base font-semibold text-[#F2F4F7] leading-snug">
                  ئەم عادەتانە تا چەند کاریگەری نەرێنییان لەسەر ژیانی ڕۆژانەت دروستکردووە؟
                </h2>
              </div>
              <div className="space-y-2">
                {q3Options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setLifeInterference(opt.labelKu);
                    }}
                    className={`w-full text-right p-3.5 rounded-xl border text-xs leading-relaxed transition-colors flex items-center justify-between cursor-pointer ${
                      lifeInterference === opt.labelKu
                        ? 'bg-[#151921] border-[#25B889] text-[#F2F4F7]'
                        : 'bg-[#11141B] hover:bg-[#151921] border-white/[0.07] text-[#9CA3AF] hover:text-[#F2F4F7]'
                    }`}
                  >
                    <span>{opt.labelKu}</span>
                    <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mr-2 ${
                      lifeInterference === opt.labelKu ? 'border-[#25B889] bg-[#25B889]' : 'border-[#6B7280]'
                    }`}>
                      {lifeInterference === opt.labelKu && <div className="w-1.5 h-1.5 bg-[#06130E] rounded-full" />}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Step 4 */}
          {currentStep === 4 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <span className="text-[11px] text-[#25B889] font-semibold">هەنگاوی چوارەم</span>
                <h2 className="font-display text-base font-semibold text-[#F2F4F7] leading-snug">
                  دەتەوێت کام لایەنەی ژیانت زیاتر لە هەمووی باشتر بکەیت؟
                </h2>
              </div>
              <div className="space-y-2">
                {q4Options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setDesiredImprovement(opt.labelKu);
                    }}
                    className={`w-full text-right p-3.5 rounded-xl border text-xs leading-relaxed transition-colors flex items-center justify-between cursor-pointer ${
                      desiredImprovement === opt.labelKu
                        ? 'bg-[#151921] border-[#25B889] text-[#F2F4F7]'
                        : 'bg-[#11141B] hover:bg-[#151921] border-white/[0.07] text-[#9CA3AF] hover:text-[#F2F4F7]'
                    }`}
                  >
                    <span>{opt.labelKu}</span>
                    <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mr-2 ${
                      desiredImprovement === opt.labelKu ? 'border-[#25B889] bg-[#25B889]' : 'border-[#6B7280]'
                    }`}>
                      {desiredImprovement === opt.labelKu && <div className="w-1.5 h-1.5 bg-[#06130E] rounded-full" />}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Step 5 */}
          {currentStep === 5 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#25B889] font-semibold">هەنگاوی پێنجەم</span>
                  <span className="text-[11px] text-[#8B93A1]">دەتوانیت چەند دانەیەک هەڵبژێریت</span>
                </div>
                <h2 className="font-display text-base font-semibold text-[#F2F4F7] leading-snug">
                  ئامانجی سەرەکیت بۆ ٣٠ ڕۆژی داهاتوو چییە؟
                </h2>
              </div>
              <div className="space-y-2">
                {q5Options.map((opt) => {
                  const isChecked = thirtyDayGoals.includes(opt.labelKu);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleQ5Goal(opt.labelKu)}
                      className={`w-full text-right p-3.5 rounded-xl border text-xs leading-relaxed transition-colors flex items-center justify-between cursor-pointer ${
                        isChecked
                          ? 'bg-[#151921] border-[#25B889] text-[#F2F4F7]'
                          : 'bg-[#11141B] hover:bg-[#151921] border-white/[0.07] text-[#9CA3AF] hover:text-[#F2F4F7]'
                      }`}
                    >
                      <span>{opt.labelKu}</span>
                      <div className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 mr-2 ${
                        isChecked ? 'border-[#25B889] bg-[#25B889] text-[#06130E]' : 'border-[#6B7280]'
                      }`}>
                        {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 6 */}
          {currentStep === 6 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <span className="text-[11px] text-[#25B889] font-semibold">هەنگاوی کۆتایی</span>
                <h2 className="font-display text-base font-semibold text-[#F2F4F7] leading-snug">
                  کام جۆری پشتیوانی زۆرترین هاوکاریت دەکات؟
                </h2>
              </div>
              <div className="space-y-2">
                {q6Options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setSupportPreference(opt.labelKu);
                    }}
                    className={`w-full text-right p-3.5 rounded-xl border text-xs leading-relaxed transition-colors flex items-center justify-between cursor-pointer ${
                      supportPreference === opt.labelKu
                        ? 'bg-[#151921] border-[#25B889] text-[#F2F4F7]'
                        : 'bg-[#11141B] hover:bg-[#151921] border-white/[0.07] text-[#9CA3AF] hover:text-[#F2F4F7]'
                    }`}
                  >
                    <span>{opt.labelKu}</span>
                    <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mr-2 ${
                      supportPreference === opt.labelKu ? 'border-[#25B889] bg-[#25B889]' : 'border-[#6B7280]'
                    }`}>
                      {supportPreference === opt.labelKu && <div className="w-1.5 h-1.5 bg-[#06130E] rounded-full" />}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Privacy Note */}
          <div className="flex items-center gap-2 text-[11px] text-[#6B7280] pt-1">
            <Shield className="w-3.5 h-3.5 text-[#25B889] shrink-0" />
            <span>وەڵامەکانت بە تەواوی پارێزراون و تەنها بۆ تایبەتکردنی بەرنامەی خۆت بەکاردێن.</span>
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/25 text-rose-300 rounded-xl text-xs text-right">
              {errorMessage}
            </div>
          )}
        </div>

        {/* Bottom Actions */}
        <div className="pt-2 pb-4 flex items-center gap-3">
          {currentStep > 1 && (
            <button
              type="button"
              onClick={handleBack}
              disabled={isSubmitting}
              className="py-3 px-4 rounded-xl bg-[#151921] hover:bg-[#1C212C] border border-white/[0.08] text-xs font-semibold text-[#9CA3AF] hover:text-[#F2F4F7] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ArrowRight className="w-4 h-4" />
              <span>گەڕانەوە</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleNext}
            disabled={isSubmitting}
            className="flex-1 py-3 px-4 rounded-xl bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] text-[13px] font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-50"
          >
            {isSubmitting ? (
              <div className="w-4 h-4 border-2 border-[#06130E] border-t-transparent rounded-full animate-spin" />
            ) : currentStep === 6 ? (
              <>
                <Check className="w-4 h-4" />
                <span>تەواوکردن و هەنگاوی پارەدان</span>
              </>
            ) : (
              <>
                <span>بەردەوامبە</span>
                <ArrowLeft className="w-4 h-4" />
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
};
