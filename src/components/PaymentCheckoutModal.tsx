import React, { useState, useEffect } from 'react';
import { 
  X, 
  Check, 
  ShieldCheck, 
  Building2, 
  Smartphone, 
  QrCode, 
  ExternalLink, 
  AlertCircle, 
  RefreshCw,
  CheckCircle2,
  Lock,
  ArrowRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import { dbService } from '../services/supabaseService.ts';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { triggerHaptic } from '../utils/telegram.ts';
import { MembershipPlan, PaymentProvider, PaymentRecord } from '../types/index.ts';

interface PaymentCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const PaymentCheckoutModal: React.FC<PaymentCheckoutModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { user, refreshUser } = useAuth();
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('plan_onboarding_access');
  const [selectedProvider, setSelectedProvider] = useState<PaymentProvider>('fib');
  const [providerStatuses, setProviderStatuses] = useState<{ fib?: any; fastpay?: any }>({});
  const [isLoadingPlans, setIsLoadingPlans] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [activePaymentRecord, setActivePaymentRecord] = useState<PaymentRecord | null>(null);
  const [awaitingCredentialsNotice, setAwaitingCredentialsNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadCheckoutData();
    } else {
      // Reset state on close
      setActivePaymentRecord(null);
      setAwaitingCredentialsNotice(null);
      setErrorMessage(null);
      setSuccessMessage(null);
    }
  }, [isOpen]);

  const loadCheckoutData = async () => {
    setIsLoadingPlans(true);
    setErrorMessage(null);
    try {
      let fetchedPlans: MembershipPlan[] = [];
      if (isSupabaseConfigured()) {
        fetchedPlans = await dbService.fetchMembershipPlans();
        setProviderStatuses({
          fib: { configured: false, mode: 'unconfigured' },
          fastpay: { configured: false, mode: 'unconfigured' }
        });
      } else {
        const [plansRes, statusRes] = await Promise.all([
          api.getPaymentPlans(),
          api.getPaymentProviderStatus().catch(() => ({ fib: { configured: false, mode: 'unconfigured' }, fastpay: { configured: false, mode: 'unconfigured' } }))
        ]);
        fetchedPlans = plansRes.plans || [];
        setProviderStatuses(statusRes);
      }

      setPlans(fetchedPlans);
      if (fetchedPlans.length > 0 && !fetchedPlans.some(p => p.id === selectedPlanId)) {
        setSelectedPlanId(fetchedPlans[0].id);
      }
    } catch (err: any) {
      console.error('Failed to load plans:', err);
      setErrorMessage('نەتوانرا پلانەکانی ئەندامێتی باربکرێن. تکایە دووبارە هەوڵبدەرەوە.');
    } finally {
      setIsLoadingPlans(false);
    }
  };

  if (!isOpen) return null;

  const selectedPlan = plans.find(p => p.id === selectedPlanId) || plans[0];

  const handleInitiatePayment = async () => {
    if (!selectedPlan) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    setAwaitingCredentialsNotice(null);
    triggerHaptic('medium');

    try {
      const res = await api.initiatePayment(selectedPlan.id, selectedProvider);

      if (res.isAwaitingMerchantCredentials) {
        setAwaitingCredentialsNotice(res.messageKu || 'دەروازەی پارەدان ئێستا لە قۆناغی ئامادەکردندایە. تکایە بۆ چالاککردن پەیوەندی بە بەڕێوەبەرەوە بکە.');
        triggerHaptic('warning');
        return;
      }

      if (res.record) {
        setActivePaymentRecord(res.record);
        triggerHaptic('success');
      } else {
        setErrorMessage(res.messageKu || 'هەڵەیەک ڕوویدا لە دروستکردنی پارەدان.');
      }
    } catch (err: any) {
      if (String(err?.message || '').includes('API_UNAVAILABLE')) {
        setAwaitingCredentialsNotice('پارەدانی ئۆنلاین ئێستا بەردەست نییە. تکایە بۆ چالاککردن بە شێوازێکی تر پەیوەندی بە بەڕێوەبەرەوە بکە.');
        triggerHaptic('warning');
      } else {
        console.error('Error initiating payment:', err);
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
        setSuccessMessage(res.messageKu || 'پارەدانەکەت پشتڕاستکرایەوە! داواکارییەکەت ڕەوانەی سەرپەرشتیار کرا بۆ پەسەندکردن.');
        await refreshUser();
        setTimeout(() => {
          if (onSuccess) onSuccess();
          onClose();
        }, 2000);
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

  const featuresList = selectedPlan?.featuresKu || [
    'دەستگەیشتن بە تەواوی خولی ٣٠ ڕۆژە و ئەکادیمیای ڕیسێت',
    'بەدواداچوونی پێشکەوتووی تەندروستی جەستە و دەروون',
    'بەشداری بێسنوور لە گرووپە ڕێنماییکراوەکان',
    'پشتیوانی و ڕێنمایی تایبەت'
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        role="presentation"
        aria-hidden="true"
        className="fixed inset-0" 
        onClick={onClose} 
      />

      <div className="relative z-10 bg-[#151921] border-t sm:border border-white/[0.08] rounded-t-3xl sm:rounded-3xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col max-h-[92vh] pb-safe text-right" dir="rtl">
        {/* Mobile drag handle */}
        <div className="sm:hidden w-10 h-1 bg-white/15 rounded-full mx-auto my-2.5" />

        {/* Modal Header */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-white/[0.07] bg-[#0E1115]/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#25B889]/10 border border-[#25B889]/25 flex items-center justify-center text-[#25B889]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#F2F4F7] tracking-tight">ئەندامێتی پریمیۆم (IQD)</h2>
              <p className="text-[11px] text-[#8B93A1]">دەروازەی پارەدانی ناوخۆیی عێراق</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="داخستن"
            className="w-8 h-8 rounded-full bg-[#1C212C] hover:bg-[#242B38] flex items-center justify-center text-[#8B93A1] hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body content */}
        <div className="p-5 space-y-4 overflow-y-auto max-h-[75vh]">
          {isLoadingPlans ? (
            <div className="py-12 flex flex-col items-center justify-center text-[#8B93A1] gap-3">
              <RefreshCw className="w-6 h-6 animate-spin text-[#25B889]" />
              <span className="text-xs">بارکردنی پلانەکان لە داتابەیس...</span>
            </div>
          ) : (
            <>
              {/* Active Payment Pending Screen */}
              {activePaymentRecord ? (
                <div className="space-y-4 bg-[#0E1115] border border-white/[0.07] rounded-2xl p-4">
                  <div className="text-center space-y-1">
                    <span className="text-[11px] font-semibold text-amber-300 block">
                      داواکاری پارەدان لە چاوەڕوانیدایە
                    </span>
                    <h3 className="font-display text-sm font-bold text-white">
                      {activePaymentRecord.provider === 'fib' ? 'بانکی یەکەمی عێراقی (FIB)' : 'فاستپەی (FastPay)'}
                    </h3>
                    <p className="text-sm text-[#25B889] font-num font-bold">
                      {activePaymentRecord.amountIqd.toLocaleString()} دیناری عێراقی
                    </p>
                  </div>

                  {/* QR Code / Readable Code if available */}
                  {activePaymentRecord.qrCodeData ? (
                    <div className="bg-white p-3 rounded-xl max-w-[200px] mx-auto text-center">
                      <img 
                        src={activePaymentRecord.qrCodeData.startsWith('data:') ? activePaymentRecord.qrCodeData : `data:image/png;base64,${activePaymentRecord.qrCodeData}`} 
                        alt="FIB Payment QR Code" 
                        className="w-full h-auto rounded"
                      />
                      <span className="text-[10px] text-slate-800 mt-1 block">لە ئەپی بانک سکانی بکە</span>
                    </div>
                  ) : null}

                  {activePaymentRecord.readableCode && (
                    <div className="bg-[#151921] border border-white/[0.07] rounded-xl p-2.5 text-center">
                      <span className="text-[10px] text-[#6B7280] block">کۆدی ناسنامەی داواکاری</span>
                      <span className="font-mono text-xs font-bold text-white tracking-widest">
                        {activePaymentRecord.readableCode}
                      </span>
                    </div>
                  )}

                  {/* Action buttons */}
                  <div className="space-y-2 pt-2">
                    {activePaymentRecord.paymentUrl && (
                      <a
                        href={activePaymentRecord.paymentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 px-4 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>کردنەوەی ئەپی پارەدان</span>
                      </a>
                    )}

                    <button
                      type="button"
                      disabled={isVerifying}
                      onClick={handleVerifyStatus}
                      className="w-full py-2.5 px-4 bg-[#151921] hover:bg-[#1C212C] text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-2 border border-white/[0.08] transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin text-[#25B889]' : ''}`} />
                      <span>{isVerifying ? 'پشکنین لە بانک...' : 'پشکنینی دۆخی پارەدان'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActivePaymentRecord(null)}
                      className="w-full py-1 text-center text-[11px] text-[#6B7280] hover:text-white cursor-pointer"
                    >
                      گەڕانەوە بۆ هەڵبژاردنی پلان یان دەروازە
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Step 1: Select Membership Fee Plan (IQD, One-Time) */}
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-[#8B93A1] block font-num">١. ڕسووماتی ئەندامێتی (IQD)</span>
                    <div className={`grid gap-2 ${plans.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      {plans.map((p) => {
                        const isSelected = p.id === selectedPlanId;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSelectedPlanId(p.id);
                              triggerHaptic('selection');
                            }}
                            className={`p-3 rounded-2xl text-right transition-all border relative cursor-pointer ${
                              isSelected
                                ? 'bg-[#11191D] border-[#25B889] ring-1 ring-[#25B889]/40'
                                : 'bg-[#0E1115] border-white/[0.07] hover:border-white/[0.14] text-[#8B93A1]'
                            }`}
                          >
                            <span className={`text-xs font-bold block ${isSelected ? 'text-white' : 'text-[#D1D5DB]'}`}>
                              {p.nameKu}
                            </span>
                            <div className="mt-1 flex items-baseline gap-1">
                              <span className="font-num text-base font-bold text-[#25B889]">
                                {p.priceIqd.toLocaleString()}
                              </span>
                              <span className="text-[10px] text-[#6B7280] font-num">IQD</span>
                            </div>
                            <span className="text-[10px] text-[#8B93A1] block mt-0.5">
                              پارەدانی یەکجارە · بێ نوێبوونەوەی خۆکار
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2: Select Provider (FIB vs FastPay) */}
                  <div className="space-y-2 pt-1">
                    <span className="text-xs font-bold text-[#8B93A1] block font-num">٢. هەڵبژاردنی شێوازی پارەدان</span>
                    <div className="grid grid-cols-2 gap-2">
                      {/* FIB Option */}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProvider('fib');
                          triggerHaptic('selection');
                        }}
                        className={`p-3 rounded-2xl text-right transition-all border cursor-pointer ${
                          selectedProvider === 'fib'
                            ? 'bg-[#11191D] border-[#25B889] ring-1 ring-[#25B889]/40'
                            : 'bg-[#0E1115] border-white/[0.07] hover:border-white/[0.14]'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1.5">
                          <div className="w-6 h-6 rounded-lg bg-[#25B889]/10 border border-[#25B889]/25 flex items-center justify-center text-[#25B889]">
                            <Building2 className="w-3.5 h-3.5" />
                          </div>
                          <span className="text-xs font-bold text-white font-display">FIB Bank</span>
                        </div>
                        <span className="text-[10.5px] text-[#8B93A1] block leading-snug">
                          بانکی یەکەمی عێراقی
                        </span>
                        <span className="text-[9.5px] text-[#25B889] mt-0.5 block">
                          QR Code یان ئەپی فەرمی
                        </span>
                      </button>

                      {/* FastPay Option */}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProvider('fastpay');
                          triggerHaptic('selection');
                        }}
                        className={`p-3 rounded-2xl text-right transition-all border cursor-pointer ${
                          selectedProvider === 'fastpay'
                            ? 'bg-[#11191D] border-[#25B889] ring-1 ring-[#25B889]/40'
                            : 'bg-[#0E1115] border-white/[0.07] hover:border-white/[0.14]'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1.5">
                          <div className="w-6 h-6 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400">
                            <Smartphone className="w-3.5 h-3.5" />
                          </div>
                          <span className="text-xs font-bold text-white font-display">FastPay</span>
                        </div>
                        <span className="text-[10.5px] text-[#8B93A1] block leading-snug">
                          فاستپەی عێراق
                        </span>
                        <span className="text-[9.5px] text-amber-400 mt-0.5 block">
                          جزدانی ئەلیکترۆنی
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Feature bullets */}
                  <div className="bg-[#0E1115] border border-white/[0.07] rounded-2xl p-3.5 space-y-2">
                    <span className="text-[11px] font-bold text-[#E5E7EB] block">تایبەتمەندییەکانی ئەم پلانە:</span>
                    <ul className="space-y-1.5 text-xs text-[#8B93A1]">
                      {featuresList.map((f, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#25B889] shrink-0 mt-0.5" />
                          <span className="font-num">{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Awaiting Merchant Credentials Notice */}
                  {awaitingCredentialsNotice && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-2xl space-y-1.5 animate-in fade-in">
                      <div className="flex items-center gap-2 text-amber-300 font-bold text-xs">
                        <Lock className="w-4 h-4 shrink-0" />
                        <span>پارەدانی ئۆنلاین ئامادە دەکرێت</span>
                      </div>
                      <p className="text-[11px] text-[#D1D5DB] leading-relaxed">
                        {awaitingCredentialsNotice}
                      </p>
                    </div>
                  )}

                  {/* Status / Error / Success Messages */}
                  {errorMessage && (
                    <div className="p-3 bg-rose-500/10 border border-rose-500/25 text-rose-300 rounded-2xl text-xs flex items-center gap-2 animate-in fade-in">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  {successMessage && (
                    <div className="p-3 bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 rounded-2xl text-xs flex items-center gap-2 animate-in fade-in">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{successMessage}</span>
                    </div>
                  )}

                  {/* Main Action Button */}
                  <div className="pt-2">
                    <button
                      type="button"
                      disabled={isSubmitting || !selectedPlan}
                      onClick={handleInitiatePayment}
                      className="w-full py-3 px-4 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                    >
                      {isSubmitting ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          <span>پارەدان لە ڕێگەی {selectedProvider === 'fib' ? 'FIB' : 'FastPay'}</span>
                          <span className="font-num">({selectedPlan?.priceIqd.toLocaleString()} IQD)</span>
                        </>
                      )}
                    </button>
                    <p className="text-[10.5px] text-center text-[#6B7280] mt-2">
                      پارەدان بە دراوی فەرمی دیناری عێراقی (IQD) بە شێوەیەکی پارێزراو
                    </p>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
