import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { ShieldAlert, Lock, CheckCircle2, AlertCircle, KeyRound, Eye, EyeOff, LogOut, Check } from 'lucide-react';
import { triggerHaptic } from '../../utils/telegram.ts';

export const MandatoryPasswordChangeScreen: React.FC = () => {
  const { user, changeMandatoryPassword, logout, isLoading } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Password strength checks
  const hasMinLength = newPassword.length >= 8;
  const hasNumberOrSymbol = /[0-9!@#$%^&*_\-+=\[\]{}:;,.?]/.test(newPassword);
  const hasUpperAndLower = /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!hasMinLength) {
      setErrorMsg('وشەی نهێنی دەبێت لانیکەم ٨ پیت یان هێما بێت.');
      triggerHaptic('error');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg('دووبارەکردنەوەی وشەی نهێنی هاوتا نییە لەگەڵ وشە نهێنییە نوێکەدا.');
      triggerHaptic('error');
      return;
    }

    setIsSubmitting(true);
    try {
      await changeMandatoryPassword(newPassword);
    } catch (err: any) {
      setErrorMsg(err.message || 'هەڵەیەک ڕوویدا لە تۆمارکردنی وشەی نهێنی نوێ.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#080A0D] text-[#F2F4F7] flex justify-center items-center p-4 font-sans selection:bg-[#25B889] selection:text-[#06130E]">
      <div className="w-full max-w-sm space-y-5">
        
        {/* Header Badge & Title */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#151921] border border-amber-500/25 text-amber-400">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold tracking-tight text-[#F2F4F7]">پێویستی بە وشەی نهێنی نوێ هەیە</h1>
            <p className="text-xs text-[#8B93A1]">
              بەخێربێیت، {user?.firstName || 'ئەندامی بەڕێز'}
            </p>
          </div>
        </div>

        {/* Security Notice Card */}
        <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-3.5 text-xs text-[#8B93A1] space-y-1.5 leading-relaxed text-right">
          <div className="flex items-center gap-2 text-[#E5E7EB] font-semibold text-xs">
            <KeyRound className="w-4 h-4 text-[#25B889] shrink-0" />
            <span>گۆڕینی زۆرەملێ لە دوای ڕیسێتکردنی کاتی</span>
          </div>
          <p className="text-[11px] text-[#8B93A1] leading-relaxed">
            سەرپەرشتیاری پلاتفۆرم وشەی نهێنی کاتی بۆ هەژمارەکەت دیاریکردبوو. بۆ پاراستنی تەواوی تایبەتمەندی و بەشەکانت، تکایە ئێستا وشەیەکی نهێنی نوێ و تایبەت بە خۆت دابنێ.
          </p>
        </div>

        {/* Main Form */}
        <div className="bg-[#151921] border border-white/[0.08] rounded-3xl p-5 shadow-xl text-right space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-2xl text-xs flex items-center gap-2 border bg-rose-500/10 border-rose-500/25 text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* New Password */}
            <div className="space-y-1.5">
              <label htmlFor="new-password" className="block text-xs font-medium text-[#D1D5DB]">
                وشەی نهێنی نوێ
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute right-3.5 top-3 text-[#6B7280]" />
                <input
                  id="new-password"
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  dir="ltr"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#0E1115] border border-white/[0.08] rounded-xl pr-10 pl-10 py-2.5 text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-[#25B889] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setShowNewPassword(!showNewPassword);
                  }}
                  aria-label={showNewPassword ? 'شاردنەوەی وشەی نهێنی' : 'پیشاندانی وشەی نهێنی'}
                  className="absolute left-3 top-2.5 text-[#6B7280] hover:text-[#25B889] transition-colors cursor-pointer p-0.5"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div className="space-y-1.5">
              <label htmlFor="confirm-password" className="block text-xs font-medium text-[#D1D5DB]">
                دووبارەکردنەوەی وشەی نهێنی
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute right-3.5 top-3 text-[#6B7280]" />
                <input
                  id="confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  dir="ltr"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#0E1115] border border-white/[0.08] rounded-xl pr-10 pl-10 py-2.5 text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-[#25B889] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setShowConfirmPassword(!showConfirmPassword);
                  }}
                  aria-label={showConfirmPassword ? 'شاردنەوەی وشەی نهێنی' : 'پیشاندانی وشەی نهێنی'}
                  className="absolute left-3 top-2.5 text-[#6B7280] hover:text-[#25B889] transition-colors cursor-pointer p-0.5"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Requirements Indicator */}
            <div className="space-y-1.5 pt-1 text-[11px] text-[#8B93A1]">
              <div className={`flex items-center gap-1.5 ${hasMinLength ? 'text-emerald-400' : 'text-[#6B7280]'}`}>
                {hasMinLength ? <Check className="w-3.5 h-3.5" /> : <div className="w-3.5 h-3.5 rounded-full border border-current" />}
                <span className="font-num">لانیکەم ٨ پیت یان هێما</span>
              </div>
              <div className={`flex items-center gap-1.5 ${hasNumberOrSymbol ? 'text-emerald-400' : 'text-[#6B7280]'}`}>
                {hasNumberOrSymbol ? <Check className="w-3.5 h-3.5" /> : <div className="w-3.5 h-3.5 rounded-full border border-current" />}
                <span>ژمارە یان هێمای تایبەت</span>
              </div>
              <div className={`flex items-center gap-1.5 ${passwordsMatch ? 'text-emerald-400' : 'text-[#6B7280]'}`}>
                {passwordsMatch ? <Check className="w-3.5 h-3.5" /> : <div className="w-3.5 h-3.5 rounded-full border border-current" />}
                <span>هاوتا بوونی هەردوو خانەکە</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isLoading || !hasMinLength || !passwordsMatch}
              className="w-full bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold py-3 rounded-2xl text-xs transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-40 mt-2"
            >
              {isSubmitting ? (
                <div className="w-4 h-4 border-2 border-[#06130E] border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>تۆمارکردنی وشەی نهێنی و چوونەژوورەوە</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Sign Out Option */}
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              logout();
            }}
            className="inline-flex items-center gap-1.5 text-xs text-[#8B93A1] hover:text-white transition-colors cursor-pointer py-1 px-3"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>چوونەدەرەوە لە هەژمار</span>
          </button>
        </div>

      </div>
    </div>
  );
};
