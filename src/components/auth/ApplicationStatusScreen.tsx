import React, { useState } from 'react';
import { 
  Clock, 
  ShieldAlert, 
  RefreshCw, 
  LogOut, 
  CheckCircle2, 
  XCircle,
  HelpCircle,
  FileText
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { triggerHaptic } from '../../utils/telegram.ts';

export const ApplicationStatusScreen: React.FC = () => {
  const { user, applicationStatus, paymentStatus, isMembershipExpired, refreshUser, signOut } = useAuth();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    triggerHaptic('medium');
    try {
      await refreshUser();
      triggerHaptic('success');
      setFeedback('دۆخی داواکارییەکەت پشکێنرا.');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setFeedback('هەڵەیەک لە نوێکردنەوەدا ڕوویدا.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const status = applicationStatus || 'pending';
  const isRejected = status === 'rejected';
  const isSuspended = status === 'suspended';
  const isExpired = Boolean(isMembershipExpired && !isRejected && !isSuspended);

  return (
    <div className="min-h-screen bg-[#080A0D] text-[#F2F4F7] flex flex-col justify-center items-center px-4 py-8 font-sans selection:bg-[#25B889] selection:text-[#06130E]" dir="rtl">
      <div className="w-full max-w-[420px] space-y-4 text-right">
        
        {/* Status Icon */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#151921] border border-white/[0.08]">
            {isRejected ? (
              <XCircle className="w-6 h-6 text-rose-400" />
            ) : isSuspended ? (
              <ShieldAlert className="w-6 h-6 text-rose-400" />
            ) : isExpired ? (
              <Clock className="w-6 h-6 text-rose-400" />
            ) : (
              <Clock className="w-6 h-6 text-amber-400" />
            )}
          </div>

          <h1 className="font-display text-lg font-semibold text-[#F2F4F7]">
            {isRejected 
              ? 'داواکاری ئەندامبوون پەسەند نەکرا' 
              : isSuspended 
              ? 'دەستگەیشتنی ئەم هەژمارە ڕاگیراوە' 
              : isExpired
              ? 'ماوەی ئەندامێتیت بەسەرچووە'
              : 'چاوەڕێبکە تا ئەدمین پەسەندت دەکات'}
          </h1>
        </div>

        {/* Content Card */}
        <div className="bg-[#0E1115] border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <div className="space-y-2 text-xs text-[#9CA3AF] leading-relaxed">
            <p className="font-display text-sm font-semibold text-[#F2F4F7]">
              سڵاو {user?.firstName || 'ئەندامی بەڕێز'}،
            </p>

            {isRejected ? (
              <div className="space-y-2">
                <p className="text-rose-200">
                  داواکاری ئەندامبوونەکەت لە لایەن دەستەی سەرپەرشتیارانەوە پەسەند نەکرا لەم قۆناغەدا.
                </p>
                {paymentStatus === 'refund_required' || paymentStatus === 'refunded' ? (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-xl text-[11px] text-amber-200 space-y-1">
                    <span className="font-semibold block">
                      {paymentStatus === 'refunded' ? 'پارەکەت گەڕێندرایەوە:' : 'ڕێکاری گەڕاندنەوەی پارە:'}
                    </span>
                    <p className="text-[#D1D5DB]">
                      {paymentStatus === 'refunded' 
                        ? 'بڕی ١٠،٠٠٠ دیناری عێراقی بە سەرکەوتوویی گەڕێندرایەوە بۆ ئەژمارەکەت.'
                        : 'بڕی ١٠،٠٠٠ دیناری عێراقی لە لایەن بەڕێوەبەرایەتییەوە دەگەڕێندرێتەوە بۆ هەژمارەکەت.'}
                    </p>
                  </div>
                ) : null}
              </div>
            ) : isSuspended ? (
              <p className="text-rose-300">
                بەهۆی سەرپێچی لە ڕێساکانی بەکارهێنان یان بڕیاری سەرپەرشتیار، دەستگەیشتنی ئەم هەژمارە بە شێوەیەکی کاتی ڕاگیراوە.
              </p>
            ) : isExpired ? (
              <div className="space-y-2">
                <p className="text-rose-200">
                  ماوەی دەستگەیشتنی دیاریکراو بۆ ئەندامێتیت کۆتایی هاتووە
                  {user?.membership?.validUntil ? (
                    <> (بەرواری کۆتایی: <span className="font-num text-[#F2F4F7]" dir="ltr">{user.membership.validUntil}</span>)</>
                  ) : null}
                  .
                </p>
                <p className="text-[#25B889]">
                  تکایە پەیوەندی بە سەرپەرشتیاری پلاتفۆرمەوە بکە بۆ درێژکردنەوەی ماوەی ئەندامێتییەکەت.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <p>
                  هەژمارەکەت دروستکرا و وەڵامی هەموو پرسیارەکانت بە سەرکەوتوویی نێردران بۆ ئەدمین.
                </p>
                <p className="text-[#25B889] font-medium">
                  چاوەڕێبکە تا ئەدمین داواکارییەکەت پەسەند دەکات؛ هەر کە پەسەند کرا ڕاستەوخۆ دەتوانیت بچیتە ناو بەرنامەکەوە.
                </p>
              </div>
            )}
          </div>

          {/* User Details Summary */}
          <div className="bg-[#151921] border border-white/[0.07] rounded-xl divide-y divide-white/[0.06] text-xs">
            <div className="px-3.5 py-2.5 flex justify-between items-center">
              <span className="text-[#6B7280]">ناوی بەشداربوو</span>
              <span className="font-semibold text-[#F2F4F7]">{user?.firstName} {user?.lastName || ''}</span>
            </div>
            {user?.phoneNumber && (
              <div className="px-3.5 py-2.5 flex justify-between items-center">
                <span className="text-[#6B7280]">ژمارەی مۆبایل</span>
                <span className="font-num text-[#E5E7EB]" dir="ltr">{user.phoneNumber}</span>
              </div>
            )}
            <div className="px-3.5 py-2.5 flex justify-between items-center">
              <span className="text-[#6B7280]">ئیمەیڵ</span>
              <span className="font-mono text-[#E5E7EB] text-[11px]" dir="ltr">{user?.email || user?.username}</span>
            </div>
            {paymentStatus !== 'unpaid' && (
              <div className="px-3.5 py-2.5 flex justify-between items-center">
                <span className="text-[#6B7280]">ڕسووماتی دەستپێک</span>
                <span className={`text-[11px] font-semibold ${
                  paymentStatus === 'paid'
                    ? 'text-[#25B889]'
                    : paymentStatus === 'refunded'
                    ? 'text-sky-300'
                    : 'text-amber-300'
                }`}>
                  {paymentStatus === 'paid' ? 'دراوە و پشتڕاستکراوە' : paymentStatus === 'refunded' ? 'گەڕێندراوەتەوە' : paymentStatus}
                </span>
              </div>
            )}
            <div className="px-3.5 py-2.5 flex justify-between items-center">
              <span className="text-[#6B7280]">دۆخی داواکاری</span>
              <span className={`text-[11px] font-semibold ${
                isRejected || isSuspended || isExpired
                  ? 'text-rose-300'
                  : 'text-amber-300'
              }`}>
                {isRejected ? 'ڕەتکراوەتەوە' : isSuspended ? 'ڕاگیراوە' : isExpired ? 'بەسەرچووە' : 'لەژێر پێداچوونەوەدایە'}
              </span>
            </div>
            {user?.membership?.validUntil && (
              <div className="px-3.5 py-2.5 flex justify-between items-center">
                <span className="text-[#6B7280]">ماوەی کۆتایی ئەندامێتی</span>
                <span className="font-num text-[#E5E7EB]" dir="ltr">{user.membership.validUntil}</span>
              </div>
            )}
          </div>

          {feedback && (
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Action buttons */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="w-full bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold py-3 rounded-xl text-[13px] transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>پشکنینی دۆخی داواکاری</span>
            </button>

            <button
              type="button"
              onClick={signOut}
              className="w-full bg-[#151921] hover:bg-[#1C212C] text-[#9CA3AF] hover:text-[#F2F4F7] font-semibold py-2.5 rounded-xl text-xs transition-colors flex items-center justify-center gap-2 border border-white/[0.08] cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-[#6B7280]" />
              <span>چوونەدەرەوە لەم هەژمارە</span>
            </button>
          </div>

        </div>

      </div>
    </div>
  );
};
