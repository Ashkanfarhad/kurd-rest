import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Building2, 
  Smartphone, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  Lock, 
  ExternalLink,
  LogOut,
  CreditCard
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { api } from '../../services/api.ts';
import { dbService } from '../../services/supabaseService.ts';
import { isSupabaseConfigured } from '../../lib/supabase.ts';
import { triggerHaptic } from '../../utils/telegram.ts';
import { PaymentProvider, PaymentRecord } from '../../types/index.ts';

interface InitialAccessCheckoutProps {
  onPaymentSuccess?: () => void;
}

export const InitialAccessCheckout: React.FC<InitialAccessCheckoutProps> = ({ onPaymentSuccess }) => {
  const { user, refreshUser, signOut } = useAuth();
  const [selectedProvider, setSelectedProvider] = useState<PaymentProvider>('fib');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [activePaymentRecord, setActivePaymentRecord] = useState<PaymentRecord | null>(null);
  const [awaitingCredentialsNotice, setAwaitingCredentialsNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isCheckingAccess, setIsCheckingAccess] = useState(false);
  const [initialAccessFeeIqd, setInitialAccessFeeIqd] = useState<number>(10000);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    dbService.fetchMembershipPlans()
      .then((plans) => {
        if (!active) return;
        const onboardingPlan = plans.find((p) => p.id === 'plan_onboarding_access');
        if (onboardingPlan && onboardingPlan.priceIqd > 0) {
          setInitialAccessFeeIqd(onboardingPlan.priceIqd);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleCheckApprovalStatus = async () => {
    setIsCheckingAccess(true);
    setErrorMessage(null);
    triggerHaptic('medium');
    try {
      await refreshUser();
      triggerHaptic('success');
      setSuccessMessage('دۆخی داواکارییەکەت پشکێنرا.');
      setTimeout(() => setSuccessMessage(null), 2500);
    } catch (err: any) {
      triggerHaptic('error');
      setErrorMessage(err.message || 'هەڵە لە پشکنینی دۆخی داواکاری.');
    } finally {
      setIsCheckingAccess(false);
    }
  };

  const handleInitiatePayment = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);
    setAwaitingCredentialsNotice(null);
    triggerHaptic('medium');

    try {
      const res = await api.initiatePayment('plan_onboarding_access', selectedProvider);

      if (res.isAwaitingMerchantCredentials) {
        setAwaitingCredentialsNotice(
          res.messageKu || 'پارەدانی ئۆنلاین ئێستا لە قۆناغی ئامادەکردندایە. تکایە چاوەڕێی پەسەندکردنی بەڕێوەبەر بە یان پەیوەندیمان پێوە بکە.'
        );
        triggerHaptic('warning');
        return;
      }

      if (res.record) {
        setActivePaymentRecord(res.record);
        triggerHaptic('success');
      } else {
        setErrorMessage(res.messageKu || 'هەڵەیەک ڕوویدا لە دروستکردنی داواکاری پارەدان.');
      }
    } catch (err: any) {
      if (String(err?.message || '').includes('API_UNAVAILABLE')) {
        setAwaitingCredentialsNotice('پارەدانی ئۆنلاین ئێستا بەردەست نییە. تکایە چاوەڕێی پەسەندکردنی بەڕێوەبەر بە یان بە شێوازێکی تر پەیوەندیمان پێوە بکە.');
        triggerHaptic('warning');
      } else {
        console.error('Error initiating onboarding payment:', err);
        triggerHaptic('error');
        setErrorMessage(err.message || 'نەتوانرا پەیوەندی بە دەروازەی پارەدان ببەسترێت.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyStatus = async () => {
    if (!activePaymentRecord) return;
    setIsVerifying(true);
    setErrorMessage(null);
    triggerHaptic('medium');

    try {
      const res = await api.verifyPayment(activePaymentRecord.id);
      if (res.success && res.record.status === 'paid') {
        triggerHaptic('success');
        setSuccessMessage('بڕی دەستپێک بە سەرکەوتوویی وەرگیرا! داواکارییەکەت چووە قۆناغی پێداچوونەوە.');
        await refreshUser();
        if (onPaymentSuccess) {
          setTimeout(() => onPaymentSuccess(), 1200);
        }
      } else {
        triggerHaptic('warning');
        setErrorMessage(res.messageKu || 'پارەدانەکە هێشتا تەواو نەکراوە یان پشتڕاست نەکراوەتەوە لەلایەن بانکەوە.');
      }
    } catch (err: any) {
      triggerHaptic('error');
      setErrorMessage(err.message || 'هەڵە لە پشکنینی دۆخی پارەدان.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080A0D] text-[#F2F4F7] flex justify-center items-center p-4 selection:bg-[#25B889] selection:text-[#06130E] font-sans" dir="rtl">
      <div className="w-full max-w-[420px] bg-[#0E1115] border border-white/[0.08] rounded-2xl p-5 space-y-4">
        
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="w-11 h-11 rounded-xl bg-[#151921] border border-white/[0.08] mx-auto flex items-center justify-center text-[#25B889]">
            <CreditCard className="w-5 h-5" />
          </div>
          <h1 className="font-display text-lg font-semibold text-[#F2F4F7] tracking-tight">
            تەواوکردنی ڕسووماتی داواکاری ئەندامبوون
          </h1>
          <p className="text-xs text-[#8B93A1] leading-relaxed">
            وەڵامەکانت بە سەرکەوتوویی تۆمارکران و داواکارییەکەت گەیشتە ئەدمین. بۆ تەواوکردنی خۆتۆمارکردن ڕسووماتی دەستپێک بدە یان چاوەڕوانی بانگێشتی خۆڕایی ئەدمین بکە:
          </p>
        </div>

        {/* Pricing Summary Card */}
        <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-4 text-center space-y-1">
          <span className="text-[11px] font-medium text-[#8B93A1] block">بڕی ڕسووماتی داواکاری (یەکجارە)</span>
          <div className="flex items-baseline justify-center gap-1.5">
            <span className="font-num text-3xl font-bold text-[#25B889]">
              {initialAccessFeeIqd.toLocaleString()}
            </span>
            <span className="text-xs font-semibold text-[#F2F4F7]">دیناری عێراقی (IQD)</span>
          </div>
          <p className="text-[11px] text-[#6B7280] pt-1">
            لە حاڵەتی پەسەند نەکردنی داواکاری لە لایەن سەرپەرشتیارەوە، بڕەکە بە تەواوی دەگەڕێندرێتەوە.
          </p>
        </div>

        {/* Active Payment or Gateway Selection */}
        {activePaymentRecord ? (
          <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-4 space-y-3">
            <div className="text-center space-y-1">
              <span className="text-[11px] font-semibold text-amber-300 block">
                داواکاری پارەدان چالاککراوە
              </span>
              <h3 className="font-display text-xs font-semibold text-[#F2F4F7]">
                {activePaymentRecord.provider === 'fib' ? 'بانکی یەکەمی عێراقی (FIB)' : 'فاستپەی (FastPay)'}
              </h3>
            </div>

            {activePaymentRecord.qrCodeData && (
              <div className="bg-white p-3 rounded-xl max-w-[180px] mx-auto text-center">
                <img 
                  src={activePaymentRecord.qrCodeData.startsWith('data:') ? activePaymentRecord.qrCodeData : `data:image/png;base64,${activePaymentRecord.qrCodeData}`} 
                  alt="FIB Payment QR Code" 
                  className="w-full h-auto rounded"
                />
                <span className="text-[10px] text-slate-800 font-medium mt-1 block">لە ئەپەکەت سکانی بکە</span>
              </div>
            )}

            {activePaymentRecord.readableCode && (
              <div className="bg-[#0E1115] border border-white/[0.08] rounded-xl p-2.5 text-center">
                <span className="text-[10.5px] text-[#6B7280] block">کۆدی داواکاری</span>
                <span className="font-mono text-xs font-semibold text-[#F2F4F7] tracking-wider">
                  {activePaymentRecord.readableCode}
                </span>
              </div>
            )}

            <div className="space-y-2 pt-1">
              {activePaymentRecord.paymentUrl && (
                <a
                  href={activePaymentRecord.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs rounded-xl flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>کردنەوەی ئەپی پارەدان</span>
                </a>
              )}

              <button
                type="button"
                disabled={isVerifying}
                onClick={handleVerifyStatus}
                className="w-full py-2.5 px-4 bg-[#1C212C] hover:bg-[#232936] text-[#F2F4F7] font-semibold text-xs rounded-xl flex items-center justify-center gap-2 border border-white/[0.08] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin text-[#25B889]' : ''}`} />
                <span>{isVerifying ? 'پشکنین لە بانک...' : 'پشکنینی دۆخی پارەدان'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActivePaymentRecord(null)}
                className="w-full py-1 text-center text-[11px] text-[#6B7280] hover:text-[#F2F4F7] cursor-pointer"
              >
                گۆڕینی شێوازی پارەدان
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <span className="text-xs font-semibold text-[#8B93A1] block">شێوازی پارەدان هەڵبژێرە:</span>
            
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedProvider('fib');
                  triggerHaptic('selection');
                }}
                className={`p-3 rounded-xl text-right transition-colors border cursor-pointer ${
                  selectedProvider === 'fib'
                    ? 'bg-[#151921] border-[#25B889]'
                    : 'bg-[#11141B] border-white/[0.07] hover:border-white/[0.15]'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-6 h-6 rounded-lg bg-[#25B889]/10 flex items-center justify-center text-[#25B889]">
                    <Building2 className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-display text-xs font-semibold text-[#F2F4F7]">FIB Bank</span>
                </div>
                <span className="text-[11px] text-[#8B93A1] block">بانکی یەکەمی عێراقی</span>
                <span className="text-[10px] text-[#25B889] mt-0.5 block">QR یان ڕاستەوخۆ</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedProvider('fastpay');
                  triggerHaptic('selection');
                }}
                className={`p-3 rounded-xl text-right transition-colors border cursor-pointer ${
                  selectedProvider === 'fastpay'
                    ? 'bg-[#151921] border-[#25B889]'
                    : 'bg-[#11141B] border-white/[0.07] hover:border-white/[0.15]'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-6 h-6 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-400">
                    <Smartphone className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-display text-xs font-semibold text-[#F2F4F7]">FastPay</span>
                </div>
                <span className="text-[11px] text-[#8B93A1] block">فاستپەی عێراق</span>
                <span className="text-[10px] text-amber-400 mt-0.5 block">جزدانی ئەلیکترۆنی</span>
              </button>
            </div>

            {awaitingCredentialsNotice && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-xl space-y-1 text-right">
                <div className="flex items-center gap-1.5 text-amber-300 font-semibold text-xs">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>پارەدانی ئۆنلاین ئامادە دەکرێت</span>
                </div>
                <p className="text-[11px] text-[#D1D5DB] leading-relaxed">
                  {awaitingCredentialsNotice}
                </p>
              </div>
            )}

            {errorMessage && (
              <div className="p-2.5 bg-rose-500/10 border border-rose-500/25 text-rose-300 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 rounded-xl text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleInitiatePayment}
              className="w-full py-3 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold rounded-xl text-[13px] transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-50"
            >
              {isSubmitting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span className="font-num">پارەدان بە {selectedProvider === 'fib' ? 'FIB' : 'FastPay'} ({initialAccessFeeIqd.toLocaleString()} IQD)</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Footer check & logout */}
        <div className="pt-3 border-t border-white/[0.07] space-y-2 text-center">
          <button
            type="button"
            disabled={isCheckingAccess}
            onClick={handleCheckApprovalStatus}
            className="w-full py-2.5 px-3 bg-[#151921] hover:bg-[#1C212C] border border-white/[0.08] text-[#D1D5DB] hover:text-[#F2F4F7] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#25B889] ${isCheckingAccess ? 'animate-spin' : ''}`} />
            <span>پشکنینی دۆخی پەسەندکردن</span>
          </button>

          <button
            type="button"
            onClick={signOut}
            className="text-[11px] text-[#6B7280] hover:text-[#9CA3AF] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>چوونەدەرەوە و گەڕانەوە بۆ دواتر</span>
          </button>
        </div>

      </div>
    </div>
  );
};
