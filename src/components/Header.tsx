import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { triggerHaptic } from '../utils/telegram.ts';

interface HeaderProps {
  onOpenEmergency: () => void;
  onOpenCheckin: () => void;
  activeTab: string;
}

export const Header: React.FC<HeaderProps> = ({ onOpenEmergency }) => {
  return (
    <header className="sticky top-0 z-30 bg-[#0B0E13]/95 backdrop-blur-md border-b border-white/[0.06] px-4 h-14 flex items-center justify-between select-none w-full">
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="w-8 h-8 rounded-xl bg-[#131720] flex items-center justify-center">
          <span className="text-[#25B889] font-bold text-base leading-none">ڕ</span>
        </div>
        <span className="font-bold text-[15px] text-[#F2F4F7] whitespace-nowrap">
          کورد ڕیسێت
        </span>
      </div>

      <button
        type="button"
        onClick={() => {
          triggerHaptic('warning');
          onOpenEmergency();
        }}
        className="flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-rose-500/10 hover:bg-rose-500/15 active:scale-[0.98] text-rose-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        title="فریاگوزاری"
      >
        <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
        <span>فریاگوزاری</span>
      </button>
    </header>
  );
};
