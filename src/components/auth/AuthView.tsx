import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { Shield, KeyRound, Mail, Lock, Phone, User, AlertCircle, CheckCircle2, Eye, EyeOff, ArrowRight, UserPlus } from 'lucide-react';
import { triggerHaptic } from '../../utils/telegram.ts';
import { normalizeIraqiPhoneNumber } from '../../utils/phone.ts';
import { normalizeAndValidateEmail } from '../../utils/email.ts';

interface AuthViewProps {
  onNavigateAdmin?: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ onNavigateAdmin }) => {
  const { signIn, signUp, resetPassword, switchSimulationUser, isConfigured, error, errorCode, clearError, isLoading } = useAuth();
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [isForgotView, setIsForgotView] = useState(false);

  // Form fields
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [formMessage, setFormMessage] = useState<{ type: 'success' | 'error'; text: string; code?: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setFormMessage(null);

    // 1. Forgot Password Flow
    if (isForgotView) {
      const emailCheck = normalizeAndValidateEmail(email);
      if (!emailCheck.valid) {
        setFormMessage({ type: 'error', text: emailCheck.error || 'تکایە ئیمەیڵێکی دروست بنووسە بۆ ناردنی بەستەری نوێکردنەوە.' });
        return;
      }
      setEmail(emailCheck.normalized);
      setIsSubmitting(true);
      try {
        const res = await resetPassword(emailCheck.normalized);
        setFormMessage({ 
          type: 'success', 
          text: res.message || 'بەستەری نوێکردنەوەی وشەی نهێنی بۆ ئیمەیڵەکەت نێردرا.' 
        });
      } catch (err: any) {
        setFormMessage({ type: 'error', text: err.message || 'هەڵەیەک ڕوویدا لە ناردنی بەستەر.', code: err.code });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // 2. Sign In Flow
    if (mode === 'signin') {
      const emailCheck = normalizeAndValidateEmail(email);
      if (!emailCheck.valid) {
        setFormMessage({ type: 'error', text: emailCheck.error || 'تکایە ئیمەیڵێکی دروست بنووسە.' });
        return;
      }
      if (!password) {
        setFormMessage({ type: 'error', text: 'تکایە وشەی نهێنی بنووسە.' });
        return;
      }
      setEmail(emailCheck.normalized);
      setIsSubmitting(true);
      try {
        await signIn(emailCheck.normalized, password);
      } catch (err: any) {
        setFormMessage({ type: 'error', text: err.message || 'ئیمەیڵ یان وشەی نهێنی نادروستە.', code: err.code });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // 3. Register Flow (4 Fields: Full Name, Iraqi Phone Number, Email, Password)
    if (mode === 'register') {
      if (!fullName.trim()) {
        setFormMessage({ type: 'error', text: 'تکایە ناوی تەواوت بنووسە.' });
        return;
      }

      const phoneValidation = normalizeIraqiPhoneNumber(phoneNumber);
      if (!phoneValidation.valid || !phoneValidation.normalized) {
        setFormMessage({ 
          type: 'error', 
          text: phoneValidation.error || 'تکایە ژمارەیەکی مۆبایلی دروستی عێراقی بنووسە (نموونە: 0770xxxxxxx یان 0750xxxxxxx).' 
        });
        return;
      }

      const emailCheck = normalizeAndValidateEmail(email);
      if (!emailCheck.valid) {
        setFormMessage({ type: 'error', text: emailCheck.error || 'تکایە ئیمەیڵێکی دروست بنووسە.' });
        return;
      }
      setEmail(emailCheck.normalized);

      if (!password || password.length < 8) {
        setFormMessage({ type: 'error', text: 'وشەی نهێنی دەبێت لانیکەم ٨ پیت یان هێما بێت.' });
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await signUp(fullName.trim(), phoneValidation.normalized, emailCheck.normalized, password);
        if (result?.requiresEmailConfirmation) {
          setMode('signin');
          setFormMessage({
            type: 'error',
            text: 'هەژمارەکە دروستکرا، بەڵام لەبەر ئەوەی «Confirm email» هێشتا لە ڕێکخستنەکانی Supabase چالاکە، سەبەیس داوای پشتڕاستکردنەوەی ئیمەیڵ دەکات. تکایە لە Supabase Dashboard -> Authentication -> Providers -> Email بژاردەی «Confirm email» بکوژێنەرەوە تا بەکارهێنەر بێ هیچ کۆدێک ڕاستەوخۆ بچێتە پرسیارەکان و چاوەڕوانی ئەدمین.'
          });
        }
        // Otherwise user is logged in and transitioned to Onboarding Questionnaire
      } catch (err: any) {
        setFormMessage({ type: 'error', text: err.message || 'هەڵەیەک ڕوویدا لە دروستکردنی هەژمار.', code: err.code });
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#0E1115] text-[#F2F4F7] flex flex-col justify-center items-center p-4 selection:bg-[#25B889] selection:text-[#06130E] font-sans" dir="rtl">
      <div className="w-full max-w-sm space-y-6">
        
        {/* Brand Presence */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#151921] border border-white/[0.08]">
            <span className="font-display text-2xl font-bold text-[#25B889]">ڕ</span>
          </div>
          <div className="space-y-0.5">
            <h1 className="font-display text-xl font-bold tracking-tight text-[#F2F4F7]">کورد ڕیسێت</h1>
            <p className="text-xs text-[#8B93A1]">پلاتفۆرمی خۆڕێکخستنەوە و دیسپلین</p>
          </div>
        </div>

        {/* Main Auth Form Card */}
        <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-5 text-right space-y-4">
          
          {/* Main 2 Options Selector */}
          {!isForgotView && (
            <div className="flex border-b border-white/[0.07] pb-2 text-xs font-medium gap-3">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setMode('signin');
                  clearError();
                  setFormMessage(null);
                }}
                className={`pb-2 px-2 transition-colors relative cursor-pointer text-xs ${
                  mode === 'signin' ? 'text-[#25B889] font-semibold' : 'text-[#8B93A1] hover:text-[#F2F4F7]'
                }`}
              >
                چوونەژوورەوە
                {mode === 'signin' && (
                  <span className="absolute bottom-[-9px] right-0 left-0 h-0.5 bg-[#25B889]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setMode('register');
                  clearError();
                  setFormMessage(null);
                }}
                className={`pb-2 px-2 transition-colors relative cursor-pointer text-xs ${
                  mode === 'register' ? 'text-[#25B889] font-semibold' : 'text-[#8B93A1] hover:text-[#F2F4F7]'
                }`}
              >
                دروستکردنی هەژمار
                {mode === 'register' && (
                  <span className="absolute bottom-[-9px] right-0 left-0 h-0.5 bg-[#25B889]" />
                )}
              </button>
            </div>
          )}

          {isForgotView && (
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
              <span className="text-xs font-semibold text-[#F2F4F7]">گەڕاندنەوەی وشەی نهێنی</span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setIsForgotView(false);
                  clearError();
                  setFormMessage(null);
                }}
                className="text-xs text-[#25B889] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>گەڕانەوە</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Feedback Message */}
          {(formMessage || error) && (
            <div
              className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                (formMessage?.type === 'error' || error)
                  ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                  : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              }`}
            >
              {(formMessage?.type === 'error' || error) ? (
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
              )}
              <div className="space-y-1.5 flex-1">
                <span className="block leading-relaxed">{formMessage?.text || error}</span>
                {mode === 'register' && (formMessage?.code === 'email_exists' || errorCode === 'email_exists') && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setMode('signin');
                      clearError();
                      setFormMessage(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#25B889] hover:underline cursor-pointer"
                  >
                    <span>چوونەژوورەوە بەم ئیمەیڵە</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            {/* 1. Full Name */}
            {!isForgotView && mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="reg-fullname" className="block text-xs font-medium text-[#E5E7EB]">
                  ناوی تەواو
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute right-3.5 top-3 text-[#6B7280]" />
                  <input
                    id="reg-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="نموونە: ئارام عوسمان"
                    className="w-full bg-[#0E1115] border border-white/[0.08] rounded-xl pr-10 pl-3.5 py-2.5 text-xs text-[#F2F4F7] placeholder-[#6B7280] focus:outline-none focus:border-[#25B889] transition-colors"
                  />
                </div>
              </div>
            )}

            {/* 2. Phone Number */}
            {!isForgotView && mode === 'register' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="reg-phone" className="block text-xs font-medium text-[#E5E7EB]">
                    ژمارەی مۆبایل (عێراق)
                  </label>
                  <span className="text-[10.5px] text-[#6B7280]">پەیوەندی لەگەڵ کارگێڕی</span>
                </div>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute right-3.5 top-3 text-[#6B7280]" />
                  <input
                    id="reg-phone"
                    type="tel"
                    required
                    dir="ltr"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="0770xxxxxxx یان 0750xxxxxxx"
                    className="w-full bg-[#0E1115] border border-white/[0.08] rounded-xl pr-10 pl-3.5 py-2.5 text-xs text-[#F2F4F7] placeholder-[#6B7280] focus:outline-none focus:border-[#25B889] transition-colors font-num"
                  />
                </div>
              </div>
            )}

            {/* 3. Email Address */}
            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#E5E7EB]">
                ئیمەیڵ
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute right-3.5 top-3 text-[#6B7280]" />
                <input
                  id="auth-email"
                  type="text"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  dir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full bg-[#0E1115] border border-white/[0.08] rounded-xl pr-10 pl-3.5 py-2.5 text-xs text-[#F2F4F7] placeholder-[#6B7280] focus:outline-none focus:border-[#25B889] transition-colors"
                />
              </div>
            </div>

            {/* 4. Single Password Input */}
            {!isForgotView && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#E5E7EB]">
                    وشەی نهێنی
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setIsForgotView(true);
                        clearError();
                        setFormMessage(null);
                      }}
                      className="text-[11px] text-[#25B889] hover:underline cursor-pointer"
                    >
                      وشەی نهێنیت لەبیرچووە؟
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute right-3.5 top-3 text-[#6B7280]" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    dir="ltr"
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-[#0E1115] border border-white/[0.08] rounded-xl pr-10 pl-10 py-2.5 text-xs text-[#F2F4F7] placeholder-[#6B7280] focus:outline-none focus:border-[#25B889] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setShowPassword(!showPassword);
                    }}
                    aria-label={showPassword ? 'شاردنەوەی وشەی نهێنی' : 'پیشاندانی وشەی نهێنی'}
                    className="absolute left-3 top-2.5 text-[#6B7280] hover:text-[#25B889] transition-colors cursor-pointer p-0.5"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {mode === 'register' && (
                  <p className="text-[10.5px] text-[#6B7280] pt-0.5 font-num">
                    لانیکەم ٨ پیت یان هێما بێت (تەنها یەکجار دەنووسرێت).
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || isLoading}
              className="w-full bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold py-3 rounded-xl text-[13px] transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-50"
            >
              {isSubmitting ? (
                <div className="w-4 h-4 border-2 border-[#06130E] border-t-transparent rounded-full animate-spin" />
              ) : isForgotView ? (
                <>
                  <Mail className="w-4 h-4" />
                  <span>ناردنی بەستەری گەڕاندنەوە</span>
                </>
              ) : mode === 'signin' ? (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>چوونەژوورەوە</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>دروستکردنی هەژمار و دەستپێکردن</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Discrete Admin Link */}
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              if (onNavigateAdmin) {
                onNavigateAdmin();
              } else {
                window.location.href = '/admin/login';
              }
            }}
            className="inline-flex items-center gap-1.5 text-[11px] text-[#6B7280] hover:text-[#25B889] transition-colors cursor-pointer py-1 px-2.5 rounded-lg"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>چوونەژوورەوەی سەرپەرشتیار</span>
          </button>
        </div>

        {/* Quick Simulation Mode Helper for Local Review */}
        {!isConfigured && (
          <div className="bg-[#151921] border border-white/[0.07] rounded-xl p-3 text-right space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#8B93A1] font-medium">
              <span>تاقیکردنەوەی خێرا</span>
              <span className="text-amber-400 font-mono text-[10px]">Local</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  switchSimulationUser('tester');
                }}
                className="py-1.5 px-2 bg-[#0E1115] hover:bg-[#1C212C] border border-white/[0.08] rounded-lg text-[11px] text-[#F2F4F7] font-medium transition-colors cursor-pointer"
              >
                کاربەری بەشداربوو
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  switchSimulationUser('pending');
                }}
                className="py-1.5 px-2 bg-[#0E1115] hover:bg-[#1C212C] border border-white/[0.08] rounded-lg text-[11px] text-[#8B93A1] hover:text-[#F2F4F7] font-medium transition-colors cursor-pointer"
              >
                کاربەری چاوەڕوان
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
