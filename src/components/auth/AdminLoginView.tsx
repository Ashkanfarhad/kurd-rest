import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { ShieldAlert, ShieldCheck, Mail, Lock, AlertCircle, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { triggerHaptic } from '../../utils/telegram.ts';

interface AdminLoginViewProps {
  onBackToUser?: () => void;
  onBackToUserAuth?: () => void;
  onSuccess?: () => void;
}

export const AdminLoginView: React.FC<AdminLoginViewProps> = ({ onBackToUser, onBackToUserAuth, onSuccess }) => {
  const handleBack = onBackToUserAuth || onBackToUser;
  const { adminSignIn, error, roleLookupError, clearError, isLoading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setErrorMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMessage('تکایە ئیمەیڵی کارگێڕی و وشەی نهێنی سەرپەرشتیار بنووسە.');
      return;
    }
    setEmail(cleanEmail);

    setIsSubmitting(true);
    try {
      await adminSignIn(cleanEmail, password);
      if (onSuccess) {
        onSuccess();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'دەسەڵاتی سەرپەرشتیار بۆ ئەم هەژمارە پشتڕاست نەکراوە.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const displayedError = errorMessage || roleLookupError || error;

  return (
    <div className="min-h-screen bg-[#080A0D] text-[#F2F4F7] flex flex-col justify-center items-center p-4 selection:bg-[#25B889] selection:text-[#06130E] font-sans" dir="rtl">
      <div className="w-full max-w-sm space-y-5">
        
        {/* Admin Brand Header */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#151921] border border-amber-500/25 text-amber-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold tracking-tight text-[#F2F4F7]">پۆڕتاڵی تایبەتی سەرپەرشتیار</h1>
            <p className="text-xs text-[#8B93A1]">چوونەژوورەوەی کارگێڕیی کورد ڕیسێت</p>
          </div>
        </div>

        {/* Security Warning Notice */}
        <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-3.5 text-xs text-[#8B93A1] space-y-1.5 text-right">
          <div className="flex items-center gap-2 text-[#E5E7EB] font-semibold text-xs">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <span>ئاگاداری ئاسایشی کارگێڕی</span>
          </div>
          <p className="text-[11px] text-[#8B93A1] leading-relaxed">
            ئەم پۆڕتاڵە تەنها بۆ سەرپەرشتیارانی باوەڕپێکراوی پلاتفۆرمەکەیە. هەژمارە ئاساییەکان بە شێوازی سەربەخۆ ناتوانن دەسەڵاتی کارگێڕی وەربگرن.
          </p>
        </div>

        {/* Admin Login Card */}
        <div className="bg-[#151921] border border-white/[0.08] rounded-3xl p-5 shadow-xl text-right space-y-4">
          
          {displayedError && (
            <div role="alert" className="p-3 rounded-2xl text-xs flex items-start gap-2 border bg-rose-500/10 border-rose-500/25 text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span className="leading-relaxed break-words">{displayedError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-email" className="block text-xs font-medium text-[#D1D5DB]">
                ئیمەیڵی سەرپەرشتیار
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute right-3.5 top-3 text-[#6B7280]" />
                <input
                  id="admin-email"
                  type="email"
                  required
                  dir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@kurdreset.com"
                  className="w-full bg-[#0E1115] border border-white/[0.08] rounded-xl pr-10 pl-3.5 py-2.5 text-xs font-mono text-white placeholder-[#6B7280] focus:outline-none focus:border-amber-400 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-password" className="block text-xs font-medium text-[#D1D5DB]">
                وشەی نهێنی کارگێڕی
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute right-3.5 top-3 text-[#6B7280]" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  dir="ltr"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#0E1115] border border-white/[0.08] rounded-xl pr-10 pl-10 py-2.5 text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-amber-400 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setShowPassword(!showPassword);
                  }}
                  aria-label={showPassword ? 'شاردنەوەی وشەی نهێنی' : 'پیشاندانی وشەی نهێنی'}
                  className="absolute left-3 top-2.5 text-[#6B7280] hover:text-amber-400 transition-colors cursor-pointer p-0.5"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isLoading}
              className="w-full bg-amber-400 hover:bg-amber-300 text-[#0A0D10] font-bold py-3 rounded-2xl text-xs transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-50"
            >
              {isSubmitting ? (
                <div className="w-4 h-4 border-2 border-[#0A0D10] border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>چوونەژوورەوەی سەرپەرشتیار</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Back to User Portal Link */}
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              if (handleBack) {
                handleBack();
              } else {
                window.location.href = '/';
              }
            }}
            className="inline-flex items-center gap-1.5 text-xs text-[#8B93A1] hover:text-white transition-colors cursor-pointer py-1 px-3 rounded-lg"
          >
            <ArrowRight className="w-3.5 h-3.5 text-[#25B889]" />
            <span>گەڕانەوە بۆ پەڕەی بەکارهێنەران</span>
          </button>
        </div>

      </div>
    </div>
  );
};
