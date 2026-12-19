import React, { useState } from 'react';
import { X, Award, Download, Share2, CheckCircle2 } from 'lucide-react';
import { triggerHaptic } from '../utils/telegram.ts';

interface CertificateModalProps {
  isOpen: boolean;
  onClose: () => void;
  userName: string;
  challengeTitle: string;
  completionDate: string;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  isOpen,
  onClose,
  userName,
  challengeTitle,
  completionDate
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleDownload = () => {
    triggerHaptic('success');
    setFeedback('بڕوانامەکەت بە سەرکەوتوویی ئامادە کرا بۆ داگرتن.');
    setTimeout(() => setFeedback(null), 3000);
  };

  const handleShare = () => {
    triggerHaptic('selection');
    setFeedback('بەستەری هاوبەشکردنی بڕوانامە ئامادە کرا.');
    setTimeout(() => setFeedback(null), 3000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        role="presentation"
        aria-hidden="true"
        className="fixed inset-0" 
        onClick={onClose} 
      />

      <div className="relative z-10 bg-[#151921] border-t sm:border border-amber-500/30 rounded-t-3xl sm:rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col pb-safe">
        <div className="sm:hidden w-10 h-1 bg-white/15 rounded-full mx-auto my-2.5" />

        {/* Top Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.07] bg-[#0E1115]/70">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-400" />
            <h3 className="font-display font-bold text-[#F2F4F7] text-sm">بڕوانامەی فەرمی چاکسازی</h3>
          </div>
          <button
            type="button"
            aria-label="داخستنی بڕوانامە"
            onClick={onClose}
            className="text-[#8B93A1] hover:text-white p-1 rounded-xl hover:bg-[#1C212C] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Certificate Sheet Display */}
        <div className="p-5 overflow-y-auto">
          <div className="relative bg-[#0E1115] border border-amber-500/25 rounded-2xl p-5 text-center space-y-3.5">
            {/* Emblem */}
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center mx-auto text-amber-400">
              <Award className="w-6 h-6" />
            </div>

            <div className="space-y-0.5">
              <span className="text-[10px] font-semibold tracking-wider text-amber-400">ئەکادیمیای کورد ڕیسێت</span>
              <h2 className="font-display text-lg font-bold text-white">بڕوانامەی دەستکەوتی کەسی</h2>
              <p className="text-[11px] text-[#8B93A1]">بە فەرمی لە پلاتفۆرمی چاکسازیی کورد ڕیسێت</p>
            </div>

            <div className="py-1 space-y-0.5">
              <p className="text-[11px] text-[#8B93A1]">ئەم بەڵگەنامەیە پێشکەش دەکرێت بە:</p>
              <h3 className="font-display text-lg font-bold text-[#25B889] underline decoration-[#25B889]/30 underline-offset-4">
                {userName || 'قارەمانی ڕیسێت'}
              </h3>
            </div>

            <p className="text-xs text-[#E5E7EB] leading-relaxed max-w-sm mx-auto">
              بۆ تەواوکردنی سەرکەوتووانەی <strong className="text-white">{challengeTitle}</strong> و نیشاندانی ئیرادەیەکی بەهێز لەسەر بەڵێنی چاکسازی.
            </p>

            <div className="pt-2.5 border-t border-white/[0.07] flex items-center justify-between text-[10px] text-[#8B93A1]">
              <div className="text-right">
                <span className="block text-[9px] text-[#6B7280]">بەرواری دەرچوون:</span>
                <span className="font-num text-[#D1D5DB]">{completionDate || '٢٠٢٦-١٠-٣١'}</span>
              </div>
              <div className="flex items-center gap-1 text-[#25B889] font-semibold text-xs">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>پشتڕاستکراوە</span>
              </div>
            </div>
          </div>

          {feedback && (
            <div className="mt-3 p-2.5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 rounded-xl text-xs text-center font-medium">
              {feedback}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="p-4 border-t border-white/[0.07] bg-[#0E1115]/70 flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="flex-1 py-3 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs rounded-2xl flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>داگرتنی بڕوانامە</span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="px-4 py-3 bg-[#151921] hover:bg-[#1C212C] text-[#E5E7EB] text-xs font-semibold rounded-2xl border border-white/[0.08] flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span>هاوبەشکردن</span>
          </button>
        </div>
      </div>
    </div>
  );
};
