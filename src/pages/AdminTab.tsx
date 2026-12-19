import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { 
  ShieldCheck, 
  Activity, 
  Flag, 
  ArrowRight, 
  Trash2, 
  EyeOff, 
  AlertTriangle,
  UserCheck,
  UserX,
  Send,
  Inbox,
  RefreshCw,
  Users,
  Search,
  Building2,
  Smartphone,
  CreditCard,
  Edit3,
  Check,
  X,
  KeyRound,
  Copy,
  CheckCircle2,
  ShieldAlert,
  ClipboardList,
  RotateCcw,
  BadgeCheck,
  Calendar,
  LogOut
} from 'lucide-react';
import { AuditLogEntry, CommunityPost, MembershipPlan, PaymentRecord, Subscription, PaymentProvider, MembershipApplicant } from '../types/index.ts';
import { api } from '../services/api.ts';
import { authService, betaAccessService, dbService } from '../services/supabaseService.ts';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { triggerHaptic } from '../utils/telegram.ts';
import { BetaAccessStatus } from '../types/database.ts';
import { getBaghdadDateStr } from '../utils/date.ts';

interface DurationDraft {
  mode: 'days' | 'date';
  startDate: string;
  durationDays: number;
  validUntil: string;
}

const MAX_DURATION_DAYS = 1825;

function addDaysUtcStr(dateStr: string, deltaDays: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(ms)) return getBaghdadDateStr();
  return new Date(ms + deltaDays * 86400000).toISOString().split('T')[0];
}

function getDefaultExtendStartDate(existingEnd?: string): string {
  const today = getBaghdadDateStr();
  if (existingEnd && /^\d{4}-\d{2}-\d{2}$/.test(existingEnd)) {
    const dayAfter = addDaysUtcStr(existingEnd, 1);
    return dayAfter > today ? dayAfter : today;
  }
  return today;
}

function previewDurationDates(draft: DurationDraft): {
  startDate: string;
  validUntil: string;
  durationDays: number;
  error?: string;
} {
  const today = getBaghdadDateStr();
  const start = draft.startDate && /^\d{4}-\d{2}-\d{2}$/.test(draft.startDate) ? draft.startDate : today;
  const startMs = Date.parse(`${start}T00:00:00Z`);
  if (Number.isNaN(startMs)) {
    return { startDate: start, validUntil: '', durationDays: 0, error: 'بەرواری دەستپێک نادروستە.' };
  }

  if (draft.mode === 'date') {
    if (!draft.validUntil || !/^\d{4}-\d{2}-\d{2}$/.test(draft.validUntil)) {
      return { startDate: start, validUntil: '', durationDays: 0, error: 'تکایە بەرواری کۆتایی هەڵبژێرە.' };
    }
    const endMs = Date.parse(`${draft.validUntil}T00:00:00Z`);
    if (Number.isNaN(endMs) || endMs < startMs) {
      return { startDate: start, validUntil: draft.validUntil, durationDays: 0, error: 'بەرواری کۆتایی دەبێت دوای بەرواری دەستپێک یان هەمان ڕۆژ بێت.' };
    }
    const days = Math.round((endMs - startMs) / 86400000) + 1;
    if (days > MAX_DURATION_DAYS) {
      return { startDate: start, validUntil: draft.validUntil, durationDays: days, error: `ماوەی ئەندامێتی ناتوانێت لە ${MAX_DURATION_DAYS} ڕۆژ زیاتر بێت.` };
    }
    return { startDate: start, validUntil: draft.validUntil, durationDays: days };
  }

  const daysInt = Math.floor(Number(draft.durationDays) || 0);
  if (daysInt <= 0) {
    return { startDate: start, validUntil: '', durationDays: 0, error: 'ژمارەی ڕۆژەکان دەبێت لە سفر گەورەتر بێت.' };
  }
  if (daysInt > MAX_DURATION_DAYS) {
    return { startDate: start, validUntil: '', durationDays: daysInt, error: `ژمارەی ڕۆژەکان ناتوانێت لە ${MAX_DURATION_DAYS} ڕۆژ زیاتر بێت.` };
  }
  const endStr = new Date(startMs + (daysInt - 1) * 86400000).toISOString().split('T')[0];
  return { startDate: start, validUntil: endStr, durationDays: daysInt };
}

interface AdminTabProps {
  onBack: () => void;
  onLogout?: () => Promise<void> | void;
}

interface AdminUserItem {
  id: string;
  telegramId?: string | number;
  email?: string;
  username?: string;
  firstName: string;
  lastName?: string;
  ageCategory: string;
  isAdultVerified: boolean;
  role: string;
  streakDays: number;
  totalCheckins: number;
  membershipTier: string;
  joinedDate: string;
  mustChangePassword?: boolean;
}

interface BetaTesterItem {
  userId: string;
  email: string;
  fullName: string;
  status: BetaAccessStatus;
  invitedBy?: string;
  approvedAt?: string;
  notes?: string;
}

interface AdminPasswordResetModalProps {
  targetUser: AdminUserItem;
  onClose: () => void;
  onSuccess: () => void;
}

const AdminPasswordResetModal: React.FC<AdminPasswordResetModalProps> = ({
  targetUser,
  onClose,
  onSuccess
}) => {
  const [stage, setStage] = useState<'confirm' | 'result'>('confirm');
  const [confirmedCheck, setConfirmedCheck] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleExecuteReset = async () => {
    if (!confirmedCheck) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      triggerHaptic('medium');
      const res = await api.adminResetUserPassword(targetUser.id, true);
      if (res.temporaryPassword) {
        setTemporaryPassword(res.temporaryPassword);
        setStage('result');
        triggerHaptic('success');
        onSuccess();
      } else {
        throw new Error('وشەی نهێنی کاتی وەرنەگیرا.');
      }
    } catch (err: any) {
      triggerHaptic('error');
      setErrorMsg(err.message || 'هەڵەیەک ڕوویدا لە ڕیسێتکردنی وشەی نهێنی');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = () => {
    if (!temporaryPassword) return;
    navigator.clipboard.writeText(temporaryPassword);
    triggerHaptic('selection');
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 selection:bg-[#25B889] selection:text-[#06130E] font-sans" dir="rtl">
      <div className="bg-[#151921] border border-white/[0.08] rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-2xl relative animate-in fade-in zoom-in-95">
        
        {stage === 'confirm' ? (
          <>
            {/* Header */}
            <div className="flex items-start justify-between">
              <div className="space-y-1 text-right">
                <div className="inline-flex items-center gap-1.5 text-amber-400 text-[11px] font-bold">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>ڕیسێتکردنی وشەی نهێنی ئەندام</span>
                </div>
                <h3 className="font-display text-sm font-bold text-[#F2F4F7] pt-0.5">
                  {targetUser.firstName} {targetUser.lastName || ''}
                </h3>
                <p className="text-[11px] text-[#8B93A1] font-mono">
                  {targetUser.email || (targetUser.username ? `@${targetUser.username}` : `ID: ${targetUser.id}`)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-[#6B7280] hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Strict Privacy Notice */}
            <div className="bg-[#0E1115] border border-amber-500/20 rounded-xl p-3 text-right space-y-1.5">
              <div className="flex items-center gap-1.5 text-amber-300 font-bold text-xs">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                <span>ئاگاداری گرنگی ئاسایش و پاراستن</span>
              </div>
              <p className="text-[11px] text-[#8B93A1] leading-relaxed">
                وەک سەرپەرشتیار هەرگیز ناتوانیت وشەی نهێنی پێشووی ئەم ئەندامە بخوێنیتەوە یان بیبینیت. بە پەسەندکردن، تەنها وشەیەکی نهێنی کاتی نوێ دروست دەبێت و ئەندام لە کاتی یەکەم چوونەژوورەوەدا ناچار دەکرێت وشەیەکی نوێ بۆ خۆی دابنێت.
              </p>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-xl text-xs flex items-center gap-2 border bg-rose-500/10 border-rose-500/25 text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Manual Identity Verification Confirmation Checkbox */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#0E1115] border border-white/[0.07] text-right cursor-pointer hover:border-[#25B889]/40 transition-colors">
              <input
                type="checkbox"
                checked={confirmedCheck}
                onChange={(e) => setConfirmedCheck(e.target.checked)}
                className="mt-1 rounded accent-[#25B889] w-4 h-4 cursor-pointer"
              />
              <span className="text-xs text-[#E5E7EB] leading-relaxed select-none">
                ناسنامەی خاوەنی هەژمارم بە پەیوەندی پارێزراو یان بە شێوازی دەستی و سەربەخۆ پشتڕاست کردووەتەوە.
              </span>
            </label>

            {/* Actions */}
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="flex-1 py-2.5 rounded-xl bg-[#0E1115] hover:bg-[#1C212C] border border-white/[0.07] text-xs font-semibold text-[#8B93A1] hover:text-white transition-colors cursor-pointer"
              >
                پاشگەزبوونەوە
              </button>
              <button
                type="button"
                onClick={handleExecuteReset}
                disabled={!confirmedCheck || isSubmitting}
                className="flex-1 py-2.5 rounded-xl bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] text-xs font-bold transition-all cursor-pointer active:scale-[0.99] disabled:opacity-40 flex items-center justify-center gap-1.5"
              >
                {isSubmitting ? (
                  <div className="w-4 h-4 border-2 border-[#06130E] border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>دروستکردنی وشەی کاتی</span>
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Result Stage: Single-View Display */}
            <div className="space-y-3 text-right">
              <div className="inline-flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>وشەی نهێنی کاتی بە سەرکەوتوویی دروستکرا</span>
              </div>

              <div className="space-y-1">
                <h3 className="font-display text-sm font-bold text-white">
                  وشەی نهێنی نوێ بۆ: {targetUser.firstName}
                </h3>
                <p className="text-[11px] text-[#8B93A1]">
                  تکایە ئەم وشە نهێنییە بە شێوازی پارێزراو بە ئەندام بگەیەنە.
                </p>
              </div>

              {/* Single-view warning */}
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>پیشاندان تەنها بۆ یەکجار:</span>
                </div>
                <p className="text-[11px] text-amber-200/80 leading-relaxed">
                  دوای داخستنی ئەم پەنجەرەیە، ئەم وشە نهێنییە کاتییە ناتوانرێت دووبارە ببینرێتەوە و لە هیچ لۆگێکدا نامێنێتەوە.
                </p>
              </div>

              {/* Temporary Password Field */}
              <div className="p-3 rounded-xl bg-[#0E1115] border border-[#25B889]/35 flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-sm text-[#25B889] tracking-wider select-all" dir="ltr">
                  {temporaryPassword}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-2.5 py-1.5 rounded-lg bg-[#151921] hover:bg-[#1C212C] border border-white/[0.08] text-[11px] font-bold text-white flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">کۆپیکرا</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#25B889]" />
                      <span>کۆپیکردن</span>
                    </>
                  )}
                </button>
              </div>

              <p className="text-[10.5px] text-[#6B7280] leading-relaxed">
                • ئەندامەکە لە یەکەم چوونەژوورەوەیدا، ناچار دەکرێت وشەیەکی نوێ بۆ خۆی دابنێت.
              </p>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs transition-all cursor-pointer active:scale-[0.99]"
              >
                تەواو · داخستنی پەنجەرە
              </button>
            </div>
          </>
        )}

      </div>
    </div>
  );
};

export const AdminTab: React.FC<AdminTabProps> = ({ onBack, onLogout }) => {
  const { user, logout } = useAuth();
  const isSupabaseLive = isSupabaseConfigured();
  const [activeSection, setActiveSection] = useState<'overview' | 'applicants' | 'beta' | 'users' | 'reports' | 'logs' | 'payments'>('applicants');
  const [applicantsList, setApplicantsList] = useState<MembershipApplicant[]>([]);
  const [usersList, setUsersList] = useState<AdminUserItem[]>([]);
  const [resettingUser, setResettingUser] = useState<AdminUserItem | null>(null);
  const [betaTesters, setBetaTesters] = useState<BetaTesterItem[]>([]);
  const [reportsList, setReportsList] = useState<any[]>([]);
  const [postsList, setPostsList] = useState<CommunityPost[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // New Beta Invite State
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [isInviting, setIsInviting] = useState(false);

  // Iraqi Payments & Subscriptions State
  const [paymentRecords, setPaymentRecords] = useState<PaymentRecord[]>([]);
  const [subscriptionsList, setSubscriptionsList] = useState<Subscription[]>([]);
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlan[]>([]);
  const [totalRevenueIqd, setTotalRevenueIqd] = useState(0);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editingPriceIqd, setEditingPriceIqd] = useState<number>(0);
  const [isUpdatingPlan, setIsUpdatingPlan] = useState(false);

  // Admin Manual Duration Control State
  const [durationDrafts, setDurationDrafts] = useState<Record<string, DurationDraft>>({});
  const [editingDurationUserId, setEditingDurationUserId] = useState<string | null>(null);
  const [isSavingDuration, setIsSavingDuration] = useState(false);

  // Admin Manual / Other Payment Method Approval State
  const [manualPaidApplicantId, setManualPaidApplicantId] = useState<string | null>(null);
  const [manualPaidNote, setManualPaidNote] = useState('');

  const getDraft = (
    userId: string,
    existingStart?: string,
    existingDays?: number | null,
    existingEnd?: string
  ): DurationDraft => {
    if (durationDrafts[userId]) return durationDrafts[userId];
    return {
      mode: 'days',
      startDate: existingStart || getBaghdadDateStr(),
      durationDays: existingDays && existingDays > 0 ? existingDays : 30,
      validUntil: existingEnd || ''
    };
  };

  const updateDraft = (
    userId: string,
    patch: Partial<DurationDraft>,
    existingStart?: string,
    existingDays?: number | null,
    existingEnd?: string
  ) => {
    setDurationDrafts(prev => ({
      ...prev,
      [userId]: {
        ...(prev[userId] || getDraft(userId, existingStart, existingDays, existingEnd)),
        ...patch
      }
    }));
  };

  const loadAdminData = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      if (isSupabaseLive) {
        const data = await dbService.fetchAdminDashboardData();
        setUsersList(data.users || []);
        setApplicantsList(data.applicants || []);
        setReportsList(data.reports || []);
        setPostsList(data.posts || []);
        setAuditLogs(data.logs || []);
        setBetaTesters(data.betaTesters || []);
        setPaymentRecords(data.records || []);
        setSubscriptionsList(data.subscriptions || []);
        setMembershipPlans(data.plans || []);
        setTotalRevenueIqd(data.totalRevenueIqd || 0);
        return;
      }

      const [usersRes, applicantsRes, reportsRes, logsRes, betaRes, paymentsRes] = await Promise.all([
        api.getAdminUsers(),
        api.getAdminApplicants().catch(() => ({ applicants: [] })),
        api.getAdminReports(),
        api.getAdminAuditLogs(),
        betaAccessService.getBetaTesters(),
        api.getAdminPayments().catch(() => ({ records: [], subscriptions: [], plans: [], totalRevenueIqd: 0 }))
      ]);

      setUsersList(usersRes.users || []);
      setApplicantsList(applicantsRes.applicants || []);
      setReportsList(reportsRes.reports || []);
      setPostsList(reportsRes.posts || []);
      setAuditLogs(logsRes.logs || []);
      setBetaTesters(betaRes || []);
      setPaymentRecords(paymentsRes.records || []);
      setSubscriptionsList(paymentsRes.subscriptions || []);
      setMembershipPlans(paymentsRes.plans || []);
      setTotalRevenueIqd(paymentsRes.totalRevenueIqd || 0);
    } catch (err: any) {
      console.error('Failed to load admin data:', err);
      setErrorMessage(err.message || 'هەڵەیەک ڕوویدا لە بارکردنی زانیارییەکانی سەرپەرشتیار');
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdatePlanPrice = async (planId: string) => {
    if (editingPriceIqd <= 0) return;
    setIsUpdatingPlan(true);
    triggerHaptic('medium');
    try {
      if (isSupabaseLive) {
        const updatedPlan = await dbService.adminUpdatePlanPrice(planId, editingPriceIqd);
        setMembershipPlans(prev => prev.map(p => p.id === planId ? updatedPlan : p));
        setEditingPlanId(null);
        setActionMessage({ type: 'success', text: `نرخی پلانەکە سەرکەوتووانە گۆڕدرا بۆ ${updatedPlan.priceIqd.toLocaleString()} IQD` });
        triggerHaptic('success');
        setTimeout(() => setActionMessage(null), 3000);
        return;
      }

      const res = await api.adminUpdatePlanPrice(planId, editingPriceIqd);
      if (res.success) {
        setMembershipPlans(prev => prev.map(p => p.id === planId ? res.plan : p));
        setEditingPlanId(null);
        setActionMessage({ type: 'success', text: `نرخی پلانەکە سەرکەوتووانە گۆڕدرا بۆ ${res.plan.priceIqd.toLocaleString()} IQD` });
        triggerHaptic('success');
        setTimeout(() => setActionMessage(null), 3000);
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'هەڵە لە نوێکردنەوەی نرخ' });
    } finally {
      setIsUpdatingPlan(false);
    }
  };

  const handleUpdateSubscription = async (
    targetUserId: string,
    action: 'active' | 'suspended' | 'cancelled',
    sub?: Subscription
  ) => {
    triggerHaptic('medium');
    try {
      let durationOpts: { startDate?: string; durationDays?: number; validUntil?: string } | undefined;
      if (action === 'active') {
        if (sub?.startDate && sub?.validUntil) {
          durationOpts = {
            startDate: sub.startDate,
            validUntil: sub.validUntil,
            durationDays: sub.durationDays ?? undefined
          };
        } else {
          const draft = getDraft(targetUserId, sub?.startDate, sub?.durationDays, sub?.validUntil);
          const preview = previewDurationDates(draft);
          if (preview.error) {
            setActionMessage({ type: 'error', text: preview.error });
            return;
          }
          durationOpts = {
            startDate: preview.startDate,
            ...(draft.mode === 'days' ? { durationDays: preview.durationDays } : { validUntil: preview.validUntil })
          };
        }
      }

      if (isSupabaseLive) {
        const rpcAction = action === 'active'
          ? (sub?.status === 'suspended' ? 'restore' : 'approve')
          : 'suspend';
        await dbService.adminManageMembership({
          targetUserId,
          action: rpcAction,
          startDate: durationOpts?.startDate,
          durationDays: durationOpts?.durationDays,
          validUntil: durationOpts?.validUntil
        });
        setActionMessage({ type: 'success', text: `دۆخی ئەندامێتی کاربەر گۆڕدرا بۆ: ${action}` });
        triggerHaptic('success');
        await loadAdminData();
        setTimeout(() => setActionMessage(null), 3000);
        return;
      }

      const res = await api.adminUpdateSubscription(targetUserId, action, durationOpts);
      if (res.success) {
        setSubscriptionsList(prev => prev.map(s => s.userId === targetUserId ? res.subscription : s));
        setActionMessage({ type: 'success', text: `دۆخی ئەندامێتی کاربەر گۆڕدرا بۆ: ${action}` });
        triggerHaptic('success');
        setTimeout(() => setActionMessage(null), 3000);
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'هەڵە لە گۆڕینی دۆخی ئەندامێتی' });
    }
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const handleUpdateBetaStatus = async (userId: string, newStatus: BetaAccessStatus) => {
    triggerHaptic('medium');
    try {
      await betaAccessService.updateBetaStatus(userId, newStatus, user?.id);
      setActionMessage({
        type: 'success',
        text: `دۆخی تاقیکار بە سەرکەوتوویی گۆڕدرا بۆ: ${newStatus === 'approved' ? 'پەسەندکراو' : 'ڕاگیراو'}`
      });
      setTimeout(() => setActionMessage(null), 3000);
      loadAdminData();
      triggerHaptic('success');
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'هەڵە لە گۆڕینی دۆخ' });
    }
  };

  const handleUpdateApplicantStatus = async (
    applicant: MembershipApplicant,
    status: 'approved' | 'restored' | 'rejected' | 'suspended',
    extra?: { markPaidManual?: boolean; paymentNote?: string }
  ) => {
    triggerHaptic('medium');
    try {
      let options: {
        startDate?: string;
        durationDays?: number;
        validUntil?: string;
        markPaidManual?: boolean;
        paymentNote?: string;
        reason?: string;
      } | undefined;
      if (status === 'approved' || status === 'restored') {
        const draft = getDraft(
          applicant.id,
          status === 'restored' ? getBaghdadDateStr() : applicant.membershipStartDate,
          applicant.membershipDurationDays,
          applicant.membershipValidUntil
        );
        const preview = previewDurationDates(draft);
        if (preview.error) {
          setActionMessage({ type: 'error', text: preview.error });
          return;
        }
        const trimmedNote = extra?.paymentNote?.trim();
        options = {
          startDate: preview.startDate,
          ...(draft.mode === 'days'
            ? { durationDays: preview.durationDays }
            : { validUntil: preview.validUntil }),
          ...(extra?.markPaidManual ? { markPaidManual: true } : {}),
          ...(trimmedNote ? { paymentNote: trimmedNote, reason: trimmedNote } : {})
        };
      }

      if (isSupabaseLive) {
        const rpcActionMap: Record<typeof status, 'approve' | 'restore' | 'reject' | 'suspend'> = {
          approved: 'approve',
          restored: 'restore',
          rejected: 'reject',
          suspended: 'suspend'
        };
        const rpcRes = await dbService.adminManageMembership({
          targetUserId: applicant.id,
          action: rpcActionMap[status],
          startDate: options?.startDate,
          durationDays: options?.durationDays,
          validUntil: options?.validUntil,
          reason: options?.reason,
          markPaidManual: options?.markPaidManual
        });
        setEditingDurationUserId(null);
        setManualPaidApplicantId(null);
        setManualPaidNote('');
        setActionMessage({
          type: 'success',
          text: status === 'approved' || status === 'restored'
            ? options?.markPaidManual
              ? `داواکارییەکە پەسەندکرا (پارەدان بە شێوازێکی تر تۆمارکرا) و ئەندامێتی تاکو ${(rpcRes as any)?.valid_until || options?.validUntil || ''} چالاککرا.`
              : `داواکارییەکە پەسەندکرا و ئەندامێتی تاکو ${(rpcRes as any)?.valid_until || options?.validUntil || ''} چالاککرا.`
            : status === 'rejected'
            ? 'داواکارییەکە ڕەتکرایەوە (ئەگەر پارەی دابێت ڕەوانەی گەڕاندنەوە کرا).'
            : 'دەستگەیشتنی ئەندامەکە ڕاگیرا.'
        });
        await loadAdminData();
        setTimeout(() => setActionMessage(null), 3500);
        triggerHaptic('success');
        return;
      }

      const res = await api.updateApplicantStatus(applicant.id, status, options);
      if (res.success) {
        const normalizedAppStatus: 'approved' | 'rejected' | 'suspended' =
          status === 'restored' ? 'approved' : status;
        setApplicantsList(prev => prev.map(a => a.id === applicant.id ? {
          ...a,
          applicationStatus: normalizedAppStatus,
          paymentStatus: res.user?.paymentStatus || a.paymentStatus,
          membershipStartDate: res.user?.membership?.startDate || res.subscription?.startDate || a.membershipStartDate,
          membershipValidUntil: res.user?.membership?.validUntil || res.subscription?.validUntil || a.membershipValidUntil,
          membershipDurationDays: res.user?.membership?.durationDays ?? res.subscription?.durationDays ?? a.membershipDurationDays,
          subscriptionStatus: res.user?.membership?.subscriptionStatus || res.subscription?.status || a.subscriptionStatus
        } : a));
        if (res.subscription) {
          setSubscriptionsList(prev => {
            const exists = prev.some(s => s.userId === res.subscription!.userId);
            return exists
              ? prev.map(s => s.userId === res.subscription!.userId ? res.subscription! : s)
              : [res.subscription!, ...prev];
          });
        }
        setEditingDurationUserId(null);
        setManualPaidApplicantId(null);
        setManualPaidNote('');
        setActionMessage({
          type: 'success',
          text: status === 'approved' || status === 'restored'
            ? options?.markPaidManual
              ? `داواکارییەکە پەسەندکرا (پارەدان بە شێوازێکی تر تۆمارکرا) و ئەندامێتی تاکو ${res.user?.membership?.validUntil || ''} چالاککرا.`
              : `داواکارییەکە پەسەندکرا و ئەندامێتی تاکو ${res.user?.membership?.validUntil || ''} چالاککرا.`
            : status === 'rejected'
            ? 'داواکارییەکە ڕەتکرایەوە (ئەگەر پارەی دابێت ڕەوانەی گەڕاندنەوە کرا).'
            : 'دەستگەیشتنی ئەندامەکە ڕاگیرا.'
        });
        setTimeout(() => setActionMessage(null), 3500);
        triggerHaptic('success');
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'هەڵە لە نوێکردنەوەی دۆخی داواکاری' });
    }
  };

  const handleSaveMemberDuration = async (
    userId: string,
    existingStart?: string,
    existingDays?: number | null,
    existingEnd?: string
  ) => {
    const draft = getDraft(userId, existingStart, existingDays, existingEnd);
    const preview = previewDurationDates(draft);
    if (preview.error) {
      setActionMessage({ type: 'error', text: preview.error });
      return;
    }

    setIsSavingDuration(true);
    triggerHaptic('medium');
    try {
      if (isSupabaseLive) {
        const rpcRes = await dbService.adminManageMembership({
          targetUserId: userId,
          action: 'extend',
          startDate: preview.startDate,
          ...(draft.mode === 'days'
            ? { durationDays: preview.durationDays }
            : { validUntil: preview.validUntil })
        });
        const savedStart = (rpcRes as any)?.start_date || preview.startDate;
        const savedEnd = (rpcRes as any)?.valid_until || preview.validUntil;
        const savedDays = (rpcRes as any)?.duration_days ?? preview.durationDays;
        setEditingDurationUserId(null);
        setActionMessage({
          type: 'success',
          text: `ماوەی ئەندامێتی نوێکرایەوە: ${savedStart} تا ${savedEnd} (${savedDays} ڕۆژ).`
        });
        await loadAdminData();
        setTimeout(() => setActionMessage(null), 3500);
        triggerHaptic('success');
        return;
      }

      const res = await api.adminUpdateMembershipDuration(userId, {
        startDate: preview.startDate,
        ...(draft.mode === 'days'
          ? { durationDays: preview.durationDays }
          : { validUntil: preview.validUntil })
      });
      if (res.success) {
        const savedStart = res.user?.membership?.startDate || res.subscription?.startDate || preview.startDate;
        const savedEnd = res.user?.membership?.validUntil || res.subscription?.validUntil || preview.validUntil;
        const savedDays = res.user?.membership?.durationDays ?? res.subscription?.durationDays ?? preview.durationDays;
        setApplicantsList(prev => prev.map(a => a.id === userId ? {
          ...a,
          applicationStatus: res.user?.applicationStatus || 'approved',
          membershipStartDate: savedStart,
          membershipValidUntil: savedEnd,
          membershipDurationDays: savedDays ?? undefined,
          subscriptionStatus: res.user?.membership?.subscriptionStatus || res.subscription?.status
        } : a));
        if (res.subscription) {
          setSubscriptionsList(prev => {
            const exists = prev.some(s => s.userId === res.subscription!.userId);
            return exists
              ? prev.map(s => s.userId === res.subscription!.userId ? res.subscription! : s)
              : [res.subscription!, ...prev];
          });
        }
        setEditingDurationUserId(null);
        setActionMessage({
          type: 'success',
          text: `ماوەی ئەندامێتی نوێکرایەوە: ${savedStart} تا ${savedEnd} (${savedDays} ڕۆژ).`
        });
        setTimeout(() => setActionMessage(null), 3500);
        triggerHaptic('success');
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'هەڵە لە نوێکردنەوەی ماوەی ئەندامێتی' });
    } finally {
      setIsSavingDuration(false);
    }
  };

  const handleRefundApplicant = async (applicantId: string) => {
    const ok = window.confirm('ئایا دڵنیایت لە جێبەجێکردنی گەڕاندنەوەی بڕی ١٠،٠٠٠ دینار بۆ ئەم بەشداربووە؟');
    if (!ok) return;
    triggerHaptic('warning');
    try {
      if (isSupabaseLive) {
        await dbService.adminManageRefund({
          targetUserId: applicantId,
          action: 'mark_refunded'
        });
        setActionMessage({
          type: 'success',
          text: 'گەڕاندنەوەی پارەکە بە سەرکەوتوویی تۆمارکرا.'
        });
        await loadAdminData();
        setTimeout(() => setActionMessage(null), 3500);
        triggerHaptic('success');
        return;
      }

      const res = await api.refundApplicant(applicantId);
      if (res.success) {
        setApplicantsList(prev => prev.map(a => a.id === applicantId ? {
          ...a,
          paymentStatus: 'refunded'
        } : a));
        setActionMessage({
          type: 'success',
          text: 'گەڕاندنەوەی پارەکە بە سەرکەوتوویی تۆمارکرا.'
        });
        setTimeout(() => setActionMessage(null), 3500);
        triggerHaptic('success');
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'هەڵە لە پرۆسەی گەڕاندنەوەی پارە' });
    }
  };

  const handleInviteBetaUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setIsInviting(true);
    try {
      triggerHaptic('medium');
      await betaAccessService.inviteBetaTester(inviteEmail.trim(), inviteName.trim(), user?.id || 'admin');
      setInviteEmail('');
      setInviteName('');
      setActionMessage({
        type: 'success',
        text: 'بانگهێشتنامەی وەشانی تاقیکاری بە سەرکەوتوویی تۆمارکرا.'
      });
      setTimeout(() => setActionMessage(null), 3500);
      loadAdminData();
      triggerHaptic('success');
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'هەڵە لە ناردنی بانگهێشتنامە' });
    } finally {
      setIsInviting(false);
    }
  };

  const handleModerateReport = async (reportId: string, action: 'dismiss' | 'hide_post' | 'delete_post') => {
    triggerHaptic('medium');
    try {
      if (isSupabaseLive) {
        const rep = reportsList.find(r => r.id === reportId);
        await dbService.adminModerateReport(reportId, rep?.postId, action);
      } else {
        await api.moderateReport(reportId, action);
      }
      setActionMessage({
        type: 'success',
        text: 'کردارەکە بە سەرکەوتوویی لە لایەن ستافەوە ئەنجامدرا.'
      });
      setTimeout(() => setActionMessage(null), 3000);
      loadAdminData();
      triggerHaptic('success');
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'هەڵە لە ئەنجامدانی کردار' });
    }
  };

  const handleToggleAdultVerified = async (targetUser: AdminUserItem) => {
    if (!targetUser.id) return;
    triggerHaptic('selection');
    try {
      if (isSupabaseLive) {
        await authService.adminSetAdultVerification(targetUser.id, !targetUser.isAdultVerified, 'Admin panel update');
      } else {
        await api.updateAdminUserRole(targetUser.id, undefined, !targetUser.isAdultVerified);
      }
      setActionMessage({
        type: 'success',
        text: `دۆخی تەمەنی ${targetUser.firstName} گۆڕدرا.`
      });
      setTimeout(() => setActionMessage(null), 3000);
      loadAdminData();
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'هەڵە لە گۆڕینی دۆخی تەمەن' });
    }
  };

  if (user?.role !== 'admin') {
    return (
      <div className="p-12 text-center space-y-4 bg-[#151921] rounded-2xl border border-white/[0.08] my-8">
        <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto" />
        <h2 className="font-display text-lg font-bold text-white">دەسەڵاتی سەرپەرشتیار پێویستە</h2>
        <p className="text-xs text-[#8B93A1]">تەنها ئەو هەژمارانەی دەسەڵاتی سەرپەرشتیاریان هەیە دەتوانن بچنە ئەم بەشە.</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 bg-[#0E1115] border border-white/[0.08] text-white rounded-xl text-xs font-semibold cursor-pointer"
        >
          گەڕانەوە
        </button>
      </div>
    );
  }

  // Real honest dynamic metrics calculated strictly from actual data
  const totalRegisteredMembers = usersList.length;
  const pendingApplicantsCount = applicantsList.filter(a => a.applicationStatus === 'pending').length;
  const approvedApplicantsCount = applicantsList.filter(a => a.applicationStatus === 'approved').length;
  const approvedBetaCount = betaTesters.filter(b => b.status === 'approved').length;
  const pendingBetaCount = betaTesters.filter(b => b.status === 'pending').length;
  const premiumMembersCount = usersList.filter(u => u.membershipTier === 'premium').length;
  const openReportsCount = reportsList.filter(r => r.status === 'pending').length;
  const actualCheckinsTotal = usersList.reduce((acc, u) => acc + (u.totalCheckins || 0), 0);

  // Filtered lists
  const filteredApplicants = applicantsList.filter(a =>
    !searchQuery.trim() ||
    a.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (a.email && a.email.toLowerCase().includes(searchQuery.toLowerCase())) ||
    (a.phoneNumber && a.phoneNumber.includes(searchQuery.trim())) ||
    a.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredUsers = usersList.filter(u => 
    !searchQuery.trim() || 
    u.firstName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (u.username && u.username.toLowerCase().includes(searchQuery.toLowerCase())) ||
    u.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredTesters = betaTesters.filter(t =>
    !searchQuery.trim() ||
    t.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-4 text-right animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
        <div>
          <h1 className="font-display text-lg font-bold text-[#F2F4F7] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#25B889]" />
            <span>پانێڵی سەرپەرشتیار</span>
          </h1>
          <p className="text-[11px] text-[#8B93A1]">بەڕێوەبردنی وەشانی تاقیکاری و ئەندامان</p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={async () => {
              triggerHaptic('medium');
              if (onLogout) {
                await onLogout();
              } else {
                await logout();
              }
            }}
            aria-label="دەرچوون لە پانێڵی سەرپەرشتیار"
            className="flex items-center gap-1 px-2.5 py-1.5 bg-[#151921] hover:bg-rose-500/10 text-amber-300 hover:text-rose-300 rounded-xl text-xs font-semibold border border-white/[0.08] hover:border-rose-500/30 cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>دەرچوون</span>
          </button>

          <button
            type="button"
            onClick={onBack}
            aria-label="گەڕانەوە بۆ پەڕەی کاربەر"
            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#151921] hover:bg-[#1C212C] text-[#E5E7EB] rounded-xl text-xs font-semibold border border-white/[0.08] cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>گەڕانەوە</span>
          </button>
        </div>
      </div>

      {actionMessage && (
        <div 
          role="alert" 
          aria-live="polite"
          className={`p-3 rounded-2xl text-xs text-center font-medium border font-num ${
            actionMessage.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
              : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
          }`}
        >
          {actionMessage.text}
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="p-3 bg-rose-500/10 border border-rose-500/25 text-rose-300 rounded-2xl text-xs flex items-center justify-between">
          <span>{errorMessage}</span>
          <button 
            type="button" 
            onClick={loadAdminData} 
            className="flex items-center gap-1 text-[11px] font-bold underline cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>دووبارە</span>
          </button>
        </div>
      )}

      {/* Sub-nav Tabs */}
      <nav aria-label="بەشەکانی سەرپەرشتیار" className="grid grid-cols-4 sm:grid-cols-7 gap-1 bg-[#151921] p-1.5 rounded-2xl border border-white/[0.07] text-xs">
        <button
          type="button"
          onClick={() => setActiveSection('applicants')}
          className={`py-2 rounded-xl font-bold transition-colors cursor-pointer relative text-center text-[11px] ${
            activeSection === 'applicants' ? 'bg-[#25B889] text-[#06130E]' : 'text-[#8B93A1] hover:text-white'
          }`}
        >
          <span>داواکارییەکان</span>
          {pendingApplicantsCount > 0 && (
            <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-amber-400 text-[#0A0D10] rounded-md text-[9px] font-num font-bold">
              {pendingApplicantsCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('overview')}
          className={`py-2 rounded-xl font-bold transition-colors cursor-pointer text-center text-[11px] ${
            activeSection === 'overview' ? 'bg-[#25B889] text-[#06130E]' : 'text-[#8B93A1] hover:text-white'
          }`}
        >
          ئامارەکان
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('users')}
          className={`py-2 rounded-xl font-bold transition-colors cursor-pointer text-center text-[11px] ${
            activeSection === 'users' ? 'bg-[#25B889] text-[#06130E]' : 'text-[#8B93A1] hover:text-white'
          }`}
        >
          ئەندامان
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('payments')}
          className={`py-2 rounded-xl font-bold transition-colors cursor-pointer text-center text-[11px] ${
            activeSection === 'payments' ? 'bg-[#25B889] text-[#06130E]' : 'text-[#8B93A1] hover:text-white'
          }`}
        >
          پارەدان
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('beta')}
          className={`py-2 rounded-xl font-bold transition-colors cursor-pointer relative text-center text-[11px] ${
            activeSection === 'beta' ? 'bg-[#25B889] text-[#06130E]' : 'text-[#8B93A1] hover:text-white'
          }`}
        >
          <span>تاقیکاران</span>
          {pendingBetaCount > 0 && (
            <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-amber-400 text-[#0A0D10] rounded-md text-[9px] font-num font-bold">
              {pendingBetaCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('reports')}
          className={`py-2 rounded-xl font-bold transition-colors cursor-pointer relative text-center text-[11px] ${
            activeSection === 'reports' ? 'bg-[#25B889] text-[#06130E]' : 'text-[#8B93A1] hover:text-white'
          }`}
        >
          <span>ڕاپۆرتەکان</span>
          {openReportsCount > 0 && (
            <span className="absolute top-2 left-2 w-2 h-2 rounded-full bg-rose-500" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('logs')}
          className={`py-2 rounded-xl font-bold transition-colors cursor-pointer text-center text-[11px] ${
            activeSection === 'logs' ? 'bg-[#25B889] text-[#06130E]' : 'text-[#8B93A1] hover:text-white'
          }`}
        >
          تۆمارەکان
        </button>
      </nav>

      {/* Global Search for Applicants / Users / Beta Sections */}
      {(activeSection === 'applicants' || activeSection === 'users' || activeSection === 'beta') && (
        <div className="relative">
          <Search className="w-4 h-4 absolute right-3.5 top-3 text-[#6B7280]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="گەڕان بەپێی ناو، ئیمەیڵ یان ناسنامە..."
            className="w-full bg-[#151921] border border-white/[0.08] rounded-2xl pr-10 pl-3.5 py-2.5 text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-[#25B889]"
          />
        </div>
      )}

      {isLoading && (
        <div className="py-16 flex flex-col items-center justify-center space-y-3">
          <div className="w-8 h-8 border-2 border-[#25B889] border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-[#8B93A1]">بارکردنی داتای ڕاستەقینە لە بنکەدراوەوە...</span>
        </div>
      )}

      {/* Section: داواکارییەکانی ئەندامبوون (Membership Applicants) */}
      {!isLoading && activeSection === 'applicants' && (
        <div className="space-y-3 animate-in fade-in">
          <div className="flex items-center justify-between text-xs text-[#8B93A1] px-1">
            <span className="font-bold text-[#F2F4F7] flex items-center gap-1.5">
              <ClipboardList className="w-4 h-4 text-[#25B889]" />
              <span>داواکارییەکانی ئەندامبوون (پێداچوونەوە و پەسەندکردن)</span>
            </span>
            <span className="font-num text-[11px]">{filteredApplicants.length} داواکاری</span>
          </div>

          {filteredApplicants.length === 0 ? (
            <div className="text-center py-8 text-xs text-[#8B93A1] space-y-1.5 bg-[#151921] border border-white/[0.07] rounded-2xl p-6">
              <Inbox className="w-8 h-8 text-[#6B7280] mx-auto" />
              <p>هیچ داواکارییەکی نوێ نییە.</p>
            </div>
          ) : (
            filteredApplicants.map((applicant) => {
              const isPaid = applicant.paymentStatus === 'paid';
              const isRefundRequired = applicant.paymentStatus === 'refund_required';
              const isRefunded = applicant.paymentStatus === 'refunded';

              return (
                <div key={applicant.id} className="p-4 bg-[#151921] border border-white/[0.07] rounded-2xl space-y-3">
                  {/* Top: Name & Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-display font-bold text-sm text-[#F2F4F7]">{applicant.fullName}</span>
                        {applicant.applicationStatus === 'approved' && (
                          <BadgeCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-[#8B93A1] block" dir="ltr">
                        {applicant.email}
                      </span>
                      {applicant.phoneNumber && (
                        <span className="text-[11px] font-num text-[#25B889] block mt-0.5" dir="ltr">
                          {applicant.phoneNumber}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        applicant.applicationStatus === 'approved'
                          ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25'
                          : applicant.applicationStatus === 'rejected' || applicant.applicationStatus === 'suspended'
                          ? 'bg-rose-500/10 text-rose-300 border border-rose-500/25'
                          : 'bg-amber-500/10 text-amber-300 border border-amber-500/25'
                      }`}>
                        {applicant.applicationStatus === 'approved'
                          ? 'پەسەندکراو'
                          : applicant.applicationStatus === 'rejected'
                          ? 'ڕەتکراوە'
                          : applicant.applicationStatus === 'suspended'
                          ? 'ڕاگیراو'
                          : 'لە چاوەڕوانیدا'}
                      </span>

                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold font-num ${
                        isPaid
                          ? 'bg-[#25B889]/10 text-[#25B889] border border-[#25B889]/25'
                          : isRefundRequired
                          ? 'bg-rose-500/10 text-rose-300 border border-rose-500/25'
                          : isRefunded
                          ? 'bg-sky-500/10 text-sky-300 border border-sky-500/25'
                          : 'bg-[#0E1115] text-[#8B93A1] border border-white/[0.07]'
                      }`}>
                        {isPaid 
                          ? 'پارە دراوە (١٠،٠٠٠ IQD)' 
                          : isRefundRequired 
                          ? 'پێویست بە گەڕاندنەوە' 
                          : isRefunded 
                          ? 'پارە گەڕێندرایەوە' 
                          : 'پارە نەدراوە · چاوەڕێ'}
                      </span>
                    </div>
                  </div>

                  {/* Questionnaire Status & Dates */}
                  <div className="p-2.5 bg-[#0E1115] border border-white/[0.06] rounded-xl text-[11px] grid grid-cols-2 gap-2 text-right">
                    <div>
                      <span className="text-[#6B7280] block text-[10px]">فۆڕمی هەڵسەنگاندن</span>
                      <span className={applicant.onboardingCompleted ? 'text-emerald-400 font-bold' : 'text-amber-400'}>
                        {applicant.onboardingCompleted ? '✓ تەواوکراوە' : 'تەواونەکراوە'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block text-[10px]">بەرواری خۆتۆمارکردن</span>
                      <span className="text-[#D1D5DB] font-num text-[10.5px]">
                        {applicant.createdAt ? new Date(applicant.createdAt).toLocaleDateString('ckb-IQ') : (applicant.joinedDate || '—')}
                      </span>
                    </div>
                    {(applicant.membershipStartDate || applicant.membershipValidUntil) && (
                      <div className="col-span-2 pt-1.5 border-t border-white/[0.06] flex items-center justify-between flex-wrap gap-1">
                        <span className="text-[#8B93A1] text-[10.5px] font-num">
                          ماوەی ئەندامێتی:{' '}
                          <strong className="text-white font-num" dir="ltr">
                            {applicant.membershipStartDate || '—'} → {applicant.membershipValidUntil || '—'}
                          </strong>
                          {applicant.membershipDurationDays ? ` (${applicant.membershipDurationDays} ڕۆژ)` : ''}
                        </span>
                        <span className="text-[9.5px] text-[#6B7280]">بێ نوێبوونەوەی خۆکار</span>
                      </div>
                    )}
                  </div>

                  {/* Manual Duration Control Panel */}
                  {((applicant.applicationStatus !== 'approved' && applicant.role !== 'admin') || editingDurationUserId === applicant.id) && (() => {
                    const draft = getDraft(
                      applicant.id,
                      applicant.membershipStartDate,
                      applicant.membershipDurationDays,
                      applicant.membershipValidUntil
                    );
                    const preview = previewDurationDates(draft);
                    return (
                      <div className="p-3 bg-[#0E1115] border border-[#25B889]/25 rounded-xl space-y-2 text-right">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#25B889] flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>دیاریکردنی ماوەی ئەندامێتی (دەستی)</span>
                          </span>
                          <div className="flex items-center gap-1 bg-[#151921] p-0.5 rounded-lg border border-white/[0.07] text-[10px]">
                            <button
                              type="button"
                              onClick={() => updateDraft(applicant.id, { mode: 'days' }, applicant.membershipStartDate, applicant.membershipDurationDays, applicant.membershipValidUntil)}
                              className={`px-2 py-0.5 rounded font-bold cursor-pointer ${draft.mode === 'days' ? 'bg-[#25B889] text-[#06130E]' : 'text-[#8B93A1]'}`}
                            >
                              بە ژمارەی ڕۆژ
                            </button>
                            <button
                              type="button"
                              onClick={() => updateDraft(applicant.id, { mode: 'date', validUntil: draft.validUntil || preview.validUntil || getBaghdadDateStr() }, applicant.membershipStartDate, applicant.membershipDurationDays, applicant.membershipValidUntil)}
                              className={`px-2 py-0.5 rounded font-bold cursor-pointer ${draft.mode === 'date' ? 'bg-[#25B889] text-[#06130E]' : 'text-[#8B93A1]'}`}
                            >
                              بە بەرواری کۆتایی
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div>
                            <label className="text-[10px] text-[#8B93A1] block mb-1">بەرواری دەستپێک</label>
                            <input
                              type="date"
                              value={draft.startDate}
                              onChange={(e) => updateDraft(applicant.id, { startDate: e.target.value }, applicant.membershipStartDate, applicant.membershipDurationDays, applicant.membershipValidUntil)}
                              className="w-full bg-[#151921] border border-white/[0.08] rounded-lg px-2 py-1 text-white font-num text-[11px]"
                              dir="ltr"
                            />
                          </div>

                          {draft.mode === 'days' ? (
                            <div>
                              <label className="text-[10px] text-[#8B93A1] block mb-1">ژمارەی ڕۆژەکان</label>
                              <input
                                type="number"
                                min={1}
                                value={draft.durationDays}
                                onChange={(e) => updateDraft(applicant.id, { durationDays: Math.max(1, Number(e.target.value) || 1) }, applicant.membershipStartDate, applicant.membershipDurationDays, applicant.membershipValidUntil)}
                                className="w-full bg-[#151921] border border-white/[0.08] rounded-lg px-2 py-1 text-white font-num text-[11px]"
                                dir="ltr"
                              />
                            </div>
                          ) : (
                            <div>
                              <label className="text-[10px] text-[#8B93A1] block mb-1">بەرواری کۆتایی</label>
                              <input
                                type="date"
                                value={draft.validUntil}
                                min={draft.startDate}
                                onChange={(e) => updateDraft(applicant.id, { validUntil: e.target.value }, applicant.membershipStartDate, applicant.membershipDurationDays, applicant.membershipValidUntil)}
                                className="w-full bg-[#151921] border border-white/[0.08] rounded-lg px-2 py-1 text-white font-num text-[11px]"
                                dir="ltr"
                              />
                            </div>
                          )}
                        </div>

                        {draft.mode === 'days' && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {[7, 30, 90, 180, 365].map(d => (
                              <button
                                key={d}
                                type="button"
                                onClick={() => updateDraft(applicant.id, { durationDays: d }, applicant.membershipStartDate, applicant.membershipDurationDays, applicant.membershipValidUntil)}
                                className={`px-2 py-0.5 rounded text-[10px] font-num border cursor-pointer ${
                                  draft.durationDays === d
                                    ? 'bg-[#25B889]/15 border-[#25B889] text-[#25B889] font-bold'
                                    : 'bg-[#151921] border-white/[0.07] text-[#8B93A1]'
                                }`}
                              >
                                {d} ڕۆژ
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="text-[10.5px] pt-1 border-t border-white/[0.06] flex items-center justify-between flex-wrap gap-1">
                          {preview.error ? (
                            <span className="text-rose-400">{preview.error}</span>
                          ) : (
                            <span className="text-emerald-300 font-num">
                              پێشبینی: <strong dir="ltr">{preview.startDate}</strong> تا{' '}
                              <strong dir="ltr">{preview.validUntil}</strong> ({preview.durationDays} ڕۆژ)
                            </span>
                          )}

                          {editingDurationUserId === applicant.id && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isSavingDuration || Boolean(preview.error)}
                                onClick={() => handleSaveMemberDuration(applicant.id, applicant.membershipStartDate, applicant.membershipDurationDays, applicant.membershipValidUntil)}
                                className="px-2.5 py-1 bg-[#25B889] text-[#06130E] font-bold rounded-lg text-[10px] cursor-pointer disabled:opacity-50"
                              >
                                پاشەکەوتکردنی ماوە
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDurationUserId(null)}
                                className="px-2 py-1 bg-[#1C212C] text-[#8B93A1] rounded-lg text-[10px] cursor-pointer"
                              >
                                پاشگەزبوونەوە
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Manual / Other Payment Method Inline Confirmation */}
                  {manualPaidApplicantId === applicant.id && applicant.applicationStatus !== 'approved' && (
                    <div className="p-3 bg-[#0E1115] border border-sky-500/35 rounded-xl space-y-2 text-right">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>پەسەندکردن (بە شێوازێکی تر پارەی دا)</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setManualPaidApplicantId(null);
                            setManualPaidNote('');
                          }}
                          className="text-[10px] text-[#8B93A1] hover:text-white cursor-pointer"
                        >
                          داخستن
                        </button>
                      </div>
                      <input
                        type="text"
                        value={manualPaidNote}
                        onChange={(e) => setManualPaidNote(e.target.value)}
                        placeholder="شێواز یان تێبینی (نموونە: زەین کاش، کاش، حەواڵە) — ئارەزوومەندانە"
                        className="w-full bg-[#151921] border border-white/[0.08] focus:border-sky-400 rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder-[#6B7280] focus:outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateApplicantStatus(applicant, 'approved', {
                              markPaidManual: true,
                              paymentNote: manualPaidNote
                            })
                          }
                          className="flex-1 py-1.5 px-3 bg-sky-400 hover:bg-sky-300 text-[#06130E] font-bold rounded-lg text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>پشتڕاستکردنەوە و پەسەندکردن</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setManualPaidApplicantId(null);
                            setManualPaidNote('');
                          }}
                          className="py-1.5 px-3 bg-[#1C212C] text-[#D1D5DB] font-semibold rounded-lg text-[11px] cursor-pointer"
                        >
                          پاشگەزبوونەوە
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Actions Bar */}
                  <div className="flex items-center gap-2 pt-1.5 border-t border-white/[0.06] flex-wrap">
                    {/* Approve Action (Paid or Free Invite) */}
                    {applicant.applicationStatus !== 'approved' && applicant.applicationStatus !== 'suspended' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateApplicantStatus(applicant, 'approved')}
                        className="flex-1 min-w-[140px] py-1.5 px-3 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{isPaid ? 'پەسەندکردن (پارەدراو)' : 'پەسەندکردن (بە خۆڕایی / بێ پارە)'}</span>
                      </button>
                    )}

                    {/* Approve via Another Payment Method (for unpaid applicants) */}
                    {applicant.applicationStatus !== 'approved' && applicant.applicationStatus !== 'suspended' && !isPaid && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          if (manualPaidApplicantId === applicant.id) {
                            setManualPaidApplicantId(null);
                            setManualPaidNote('');
                          } else {
                            setManualPaidApplicantId(applicant.id);
                            setManualPaidNote('');
                          }
                        }}
                        className="flex-1 min-w-[160px] py-1.5 px-3 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>پەسەندکردن (بە شێوازێکی تر پارەی دا)</span>
                      </button>
                    )}

                    {/* Reject Action */}
                    {applicant.applicationStatus !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateApplicantStatus(applicant, 'rejected')}
                        className="flex-1 py-1.5 px-3 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>ڕەتکردنەوە</span>
                      </button>
                    )}

                    {/* Edit/Extend Duration Action for approved members */}
                    {applicant.applicationStatus === 'approved' && applicant.role !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (editingDurationUserId === applicant.id) {
                            setEditingDurationUserId(null);
                          } else {
                            updateDraft(
                              applicant.id,
                              {
                                startDate: getDefaultExtendStartDate(applicant.membershipValidUntil),
                                durationDays: 30
                              },
                              getDefaultExtendStartDate(applicant.membershipValidUntil),
                              30,
                              applicant.membershipValidUntil
                            );
                            setEditingDurationUserId(applicant.id);
                          }
                        }}
                        className="py-1.5 px-2.5 bg-[#25B889]/10 hover:bg-[#25B889]/20 text-[#25B889] border border-[#25B889]/25 rounded-xl text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Calendar className="w-3 h-3" />
                        <span>دیاریکردن / درێژکردنەوەی ماوە</span>
                      </button>
                    )}

                    {/* Suspend / Restore Action */}
                    {applicant.applicationStatus === 'approved' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateApplicantStatus(applicant, 'suspended')}
                        className="py-1.5 px-2.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/25 rounded-xl text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <UserX className="w-3 h-3" />
                        <span>ڕاگرتن</span>
                      </button>
                    )}

                    {applicant.applicationStatus === 'suspended' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateApplicantStatus(applicant, 'restored')}
                        className="py-1.5 px-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/25 rounded-xl text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <UserCheck className="w-3 h-3" />
                        <span>چالاککردنەوە</span>
                      </button>
                    )}

                    {/* Refund Action if applicant was rejected after payment */}
                    {isRefundRequired && (
                      <button
                        type="button"
                        onClick={() => handleRefundApplicant(applicant.id)}
                        className="py-1.5 px-2.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-500/35 rounded-xl text-[10.5px] font-num font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 text-purple-300" />
                        <span>گەڕاندنەوەی ١٠،٠٠٠ IQD</span>
                      </button>
                    )}

                    {/* Reset Password */}
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setResettingUser({
                          id: applicant.id,
                          email: applicant.email,
                          firstName: applicant.fullName,
                          ageCategory: '18_plus',
                          isAdultVerified: true,
                          role: 'user',
                          streakDays: 0,
                          totalCheckins: 0,
                          membershipTier: 'standard',
                          joinedDate: applicant.createdAt || ''
                        });
                      }}
                      className="py-1.5 px-2.5 bg-[#0E1115] hover:bg-[#1C212C] text-[#25B889] border border-[#25B889]/25 rounded-xl text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>ڕیسێت</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Section 1: Overview Honest Dynamic Stats */}
      {!isLoading && activeSection === 'overview' && (
        <div className="space-y-3 animate-in fade-in">
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-[#151921] border border-white/[0.07] rounded-xl p-3 text-right">
              <span className="text-[#8B93A1] text-[11px] block">کۆی هەژمارەکان</span>
              <span className="text-2xl font-num font-bold text-[#F2F4F7] mt-0.5 block leading-tight">
                {totalRegisteredMembers}
              </span>
              <span className="text-[10px] text-[#25B889] mt-0.5 block">ئەندامانی پلاتفۆرم</span>
            </div>

            <div className="bg-[#151921] border border-white/[0.07] rounded-xl p-3 text-right">
              <span className="text-[#8B93A1] text-[11px] block">تاقیکارانی پەسەندکراو</span>
              <span className="text-2xl font-num font-bold text-[#25B889] mt-0.5 block leading-tight">
                {approvedBetaCount}
              </span>
              <span className="text-[10px] text-[#8B93A1] mt-0.5 block font-num">
                {pendingBetaCount} لە چاوەڕوانیدایە
              </span>
            </div>

            <div className="bg-[#151921] border border-white/[0.07] rounded-xl p-3 text-right">
              <span className="text-[#8B93A1] text-[11px] block">ئەندامانی پریمیۆم</span>
              <span className="text-2xl font-num font-bold text-amber-300 mt-0.5 block leading-tight">
                {premiumMembersCount}
              </span>
              <span className="text-[10px] text-amber-400/80 mt-0.5 block">بەشداربووی فەرمی</span>
            </div>

            <div className="bg-[#151921] border border-white/[0.07] rounded-xl p-3 text-right">
              <span className="text-[#8B93A1] text-[11px] block">ڕاپۆرتە کراوەکان</span>
              <span className="text-2xl font-num font-bold text-rose-400 mt-0.5 block leading-tight">
                {openReportsCount}
              </span>
              <span className="text-[10px] text-[#8B93A1] mt-0.5 block">چاودێری کۆمەڵگا</span>
            </div>
          </div>

          <div className="bg-[#151921] border border-white/[0.07] rounded-xl overflow-hidden text-xs">
            <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center gap-1.5 font-bold text-white">
              <Activity className="w-3.5 h-3.5 text-[#25B889]" />
              <span>چالاکی و پابەندبوونی ڕاستەقینە</span>
            </div>
            <div className="grid grid-cols-3 divide-x divide-x-reverse divide-white/[0.06]">
              <div className="py-2.5 text-center space-y-0.5">
                <span className="text-[#8B93A1] block text-[10px]">پشکنینەکان</span>
                <span className="font-num text-sm font-bold text-white block">{actualCheckinsTotal}</span>
              </div>
              <div className="py-2.5 text-center space-y-0.5">
                <span className="text-[#8B93A1] block text-[10px]">داواکاری</span>
                <span className="font-num text-sm font-bold text-amber-400 block">{pendingBetaCount}</span>
              </div>
              <div className="py-2.5 text-center space-y-0.5">
                <span className="text-[#8B93A1] block text-[10px]">ڕاپۆرت</span>
                <span className="font-num text-sm font-bold text-rose-400 block">{openReportsCount}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Section 2: Beta Testers Management */}
      {!isLoading && activeSection === 'beta' && (
        <div className="space-y-3 animate-in fade-in">
          {/* Invite New Tester Form */}
          <div className="bg-[#151921] border border-white/[0.07] rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5 text-[#25B889]" />
              <h3 className="font-display text-xs font-bold text-white">ناردنی بانگهێشتنامەی نوێی تاقیکاری</h3>
            </div>
            <form onSubmit={handleInviteBetaUser} className="space-y-2">
              <div className="space-y-2">
                <input
                  id="beta-invite-name"
                  type="text"
                  placeholder="ناوی تەواوی بەشداربوو"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  className="w-full bg-[#0E1115] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-[#25B889]"
                />
                <input
                  id="beta-invite-email"
                  type="email"
                  required
                  dir="ltr"
                  placeholder="name@example.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full bg-[#0E1115] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-white placeholder-[#6B7280] focus:outline-none focus:border-[#25B889]"
                />
              </div>
              <button
                type="submit"
                disabled={isInviting || !inviteEmail.trim()}
                className="w-full py-2 px-3 bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3 h-3" />
                <span>ناردنی بانگهێشتنامە</span>
              </button>
            </form>
          </div>

          {/* Mobile Card List of Testers */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#8B93A1] px-1">
              <span className="font-bold text-[#F2F4F7]">لیستی تاقیکاران</span>
              <span className="font-num text-[11px]">{filteredTesters.length} کەس</span>
            </div>

            {filteredTesters.length === 0 ? (
              <div className="text-center py-8 text-xs text-[#8B93A1] space-y-1.5 bg-[#151921] border border-white/[0.07] rounded-xl p-4">
                <Inbox className="w-6 h-6 text-[#6B7280] mx-auto" />
                <p>هیچ تاقیکارێک نەدۆزرایەوە.</p>
              </div>
            ) : (
              filteredTesters.map((tester) => (
                <div key={tester.userId} className="p-3 bg-[#151921] border border-white/[0.07] rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#F2F4F7]">{tester.fullName}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      tester.status === 'approved' 
                        ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25'
                        : tester.status === 'suspended'
                        ? 'bg-rose-500/10 text-rose-300 border border-rose-500/25'
                        : 'bg-amber-500/10 text-amber-300 border border-amber-500/25'
                    }`}>
                      {tester.status === 'approved' ? 'پەسەندکراو' : tester.status === 'suspended' ? 'ڕاگیراو' : 'چاوەڕوان'}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[#8B93A1]" dir="ltr">{tester.email}</p>
                  <div className="flex items-center gap-2 pt-1.5 border-t border-white/[0.06]">
                    {tester.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateBetaStatus(tester.userId, 'approved')}
                        className="flex-1 py-1 px-2.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <UserCheck className="w-3 h-3" />
                        <span>پەسەندکردن</span>
                      </button>
                    )}
                    {tester.status !== 'suspended' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateBetaStatus(tester.userId, 'suspended')}
                        className="flex-1 py-1 px-2.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <UserX className="w-3 h-3" />
                        <span>ڕاگرتن</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Section 3: Users Management Mobile Cards */}
      {!isLoading && activeSection === 'users' && (
        <div className="space-y-2 animate-in fade-in">
          <div className="flex items-center justify-between text-xs text-[#8B93A1] px-1">
            <span className="font-bold text-[#F2F4F7]">لیستی ئەندامانی پلاتفۆرم</span>
            <span className="font-num text-[11px]">{filteredUsers.length} ئەندام</span>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="text-center py-8 text-xs text-[#8B93A1] space-y-1.5 bg-[#151921] border border-white/[0.07] rounded-xl p-4">
              <Users className="w-6 h-6 text-[#6B7280] mx-auto" />
              <p>هیچ ئەندامێک نەدۆزرایەوە.</p>
            </div>
          ) : (
            filteredUsers.map((usr) => (
              <div key={usr.id} className="p-3 bg-[#151921] border border-white/[0.07] rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-xs text-white block">{usr.firstName} {usr.lastName || ''}</span>
                    <span className="text-[#6B7280] text-[10.5px] font-mono block" dir="ltr">
                      {usr.email || (usr.username ? `@${usr.username}` : `ID: ${usr.id.slice(-6)}`)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {usr.mustChangePassword && (
                      <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25">
                        چاوەڕوانی وشەی نوێ
                      </span>
                    )}
                    <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-[#0E1115] text-[#8B93A1] border border-white/[0.07]">
                      {usr.role === 'admin' ? 'سەرپەرشتیار' : 'ئەندام'}
                    </span>
                    {usr.membershipTier === 'premium' && (
                      <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                        پریمیۆم
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.06] text-[11px] gap-2 flex-wrap">
                  <span className="text-[#8B93A1]">پاکی: <strong className="text-white font-num">{usr.streakDays} ڕۆژ</strong></span>
                  
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleAdultVerified(usr)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-num font-bold transition-colors cursor-pointer ${
                        usr.isAdultVerified 
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25' 
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                      }`}
                    >
                      {usr.isAdultVerified ? '١٨+ پەسەندکراو' : 'پەسەندکردنی ١٨+'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setResettingUser(usr);
                      }}
                      className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[#0E1115] hover:bg-[#1C212C] text-[#25B889] border border-[#25B889]/25 flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <KeyRound className="w-3 h-3 text-[#25B889]" />
                      <span>ڕیسێت</span>
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Section 4: Reports & Moderation */}
      {!isLoading && activeSection === 'reports' && (
        <div className="space-y-3 animate-in fade-in">
          <div className="text-[11px] text-[#8B93A1] px-1">
            ڕاپۆرتە تۆمارکراوەکانی کۆمەڵگا بۆ پاراستنی ژینگە:
          </div>

          {reportsList.length === 0 ? (
            <div className="text-center py-8 bg-[#151921] rounded-xl border border-white/[0.07] text-xs text-[#8B93A1] space-y-1.5 p-4">
              <Inbox className="w-6 h-6 text-[#6B7280] mx-auto" />
              <p>هیچ ڕاپۆرتێکی چارەسەرنەکراو نییە.</p>
            </div>
          ) : (
            reportsList.map((rep) => {
              const relatedPost = postsList.find(p => p.id === rep.postId);
              return (
                <div key={rep.id} className="bg-[#151921] border border-white/[0.07] rounded-xl p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-rose-400 flex items-center gap-1.5 text-xs">
                      <Flag className="w-3.5 h-3.5" />
                      <span>{rep.reasonKu}</span>
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      rep.status === 'pending' ? 'bg-amber-500/15 text-amber-300' : 'bg-white/[0.06] text-[#8B93A1]'
                    }`}>
                      {rep.status === 'pending' ? 'لە چاوەڕوانیدا' : 'چارەسەرکراو'}
                    </span>
                  </div>

                  {relatedPost && (
                    <div className="p-2.5 bg-[#0E1115] rounded-lg border border-white/[0.06] text-[#E5E7EB] text-[11px] leading-relaxed">
                      <span className="text-[#6B7280] block text-[9.5px] mb-0.5">نووسەر: {relatedPost.authorAlias}</span>
                      "{relatedPost.contentKu}"
                    </div>
                  )}

                  {rep.status === 'pending' && (
                    <div className="flex items-center gap-1.5 pt-1.5 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => handleModerateReport(rep.id, 'hide_post')}
                        className="flex-1 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 rounded-lg font-bold text-[10px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <EyeOff className="w-3 h-3" />
                        <span>شاردنەوە</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleModerateReport(rep.id, 'delete_post')}
                        className="flex-1 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 rounded-lg font-bold text-[10px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>سڕینەوە</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleModerateReport(rep.id, 'dismiss')}
                        className="px-2.5 py-1.5 bg-[#0E1115] text-[#8B93A1] hover:text-white rounded-lg font-medium text-[10px] cursor-pointer"
                      >
                        ڕەتکردنەوە
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Section 5: Audit Logs */}
      {!isLoading && activeSection === 'logs' && (
        <div className="space-y-3 animate-in fade-in">
          <div className="text-[11px] text-[#8B93A1] px-1">
            تۆماری کردارەکانی ستاف و بەڕێوەبەرایەتی:
          </div>

          {auditLogs.length === 0 ? (
            <div className="text-center py-8 bg-[#151921] rounded-xl border border-white/[0.07] text-xs text-[#8B93A1] space-y-1.5 p-4">
              <Inbox className="w-6 h-6 text-[#6B7280] mx-auto" />
              <p>هیچ کردارێکی ستاف هێشتا تۆمار نەکراوە.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {auditLogs.map((log) => (
                <div key={log.id} className="bg-[#151921] border border-white/[0.07] rounded-xl p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white text-xs">{log.actionKu}</span>
                    <span className="text-[10px] text-[#6B7280] font-num">{log.timestamp}</span>
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] text-[#8B93A1]">
                    <span>سەرپەرشتیار: <strong className="text-[#25B889]">{log.adminUsername}</strong></span>
                    <span>ئامانج: {log.targetKu}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Section 6: Iraqi Payments & Pricing Management */}
      {!isLoading && activeSection === 'payments' && (
        <div className="space-y-4 animate-in fade-in">
          {/* Top Revenue & Volume Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div className="bg-[#151921] border border-white/[0.07] rounded-xl p-3 text-right">
              <span className="text-[#8B93A1] text-[11px] block">کۆی داهات (IQD)</span>
              <span className="text-xl font-num font-bold text-[#25B889] mt-0.5 block leading-tight">
                {totalRevenueIqd.toLocaleString()}
              </span>
              <span className="text-[10px] text-[#8B93A1] mt-0.5 block">دیناری عێراقی پشتڕاستکراو</span>
            </div>

            <div className="bg-[#151921] border border-white/[0.07] rounded-xl p-3 text-right">
              <span className="text-[#8B93A1] text-[11px] block">ئەندامێتییە چالاکەکان</span>
              <span className="text-xl font-num font-bold text-amber-300 mt-0.5 block leading-tight">
                {subscriptionsList.filter(s => s.status === 'active').length || premiumMembersCount}
              </span>
              <span className="text-[10px] text-[#8B93A1] mt-0.5 block">پریمیۆمی چالاک</span>
            </div>

            <div className="bg-[#151921] border border-white/[0.07] rounded-xl p-3 text-right col-span-2 sm:col-span-1">
              <span className="text-[#8B93A1] text-[11px] block">کۆی داواکارییەکان</span>
              <span className="text-xl font-num font-bold text-white mt-0.5 block leading-tight">
                {paymentRecords.length}
              </span>
              <span className="text-[10px] text-[#25B889] mt-0.5 block">FIB و FastPay</span>
            </div>
          </div>

          {/* Configurable Membership Plans (Dynamic IQD Pricing) */}
          <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-white text-xs flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#25B889]" />
                <span>نرخ و پلانەکانی ئەندامێتی (بەڕێوەبردنی بنکەدراوە)</span>
              </h3>
              <span className="text-[10px] text-[#8B93A1]">دیناری عێراقی (IQD)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {membershipPlans.map((plan) => {
                const isEditing = editingPlanId === plan.id;
                return (
                  <div key={plan.id} className="p-3 bg-[#0E1115] border border-white/[0.07] rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">{plan.nameKu}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#25B889]/10 text-[#25B889] font-num">
                        {plan.durationDays ? `${plan.durationDays} ڕۆژ` : 'دیاریکردنی دەستی'}
                      </span>
                    </div>

                    <p className="text-[10.5px] text-[#8B93A1] line-clamp-2">{plan.descriptionKu}</p>

                    {isEditing ? (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="number"
                          value={editingPriceIqd}
                          onChange={(e) => setEditingPriceIqd(Number(e.target.value))}
                          className="w-full bg-[#151921] border border-[#25B889] text-white px-2 py-1 rounded text-xs font-num"
                          placeholder="نرخی نوێ..."
                        />
                        <button
                          type="button"
                          disabled={isUpdatingPlan}
                          onClick={() => handleUpdatePlanPrice(plan.id)}
                          className="px-2 py-1 bg-[#25B889] text-[#06130E] font-bold text-xs rounded hover:bg-[#1FA479] cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPlanId(null)}
                          className="px-2 py-1 bg-[#1C212C] text-white text-xs rounded cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.05]">
                        <span className="font-num text-sm font-bold text-[#25B889]">
                          {plan.priceIqd.toLocaleString()} IQD
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPlanId(plan.id);
                            setEditingPriceIqd(plan.priceIqd);
                          }}
                          className="flex items-center gap-1 text-[11px] text-[#8B93A1] hover:text-white underline cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>گۆڕینی نرخ</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Gateway Provider Statuses */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="p-3 bg-[#151921] border border-white/[0.07] rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#25B889]/10 border border-[#25B889]/25 flex items-center justify-center text-[#25B889]">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-bold text-white block">بانکی یەکەمی عێراقی (FIB)</span>
                  <span className="text-[10px] text-[#8B93A1]">دەروازەی فەرمی پەیڕەوکراوە</span>
                </div>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                چاوەڕوانی کلیل
              </span>
            </div>

            <div className="p-3 bg-[#151921] border border-white/[0.07] rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-bold text-white block">فاستپەی (FastPay)</span>
                  <span className="text-[10px] text-[#8B93A1]">دەروازەی فەرمی پەیڕەوکراوە</span>
                </div>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                چاوەڕوانی کلیل
              </span>
            </div>
          </div>

          {/* Recent Payment Transactions */}
          <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-4 space-y-3">
            <h3 className="font-display font-bold text-white text-xs flex items-center gap-1.5 font-num">
              <Activity className="w-3.5 h-3.5 text-[#25B889]" />
              <span>تۆماری داواکاری و پارەدانەکانی عێراق ({paymentRecords.length})</span>
            </h3>

            {paymentRecords.length === 0 ? (
              <div className="text-center py-6 text-xs text-[#8B93A1]">
                هیچ تۆمارێکی پارەدان هێشتا دروست نەکراوە.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {paymentRecords.map((rec) => (
                  <div key={rec.id} className="p-2.5 bg-[#0E1115] border border-white/[0.06] rounded-xl text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold uppercase ${
                          rec.provider === 'fib'
                            ? 'bg-[#25B889]/10 text-[#25B889]'
                            : rec.provider === 'manual'
                            ? 'bg-sky-500/10 text-sky-300'
                            : 'bg-amber-500/10 text-amber-300'
                        }`}>
                          {rec.provider === 'manual' ? 'شێوازی تر' : rec.provider}
                        </span>
                        <span className="font-mono text-white text-[11px] font-bold">{rec.id}</span>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                        rec.status === 'paid'
                          ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25'
                          : rec.status === 'pending'
                          ? 'bg-amber-500/10 text-amber-300 border border-amber-500/25'
                          : 'bg-rose-500/10 text-rose-300 border border-rose-500/25'
                      }`}>
                        {rec.status === 'paid' ? 'پشتڕاستکراو' : rec.status === 'pending' ? 'لە چاوەڕوانیدا' : rec.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10.5px] text-[#8B93A1]">
                      <span>بڕ: <strong className="text-[#25B889] font-num">{rec.amountIqd.toLocaleString()} IQD</strong></span>
                      <span className="font-num">{new Date(rec.createdAt).toLocaleDateString('ckb-IQ')}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Subscriptions Management */}
          <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-4 space-y-3">
            <h3 className="font-display font-bold text-white text-xs flex items-center gap-1.5 font-num">
              <Users className="w-3.5 h-3.5 text-[#25B889]" />
              <span>بەڕێوەبردنی ئەندامێتییەکان ({subscriptionsList.length})</span>
            </h3>

            {subscriptionsList.length === 0 ? (
              <div className="text-center py-6 text-xs text-[#8B93A1]">
                هیچ ئەندامێتییەکی تۆمارکراو نییە.
              </div>
            ) : (
              <div className="space-y-2">
                {subscriptionsList.map((sub) => {
                  const isEditingSub = editingDurationUserId === `sub_${sub.userId}`;
                  const draft = getDraft(sub.userId, sub.startDate, sub.durationDays, sub.validUntil);
                  const preview = previewDurationDates(draft);
                  return (
                    <div key={sub.id} className="p-2.5 bg-[#0E1115] border border-white/[0.06] rounded-xl text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <span className="font-mono font-bold text-white text-xs block">{sub.userId}</span>
                          <span className="text-[10.5px] text-[#8B93A1] font-num">
                            دەروازە: {sub.provider.toUpperCase()} · دەستپێک: {sub.startDate || '—'} · کۆتایی: {sub.validUntil || 'دیارینەکراوە'}
                            {sub.durationDays ? ` (${sub.durationDays} ڕۆژ)` : ''}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingDurationUserId(isEditingSub ? null : `sub_${sub.userId}`)}
                            className="px-2 py-1 bg-[#25B889]/10 text-[#25B889] border border-[#25B889]/25 rounded text-[10px] font-bold hover:bg-[#25B889]/20 cursor-pointer"
                          >
                            گۆڕینی ماوە
                          </button>
                          {sub.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateSubscription(sub.userId, 'suspended', sub)}
                              className="px-2 py-1 bg-rose-500/10 text-rose-300 border border-rose-500/20 rounded text-[10px] font-bold hover:bg-rose-500/20 cursor-pointer"
                            >
                              ڕاگرتن
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleUpdateSubscription(sub.userId, 'active', sub)}
                              className="px-2 py-1 bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 rounded text-[10px] font-bold hover:bg-emerald-500/20 cursor-pointer"
                            >
                              چالاککردنەوە
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditingSub && (
                        <div className="pt-2 border-t border-white/[0.06] space-y-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <input
                              type="date"
                              value={draft.startDate}
                              onChange={(e) => updateDraft(sub.userId, { startDate: e.target.value }, sub.startDate, sub.durationDays, sub.validUntil)}
                              className="bg-[#151921] border border-white/[0.08] rounded px-2 py-1 text-[11px] font-num text-white"
                              dir="ltr"
                            />
                            <select
                              value={draft.mode}
                              onChange={(e) => updateDraft(sub.userId, { mode: e.target.value as 'days' | 'date', validUntil: draft.validUntil || preview.validUntil || getBaghdadDateStr() }, sub.startDate, sub.durationDays, sub.validUntil)}
                              className="bg-[#151921] border border-white/[0.08] rounded px-2 py-1 text-[11px] text-white"
                            >
                              <option value="days">بە ڕۆژ</option>
                              <option value="date">بە بەرواری کۆتایی</option>
                            </select>
                            {draft.mode === 'days' ? (
                              <input
                                type="number"
                                min={1}
                                value={draft.durationDays}
                                onChange={(e) => updateDraft(sub.userId, { durationDays: Math.max(1, Number(e.target.value) || 1) }, sub.startDate, sub.durationDays, sub.validUntil)}
                                className="w-20 bg-[#151921] border border-white/[0.08] rounded px-2 py-1 text-[11px] font-num text-white"
                                dir="ltr"
                              />
                            ) : (
                              <input
                                type="date"
                                value={draft.validUntil}
                                min={draft.startDate}
                                onChange={(e) => updateDraft(sub.userId, { validUntil: e.target.value }, sub.startDate, sub.durationDays, sub.validUntil)}
                                className="bg-[#151921] border border-white/[0.08] rounded px-2 py-1 text-[11px] font-num text-white"
                                dir="ltr"
                              />
                            )}
                            <button
                              type="button"
                              disabled={isSavingDuration || Boolean(preview.error)}
                              onClick={() => handleSaveMemberDuration(sub.userId, sub.startDate, sub.durationDays, sub.validUntil)}
                              className="px-2.5 py-1 bg-[#25B889] text-[#06130E] font-bold rounded text-[10px] cursor-pointer disabled:opacity-50"
                            >
                              پاشەکەوتکردن
                            </button>
                          </div>
                          {preview.error ? (
                            <span className="text-[10px] text-rose-400 block">{preview.error}</span>
                          ) : (
                            <span className="text-[10px] text-emerald-300 block font-num">
                              پێشبینی: {preview.startDate} → {preview.validUntil} ({preview.durationDays} ڕۆژ)
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin Password Reset Modal */}
      {resettingUser && (
        <AdminPasswordResetModal
          targetUser={resettingUser}
          onClose={() => setResettingUser(null)}
          onSuccess={async () => {
            try {
              await loadAdminData();
            } catch (err) {
              console.error('Failed to reload admin users or logs:', err);
            }
          }}
        />
      )}
    </div>
  );
};
