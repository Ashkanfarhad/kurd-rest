import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { Clock, ShieldAlert, RefreshCw, LogOut, CheckCircle, Shield } from 'lucide-react';
import { triggerHaptic } from '../../utils/telegram.ts';

export const BetaPendingView: React.FC = () => {
  const { user, betaStatus, signOut, refreshUser, switchSimulationUser, isConfigured } = useAuth();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    triggerHaptic('medium');
    try {
      await refreshUser();
      triggerHaptic('success');
      setFeedback('دۆخی هەژمارەکەت پشکێنرا.');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setFeedback('هەڵەیەک لە نوێکردنەوە ڕوویدا.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const isSuspended = betaStatus === 'suspended';

  return (
    <div className="min-h-screen bg-[#080A0D] text-[#F2F4F7] flex flex-col justify-center items-center px-4 py-8 font-sans selection:bg-[#25B889] selection:text-[#06130E]">
      <div className="w-full max-w-sm space-y-5 text-right">
        
        {/* Status Badge & Logo */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#151921] border border-white/[0.08]">
            {isSuspended ? (
              <ShieldAlert className="w-6 h-6 text-rose-400" />
            ) : (
              <Clock className="w-6 h-6 text-amber-400" />
            )}
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-[#F2F4F7]">
              {isSuspended ? 'دەستگەیشتن ڕاگیراوە' : 'لە چاوەڕوانی پەسەندکردن'}
            </h1>
            <p className="text-xs text-[#8B93A1]">پشکنین و چالاککردنی هەژمار</p>
          </div>
        </div>

        {/* Card Body */}
        <div className="bg-[#151921] border border-white/[0.08] rounded-3xl p-5 shadow-xl space-y-4">
          <div className="space-y-2 text-xs leading-relaxed text-[#8B93A1]">
            <p className="text-sm font-bold text-[#F2F4F7]">
              سڵاو {user?.firstName || user?.username || 'هاوڕێی ئازیز'}،
            </p>
            {isSuspended ? (
              <p className="text-rose-300">
                بەشداریکردنت لە وەشانی تاقیکاری تایبەت بۆ ماوەیەکی کاتی ڕاگیراوە. تکایە بۆ زانیاری زیاتر پەیوەندی بە بەڕێوەبەرەوە بکە.
              </p>
            ) : (
              <p>
                هەژمارەکەت بە سەرکەوتوویی تۆمارکراوە. لەبەر ئەوەی پلاتفۆرمی <span className="text-[#25B889] font-bold">کورد ڕیسێت</span> لە قۆناغی تاقیکاریی داخراودایە، دەستگەیشتن پێویستی بە پەسەندکردن هەیە لە لایەن سەرپەرشتیارەوە.
              </p>
            )}
            <p className="text-[10.5px] text-[#6B7280]">
              هەر کاتێک هەژمارەکەت پەسەندکرا، بە ئۆتۆماتیکی پلاتفۆرم بۆت کراوە دەبێت.
            </p>
          </div>

          {/* User Details Overview */}
          <div className="bg-[#0E1115] border border-white/[0.07] rounded-2xl divide-y divide-white/[0.06] text-xs">
            <div className="flex justify-between items-center px-3 py-2.5">
              <span className="text-[#6B7280]">ئیمەیڵ</span>
              <span className="font-mono text-[#E5E7EB] text-[11px]" dir="ltr">{user?.username || user?.id}</span>
            </div>
            <div className="flex justify-between items-center px-3 py-2.5">
              <span className="text-[#6B7280]">دۆخی پەسەندکردن</span>
              <span className={`text-[11px] font-bold ${isSuspended ? 'text-rose-300' : 'text-amber-300'}`}>
                {isSuspended ? 'ڕاگیراوە' : 'لە چاوەڕوانیدایە'}
              </span>
            </div>
          </div>

          {feedback && (
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Actions */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="w-full bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold py-3 rounded-2xl text-xs transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>پشکنینی دووبارەی دۆخی هەژمار</span>
            </button>

            <button
              type="button"
              onClick={signOut}
              className="w-full bg-[#0E1115] hover:bg-[#1C212C] text-[#8B93A1] hover:text-[#F2F4F7] font-semibold py-2.5 rounded-2xl text-xs transition-all flex items-center justify-center gap-2 border border-white/[0.07] cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-[#6B7280]" />
              <span>دەرچوون لەم هەژمارە</span>
            </button>
          </div>
        </div>

        {/* Development preview shortcuts */}
        {!isConfigured && (
          <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-3 space-y-1.5">
            <span className="text-[10px] font-bold text-[#8B93A1] block">تاقیکردنەوەی خێرا:</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  switchSimulationUser('admin');
                }}
                className="flex-1 py-1.5 px-2 rounded-xl bg-[#0E1115] hover:bg-[#1C212C] text-[10px] text-[#E5E7EB] border border-white/[0.07] font-medium flex items-center justify-center gap-1 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5 text-[#25B889]" />
                <span>سەرپەرشتیار</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  switchSimulationUser('tester');
                }}
                className="flex-1 py-1.5 px-2 rounded-xl bg-[#0E1115] hover:bg-[#1C212C] text-[10px] text-[#E5E7EB] border border-white/[0.07] font-medium flex items-center justify-center gap-1 cursor-pointer"
              >
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>پەسەندکراو</span>
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
