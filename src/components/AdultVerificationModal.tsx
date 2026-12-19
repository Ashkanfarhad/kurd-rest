import React, { useState } from 'react';
import { X, ShieldCheck, AlertTriangle, CheckCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { triggerHaptic } from '../utils/telegram.ts';

interface AdultVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVerified?: () => void;
}

export const AdultVerificationModal: React.FC<AdultVerificationModalProps> = ({ isOpen, onClose, onVerified }) => {
  const { verifyAdultStatus } = useAuth();
  const [isChecked, setIsChecked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleVerify = async () => {
    if (!isChecked) {
      setError('تکایە سەرەتا بەڵێننامەکە پەسەند بکە.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await verifyAdultStatus();
      triggerHaptic('success');
      if (onVerified) onVerified();
      onClose();
    } catch (err: any) {
      setError(err.message || 'هەڵەیەک ڕوویدا لە پشتڕاستکردنەوەی تەمەن');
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

      <div className="relative z-10 bg-[#151921] border-t sm:border border-white/[0.08] rounded-t-3xl sm:rounded-3xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col pb-safe">
        <div className="sm:hidden w-10 h-1 bg-white/15 rounded-full mx-auto my-2.5" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.07] bg-[#0E1115]/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#25B889]/10 border border-[#25B889]/25 text-[#25B889] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-bold text-[#F2F4F7] text-sm font-num">پشتڕاستکردنەوەی تەمەنی سەروو ١٨ ساڵ</h3>
              <p className="text-[10.5px] text-[#8B93A1]">پاراستنی بەکارهێنەران و ناوەڕۆک</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="داخستنی بەڵێننامە"
            onClick={onClose}
            className="text-[#8B93A1] hover:text-white p-1 rounded-xl hover:bg-[#1C212C] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-3.5 text-right text-xs leading-relaxed text-[#8B93A1]">
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-2xl space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="text-xs">ئاگاداری گرنگ:</span>
            </div>
            <p className="text-[11px] text-[#E5E7EB] font-num">
              بەرنامەکانی تایبەت بە چاکسازیی پۆرنۆگرافی و ژوورەکانی گفتوگۆی تایبەت تەنها بۆ کەسانی سەروو ١٨ ساڵ ڕێگەپێدراوە.
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="font-semibold text-white text-xs">تایبەتمەندی و ئاسایشی زانیارییەکانت:</p>
            <ul className="list-disc list-inside space-y-0.5 text-[#8B93A1] text-[11px]">
              <li>هیچ وێنە یان ناوەڕۆکی نەشیاو کۆناکرێتەوە.</li>
              <li>ناسنامەی بەکارهێنەر بە شێوەی خوازراو و پارێزراو دەمێنێتەوە.</li>
            </ul>
          </div>

          {/* Consent Checkbox */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setIsChecked(!isChecked);
            }}
            className={`w-full flex items-start gap-2.5 p-3 rounded-2xl border text-right transition-colors cursor-pointer ${
              isChecked ? 'bg-[#25B889]/10 border-[#25B889]/40 text-[#F2F4F7]' : 'bg-[#0E1115] border-white/[0.07] text-[#8B93A1]'
            }`}
          >
            <div className={`w-4 h-4 rounded-md border mt-0.5 flex items-center justify-center shrink-0 ${isChecked ? 'bg-[#25B889] border-[#25B889]' : 'border-[#6B7280]'}`}>
              {isChecked && <CheckCircle className="w-3.5 h-3.5 text-[#06130E]" />}
            </div>
            <span className="text-[11px] leading-relaxed font-num">
              من دووپاتی دەکەمەوە کە تەمەنم لە ١٨ ساڵ کەمتر نییە و بە مەبەستی فێربوون و چاکسازیی کەسی ئەم بەشە بەکاردەهێنم.
            </span>
          </button>

          {error && (
            <p className="text-rose-400 text-[11px] font-medium">{error}</p>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-white/[0.07] bg-[#0E1115]/70 flex items-center gap-2">
          <button
            type="button"
            onClick={handleVerify}
            disabled={isSubmitting}
            className="flex-1 py-3 bg-[#25B889] hover:bg-[#1FA479] disabled:opacity-50 text-[#06130E] font-bold text-xs rounded-2xl transition-transform active:scale-[0.98] cursor-pointer"
          >
            {isSubmitting ? 'خەریکی پشتڕاستکردنەوە...' : 'پشتڕاستکردنەوە'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-3 text-xs text-[#8B93A1] hover:text-white rounded-2xl hover:bg-[#1C212C] transition-colors cursor-pointer"
          >
            داخستن
          </button>
        </div>
      </div>
    </div>
  );
};
