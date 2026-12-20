import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { Shield, AlertCircle, CheckCircle2, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { triggerHaptic } from '../../utils/telegram.ts';
import { normalizeIraqiPhoneNumber } from '../../utils/phone.ts';
import { normalizeAndValidateEmail } from '../../utils/email.ts';

interface AuthViewProps {
  onNavigateAdmin?: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ onNavigateAdmin }) => {
  const { signIn, signUp, resetPassword, isConfigured, error, errorCode, clearError, isLoading } = useAuth();
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [isForgotView, setIsForgotView] = useState(false);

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

    if (isForgotView) {
      const emailCheck = normalizeAndValidateEmail(email);
      if (!emailCheck.valid) {
        setFormMessage({ type: 'error', text: emailCheck.error || 'تکایە ئیمەیڵێکی دروست بنووسە.' });
        return;
      }
      setEmail(emailCheck.normalized);
      setIsSubmitting(true);
      try {
        const res = await resetPassword(emailCheck.normalized);
        setFormMessage({
          type: 'success',
          text: res.message || 'بەستەری گۆڕینی وشەی نهێنی بۆ ئیمەیڵەکەت نێردرا.'
        });
      } catch (err: any) {
        setFormMessage({ type: 'error', text: err.message || 'هەڵەیەک ڕوویدا لە ناردنی بەستەر.', code: err.code });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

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

    if (mode === 'register') {
      if (!fullName.trim()) {
        setFormMessage({ type: 'error', text: 'تکایە ناوی تەواوت بنووسە.' });
        return;
      }

      const phoneValidation = normalizeIraqiPhoneNumber(phoneNumber);
      if (!phoneValidation.valid || !phoneValidation.normalized) {
        setFormMessage({
          type: 'error',
          text: phoneValidation.error || 'تکایە ژمارەی مۆبایلی عێراق بنووسە (وەک: 0770xxxxxxx).'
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
        setFormMessage({ type: 'error', text: 'وشەی نهێنی دەبێت لانیکەم ٨ پیت بێت.' });
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await signUp(fullName.trim(), phoneValidation.normalized, emailCheck.normalized, password);
        if (result?.requiresEmailConfirmation) {
          setMode('signin');
          setFormMessage({
            type: 'success',
            text: 'هەژمارەکەت دروستکرا. تکایە ئیمەیڵەکەت پشتڕاست بکەرەوە، پاشان بچۆ ژوورەوە.'
          });
        }
      } catch (err: any) {
        setFormMessage({ type: 'error', text: err.message || 'هەڵەیەک ڕوویدا لە دروستکردنی هەژمار.', code: err.code });
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#0B0E13] text-[#F2F4F7] flex flex-col justify-center items-center px-5 py-10 selection:bg-[#25B889] selection:text-[#06130E]" dir="rtl">
      <div className="w-full max-w-[390px] space-y-8">

        {/* Simple Brand Header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#131720]">
            <span className="text-3xl font-bold text-[#25B889] leading-none">ڕ</span>
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-[#F2F4F7]">کورد ڕیسێت</h1>
            <p className="text-sm text-[#8B93A1]">ڕێگای سادە بۆ خۆڕێکخستنەوە</p>
          </div>
        </div>

        {/* Clean Form Surface */}
        <div className="bg-[#131720] rounded-3xl p-6 text-right space-y-5">

          {!isForgotView ? (
            <div className="grid grid-cols-2 border-b border-white/[0.06] text-sm">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setMode('signin');
                  clearError();
                  setFormMessage(null);
                }}
                className={`pb-3 transition-colors relative cursor-pointer ${
                  mode === 'signin' ? 'text-[#25B889] font-bold' : 'text-[#8B93A1] hover:text-[#F2F4F7]'
                }`}
              >
                چوونەژوورەوە
                {mode === 'signin' && (
                  <span className="absolute bottom-0 right-4 left-4 h-[2px] rounded-full bg-[#25B889]" />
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
                className={`pb-3 transition-colors relative cursor-pointer ${
                  mode === 'register' ? 'text-[#25B889] font-bold' : 'text-[#8B93A1] hover:text-[#F2F4F7]'
                }`}
              >
                هەژماری نوێ
                {mode === 'register' && (
                  <span className="absolute bottom-0 right-4 left-4 h-[2px] rounded-full bg-[#25B889]" />
                )}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <span className="text-sm font-bold text-[#F2F4F7]">گۆڕینی وشەی نهێنی</span>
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

          {(formMessage || error) && (
            <div
              className={`p-3.5 rounded-xl text-[13px] flex items-start gap-2.5 ${
                (formMessage?.type === 'error' || (!formMessage && error))
                  ? 'bg-rose-500/10 text-rose-300'
                  : 'bg-emerald-500/10 text-emerald-300'
              }`}
            >
              {(formMessage?.type === 'error' || (!formMessage && error)) ? (
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-1" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-1" />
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
                    className="text-xs font-semibold text-[#25B889] hover:underline cursor-pointer"
                  >
                    چوونەژوورەوە بەم ئیمەیڵە
                  </button>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {!isForgotView && mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="reg-fullname" className="block text-xs font-medium text-[#9CA3AF]">
                  ناوی تەواو
                </label>
                <input
                  id="reg-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="ناوی سیانی یان دوانیت"
                  className="w-full bg-[#0B0E13] rounded-xl px-4 h-12 text-sm text-[#F2F4F7] placeholder-[#6B7280] focus:outline-none focus:ring-1 focus:ring-[#25B889]"
                />
              </div>
            )}

            {!isForgotView && mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="reg-phone" className="block text-xs font-medium text-[#9CA3AF]">
                  ژمارەی مۆبایل
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  dir="ltr"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="0770 000 0000"
                  className="w-full bg-[#0B0E13] rounded-xl px-4 h-12 text-sm text-[#F2F4F7] placeholder-[#6B7280] focus:outline-none focus:ring-1 focus:ring-[#25B889] text-right font-num"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#9CA3AF]">
                ئیمەیڵ
              </label>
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
                placeholder="name@gmail.com"
                className="w-full bg-[#0B0E13] rounded-xl px-4 h-12 text-sm text-[#F2F4F7] placeholder-[#6B7280] focus:outline-none focus:ring-1 focus:ring-[#25B889] text-right"
              />
            </div>

            {!isForgotView && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#9CA3AF]">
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
                      className="text-xs text-[#25B889] hover:underline cursor-pointer"
                    >
                      لەبیرت چووە؟
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    dir="ltr"
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-[#0B0E13] rounded-xl pr-4 pl-12 h-12 text-sm text-[#F2F4F7] placeholder-[#6B7280] focus:outline-none focus:ring-1 focus:ring-[#25B889] text-right"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setShowPassword(!showPassword);
                    }}
                    aria-label={showPassword ? 'شاردنەوە' : 'پیشاندان'}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#25B889] w-8 h-8 flex items-center justify-center cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {mode === 'register' && (
                  <p className="text-xs text-[#7B8494]">لانیکەم ٨ پیت یان ژمارە</p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || isLoading}
              className="w-full bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold h-12 rounded-xl text-sm transition-colors flex items-center justify-center cursor-pointer active:scale-[0.99] disabled:opacity-50"
            >
              {isSubmitting ? (
                <div className="w-5 h-5 border-2 border-[#06130E] border-t-transparent rounded-full animate-spin" />
              ) : isForgotView ? (
                'ناردنی بەستەر'
              ) : mode === 'signin' ? (
                'چوونەژوورەوە'
              ) : (
                'دروستکردنی هەژمار'
              )}
            </button>
          </form>
        </div>

        <div className="text-center">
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
            className="inline-flex items-center gap-1.5 text-xs text-[#6B7280] hover:text-[#25B889] transition-colors cursor-pointer py-2 px-3"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>بەڕێوەبەر</span>
          </button>
        </div>

        {!isConfigured && (
          <div className="bg-[#131720] rounded-2xl p-4 text-right space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-amber-300 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>ڕێکخستنی پەیوەندی ناتەواوە</span>
            </div>
            <p className="text-xs text-[#8B93A1] leading-relaxed">
              تکایە <span className="font-mono text-[#E5E7EB]">VITE_SUPABASE_URL</span> و <span className="font-mono text-[#E5E7EB]">VITE_SUPABASE_PUBLISHABLE_KEY</span> لە ڕێکخستنەکانی هۆستینگ زیاد بکە.
            </p>
          </div>
        )}

      </div>
    </div>
  );
};
