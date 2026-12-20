import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { triggerHaptic } from '../utils/telegram.ts';

interface HeaderProps {
  onOpenEmergency: () => void;
  onOpenCheckin: () => void;
  activeTab: string;
}

export const Header: React.FC<HeaderProps> = ({ onOpenEmergency, activeTab }) => {
  const tabTitlesKu: Record<string, string> = {
    home: 'سەرەتا',
    progress: 'پێشکەوتنم',
    community: 'کۆمەڵگا',
    profile: 'هەژمار',
    admin: 'بەڕێوەبردن'
  };

  return (
    <header className="sticky top-0 z-30 bg-[#0E1115]/95 backdrop-blur-md border-b border-white/[0.07] px-4 py-2.5 select-none w-full">
      <div className="w-full flex items-center justify-between gap-2">
        {/* Brand Identity */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#151921] border border-white/[0.08] flex items-center justify-center">
            <span className="font-display text-[#25B889] font-bold text-sm tracking-tight">ڕ</span>
          </div>
          <div className="flex flex-col">
            <span className="font-display font-bold text-[13px] tracking-tight text-[#F2F4F7] leading-tight">
              کورد ڕیسێت
            </span>
            <span className="text-[10.5px] text-[#8B93A1] font-medium leading-tight">
              {tabTitlesKu[activeTab] || 'کورد ڕیسێت'}
            </span>
          </div>
        </div>

        {/* Quick Action Area */}
        <div className="flex items-center gap-2">
          {/* Emergency SOS Button */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('warning');
              onOpenEmergency();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#191519] hover:bg-[#23191D] active:scale-[0.98] border border-rose-500/25 text-rose-300 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            title="فریاگوزاری و ئارامبوونەوە لە کاتی تەنگژە"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
            <span className="text-[11px] font-semibold">فریاگوزاری</span>
          </button>
        </div>
      </div>
    </header>
  );
};
