import React from 'react';
import { Home, TrendingUp, Users, User } from 'lucide-react';
import { triggerHaptic } from '../utils/telegram.ts';

export type TabType = 'home' | 'progress' | 'community' | 'profile';

interface BottomNavProps {
  activeTab: TabType;
  onChangeTab: (tab: TabType) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onChangeTab }) => {
  const tabs = [
    { id: 'home' as TabType, labelKu: 'سەرەتا', icon: Home },
    { id: 'progress' as TabType, labelKu: 'پێشکەوتنم', icon: TrendingUp },
    { id: 'community' as TabType, labelKu: 'کۆمەڵگا', icon: Users },
    { id: 'profile' as TabType, labelKu: 'هەژمار', icon: User },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 max-w-[430px] mx-auto z-40 bg-[#0E1115]/95 backdrop-blur-md border-t border-x border-white/[0.07] pb-[max(0.5rem,env(safe-area-inset-bottom))] select-none">
      <div className="w-full grid grid-cols-4 h-[60px] items-center px-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onChangeTab(tab.id);
              }}
              className={`flex flex-col items-center justify-center h-full min-h-[48px] w-full transition-colors cursor-pointer relative ${
                isActive ? 'text-[#25B889]' : 'text-[#6B7280] hover:text-[#D1D5DB]'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 w-7 h-[2px] rounded-b-full bg-[#25B889]" />
              )}
              <Icon
                className={`w-[20px] h-[20px] transition-transform duration-150 ${
                  isActive ? 'stroke-[2.2]' : 'stroke-[1.7]'
                }`}
              />
              <span
                className={`text-[10.5px] mt-1 truncate transition-colors ${
                  isActive ? 'font-bold text-[#25B889]' : 'font-medium text-[#8B93A1]'
                }`}
              >
                {tab.labelKu}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
