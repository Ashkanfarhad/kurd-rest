import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { ShieldAlert, ChevronDown, CheckCircle2, User, UserCog, UserPlus } from 'lucide-react';
import { triggerHaptic } from '../utils/telegram.ts';

interface HeaderProps {
  onOpenEmergency: () => void;
  onOpenCheckin: () => void;
  activeTab: string;
}

export const Header: React.FC<HeaderProps> = ({ onOpenEmergency, onOpenCheckin, activeTab }) => {
  const { user, isDemoMode, loginDemo } = useAuth();
  const [showDemoMenu, setShowDemoMenu] = useState(false);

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
              {tabTitlesKu[activeTab] || 'KURD RESET'}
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

          {/* Demo simulation menu */}
          {isDemoMode && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setShowDemoMenu(!showDemoMenu);
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-[#151921] border border-white/[0.08] text-amber-300 rounded-lg text-[10px] font-medium hover:bg-[#1C212C] transition-colors cursor-pointer"
                title="گۆڕینی هەژماری تاقیکاری"
              >
                <span>تاقیکاری</span>
                <ChevronDown className="w-3 h-3" />
              </button>

              {showDemoMenu && (
                <>
                  <div role="presentation" aria-hidden="true" className="fixed inset-0 z-40" onClick={() => setShowDemoMenu(false)} />
                  <div className="absolute left-0 mt-2 w-52 bg-[#151921] border border-white/[0.08] rounded-xl shadow-2xl p-1.5 z-50 text-right space-y-1">
                    <div className="px-2.5 py-1 text-[10px] text-[#8B93A1] font-medium border-b border-white/[0.06] pb-1 mb-1">
                      هەژماری تاقیکاری:
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        loginDemo('admin');
                        setShowDemoMenu(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 text-xs rounded-lg transition-colors text-right cursor-pointer ${
                        user?.role === 'admin' ? 'bg-[#25B889]/15 text-[#25B889]' : 'text-[#D1D5DB] hover:bg-[#1C212C]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <UserCog className="w-3.5 h-3.5" />
                        <span>سەرپەرشتیار (Admin)</span>
                      </div>
                      {user?.role === 'admin' && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        loginDemo('user');
                        setShowDemoMenu(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 text-xs rounded-lg transition-colors text-right cursor-pointer ${
                        user?.role === 'user' && user.streakDays > 0 ? 'bg-[#25B889]/15 text-[#25B889]' : 'text-[#D1D5DB] hover:bg-[#1C212C]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <User className="w-3.5 h-3.5" />
                        <span>ئەندامی چالاک (١٤ ڕۆژ)</span>
                      </div>
                      {user?.role === 'user' && user.streakDays > 0 && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        loginDemo('new');
                        setShowDemoMenu(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 text-xs rounded-lg transition-colors text-right cursor-pointer ${
                        user?.totalCheckins === 0 ? 'bg-[#25B889]/15 text-[#25B889]' : 'text-[#D1D5DB] hover:bg-[#1C212C]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>بەکارهێنەری نوێ (ڕۆژی ٠)</span>
                      </div>
                      {user?.totalCheckins === 0 && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
