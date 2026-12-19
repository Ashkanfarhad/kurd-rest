import React, { useState, useEffect } from 'react';
import { X, ShieldAlert, Wind, Droplets, HeartHandshake, CheckCircle } from 'lucide-react';
import { triggerHaptic } from '../utils/telegram.ts';

interface EmergencyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const EmergencyModal: React.FC<EmergencyModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<'breathe' | 'ground' | 'cold' | 'helpline'>('breathe');
  const [breathPhase, setBreathPhase] = useState<'inhale' | 'hold' | 'exhale'>('inhale');
  const [timerCount, setTimerCount] = useState(4);
  const [isBreathingActive, setIsBreathingActive] = useState(true);

  // 4-7-8 Breathing Cycle
  useEffect(() => {
    if (!isOpen || activeTab !== 'breathe' || !isBreathingActive) return;

    const interval = setInterval(() => {
      setTimerCount((prev) => {
        if (prev > 1) return prev - 1;

        if (breathPhase === 'inhale') {
          setBreathPhase('hold');
          return 7;
        } else if (breathPhase === 'hold') {
          setBreathPhase('exhale');
          return 8;
        } else {
          setBreathPhase('inhale');
          return 4;
        }
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isOpen, activeTab, breathPhase, isBreathingActive]);

  if (!isOpen) return null;

  const phaseKu = {
    inhale: 'هەناسەی قووڵ هەڵمژە (لە لووتەوە)',
    hold: 'هەناسەکەت ڕابگرە لە سنگتدا',
    exhale: 'بە هێواشی فڕێی بدە دەرەوە (لە دەمەوە)'
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      {/* Backdrop */}
      <div 
        role="presentation"
        aria-hidden="true"
        className="fixed inset-0" 
        onClick={onClose} 
      />

      <div className="relative z-10 bg-[#151921] border-t sm:border border-white/[0.08] rounded-t-3xl sm:rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[90vh] pb-safe">
        {/* Mobile Drag Handle */}
        <div className="sm:hidden w-10 h-1 bg-white/15 rounded-full mx-auto my-2.5" />

        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.07] bg-[#0E1115]/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-bold text-[#F2F4F7] text-sm">فریاگوزاری و ئارامبوونەوە</h3>
              <p className="text-[11px] text-[#8B93A1]">شەپۆلەکە کاتییە؛ بە هێمنی هەناسە بدە</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="داخستنی فریاگوزاری"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="text-[#8B93A1] hover:text-white p-1 rounded-xl hover:bg-[#1C212C] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1 p-1.5 bg-[#0E1115]/70 border-b border-white/[0.07] text-xs font-num">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setActiveTab('breathe');
            }}
            className={`flex-1 py-2 px-1 rounded-xl font-medium transition-all text-center cursor-pointer text-[11px] ${
              activeTab === 'breathe' ? 'bg-[#25B889] text-[#06130E] font-bold' : 'text-[#8B93A1] hover:bg-[#1C212C]'
            }`}
          >
            هەناسەدانی ٤-٧-٨
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setActiveTab('ground');
            }}
            className={`flex-1 py-2 px-1 rounded-xl font-medium transition-all text-center cursor-pointer text-[11px] ${
              activeTab === 'ground' ? 'bg-[#25B889] text-[#06130E] font-bold' : 'text-[#8B93A1] hover:bg-[#1C212C]'
            }`}
          >
            هۆشیاری ٥-٤-٣-٢-١
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setActiveTab('cold');
            }}
            className={`flex-1 py-2 px-1 rounded-xl font-medium transition-all text-center cursor-pointer text-[11px] ${
              activeTab === 'cold' ? 'bg-[#25B889] text-[#06130E] font-bold' : 'text-[#8B93A1] hover:bg-[#1C212C]'
            }`}
          >
            ئاوی سارد
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setActiveTab('helpline');
            }}
            className={`flex-1 py-2 px-1 rounded-xl font-medium transition-all text-center cursor-pointer text-[11px] ${
              activeTab === 'helpline' ? 'bg-[#25B889] text-[#06130E] font-bold' : 'text-[#8B93A1] hover:bg-[#1C212C]'
            }`}
          >
            ڕاوێژکاری
          </button>
        </div>

        {/* Modal Content Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-right">
          {activeTab === 'breathe' && (
            <div className="flex flex-col items-center text-center py-2 space-y-5">
              <div className="relative flex items-center justify-center">
                <div
                  className={`w-36 h-36 rounded-full border-2 flex flex-col items-center justify-center transition-all duration-1000 ${
                    breathPhase === 'inhale'
                      ? 'scale-110 border-[#25B889] bg-[#25B889]/10'
                      : breathPhase === 'hold'
                      ? 'scale-105 border-amber-400 bg-amber-400/10'
                      : 'scale-90 border-sky-400 bg-sky-400/10'
                  }`}
                >
                  <Wind className="w-5 h-5 text-[#25B889] mb-1" />
                  <span className="text-4xl font-num font-bold text-white leading-none">{timerCount}</span>
                  <span className="text-[10px] text-[#8B93A1] mt-1">چرکە</span>
                </div>
              </div>

              <div className="space-y-1">
                <h4 className="font-display text-sm font-bold text-white">{phaseKu[breathPhase]}</h4>
                <p className="text-[11px] text-[#8B93A1] max-w-xs mx-auto leading-relaxed">
                  ئەم تەکنیکە لێدانی دڵ هێواش دەکاتەوە و بەشی بیرکردنەوەی مێشک لە گوشار ڕزگار دەکات.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsBreathingActive(!isBreathingActive)}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#0E1115] border border-white/[0.08] hover:border-[#25B889]/50 text-[#E5E7EB] transition-colors cursor-pointer"
              >
                {isBreathingActive ? 'ڕاگرتنی کاتیی کاتژمێر' : 'دەستپێکردنەوە'}
              </button>
            </div>
          )}

          {activeTab === 'ground' && (
            <div className="space-y-3">
              <p className="text-xs text-[#8B93A1] leading-relaxed">
                سەرنجت بگەڕێنەوە بۆ ژینگەی فیزیکی ئێستات تاوەکو پەستانی کتوپڕ هێور بێتەوە:
              </p>
              
              <div className="bg-[#0E1115] border border-white/[0.07] rounded-2xl divide-y divide-white/[0.06]">
                <div className="p-3 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#25B889]/15 text-[#25B889] font-num font-bold text-xs flex items-center justify-center shrink-0">٥</span>
                  <p className="text-xs text-[#E5E7EB] font-num">سەیری دەوروبەرت بکە و ناوی <strong>٥ شت</strong> بهێنە کە دەیانبینی (پەنجەرە، مێز، چرا...).</p>
                </div>
                <div className="p-3 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#25B889]/15 text-[#25B889] font-num font-bold text-xs flex items-center justify-center shrink-0">٤</span>
                  <p className="text-xs text-[#E5E7EB] font-num">دەست لە <strong>٤ شت</strong> بدە و هەست بە زبری، ساردی یان نەرمییەکەی بکە.</p>
                </div>
                <div className="p-3 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#25B889]/15 text-[#25B889] font-num font-bold text-xs flex items-center justify-center shrink-0">٣</span>
                  <p className="text-xs text-[#E5E7EB] font-num">گوێ لە <strong>٣ دەنگ</strong> بگرە لە دەوروبەرت (دەنگی با، فێنککەرەوە، جووڵە...).</p>
                </div>
                <div className="p-3 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#25B889]/15 text-[#25B889] font-num font-bold text-xs flex items-center justify-center shrink-0">٢</span>
                  <p className="text-xs text-[#E5E7EB] font-num">هەست بە <strong>٢ بۆن</strong> بکە لە ژینگەکەتدا.</p>
                </div>
                <div className="p-3 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#25B889]/15 text-[#25B889] font-num font-bold text-xs flex items-center justify-center shrink-0">١</span>
                  <p className="text-xs text-[#E5E7EB]">تامی دەمت بکە یان قومێک ئاوی سارد بخۆرەوە.</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'cold' && (
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 rounded-2xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-center mx-auto text-sky-400">
                <Droplets className="w-6 h-6" />
              </div>
              <h4 className="font-display text-sm font-bold text-white">ڕیسێتی ئاوی سارد</h4>
              <p className="text-xs text-[#8B93A1] leading-relaxed text-right max-w-md mx-auto font-num">
                کاتێک ئاوی سارد دەدەیت لە دەموچاوت، لێدانی دڵ بە شێوەیەکی فیسیۆلۆجی بە ڕێژەی ١٠ بۆ ٢٥٪ دادەبەزێت. ئەمەش دەستبەجێ پەستانی دەروونی هێور دەکاتەوە.
              </p>
              <div className="bg-[#0E1115] p-3.5 rounded-2xl border border-white/[0.07] text-right space-y-2 text-xs font-num">
                <div className="flex items-center gap-2 text-sky-300 font-semibold">
                  <CheckCircle className="w-4 h-4" />
                  <span>هەنگاوەکانی جێبەجێکردن:</span>
                </div>
                <p className="text-[#E5E7EB]">١. ئێستا تەلەفۆنەکەت لەسەر مێز دابنێ.</p>
                <p className="text-[#E5E7EB]">٢. بڕۆ بۆ دەستشۆر و بۆ ماوەی ٣٠ چرکە ئاوی سارد بدە لە دەموچاوت و مل.</p>
                <p className="text-[#E5E7EB]">٣. لە ژوورەکەت دەربچۆ بۆ لای خێزانەکەت یان شوێنێکی کراوە.</p>
              </div>
            </div>
          )}

          {activeTab === 'helpline' && (
            <div className="space-y-3">
              <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-2xl space-y-1.5 text-right">
                <h5 className="text-xs font-bold text-amber-300 flex items-center gap-2">
                  <HeartHandshake className="w-4 h-4" />
                  <span>ئاگاداری گرنگی پزیشکی و دەروونی</span>
                </h5>
                <p className="text-[11px] text-[#E5E7EB] leading-relaxed">
                  پلاتفۆرمی کورد ڕیسێت خزمەتگوزارییەکی پەروەردەیی و خۆڕێکخستنەوەی کەسییە و جێگەی چارەسەری پزیشکی ناگرێتەوە. ئەگەر پێویستت بە یارمەتی زیاترە، پەیوەندیکردن بە پسپۆڕی دەروونی ڕێگای تەندروستە.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 bg-[#0E1115] border border-white/[0.07] rounded-2xl text-right space-y-1 text-[#8B93A1]">
                  <p className="font-semibold text-white">تۆ لەم گەشتەدا بە تەنها نیت!</p>
                  <p className="text-[11px] text-[#6B7280]">
                    هەزاران هاوڕێی وەک تۆ بە سەرکەوتوویی بەسەر ئەم شەپۆلانەدا زاڵبوون. دەتوانیت لە بەشی کۆمەڵگا لەگەڵ هاوڕێکانتدا بیت.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-white/[0.07] bg-[#0E1115]/70 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              onClose();
            }}
            className="w-full py-3 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs rounded-2xl transition-transform active:scale-[0.98] cursor-pointer"
          >
            سوپاس، ئێستا هەست بە هێمنی زیاتر دەکەم
          </button>
        </div>
      </div>
    </div>
  );
};
