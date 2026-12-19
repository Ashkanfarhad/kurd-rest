import { 
  PaymentProvider, 
  PaymentStatus, 
  MembershipPlan, 
  PaymentRecord, 
  Subscription, 
  UserProfile 
} from '../../src/types/index.ts';
import { getBaghdadDateStr } from '../../src/utils/date.ts';
import { getDb, saveDb } from '../db.ts';
import { fibAdapter } from './fibAdapter.ts';
import { fastpayAdapter } from './fastpayAdapter.ts';
import { PaymentAdapter, PaymentInitiateResult } from './types.ts';

export const MAX_MEMBERSHIP_DURATION_DAYS = 1825;

export interface DurationCalculationInput {
  startDate?: string;
  durationDays?: number;
  validUntil?: string;
}

export interface DurationCalculationResult {
  startDate: string;
  validUntil: string;
  durationDays: number;
}

function addDaysUtc(dateStr: string, deltaDays: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(ms)) {
    throw new Error('بەرواری نادروستە.');
  }
  return new Date(ms + deltaDays * 86400000).toISOString().split('T')[0];
}

function diffDaysInclusive(startStr: string, endStr: string): number {
  const startMs = Date.parse(`${startStr}T00:00:00Z`);
  const endMs = Date.parse(`${endStr}T00:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw new Error('بەروارەکان نادروستن.');
  }
  return Math.round((endMs - startMs) / 86400000) + 1;
}

class PaymentService {
  private getAdapter(provider: PaymentProvider): PaymentAdapter {
    switch (provider) {
      case 'fib':
        return fibAdapter;
      case 'fastpay':
        return fastpayAdapter;
      default:
        throw new Error(`Unsupported payment provider: ${provider}`);
    }
  }

  getPlans(): MembershipPlan[] {
    const db = getDb();
    const hasLegacyPlans =
      !Array.isArray(db.membershipPlans) ||
      db.membershipPlans.length === 0 ||
      db.membershipPlans.some(p => p.id === 'plan_monthly' || p.id === 'plan_annual' || (p.planType as string) !== 'one_time');

    if (hasLegacyPlans) {
      db.membershipPlans = this.getDefaultPlans();
      saveDb();
    }
    return db.membershipPlans.filter(p => p.isActive);
  }

  getDefaultPlans(): MembershipPlan[] {
    return [
      {
        id: 'plan_onboarding_access',
        planType: 'one_time',
        nameKu: 'ڕسووماتی ئەندامێتی دەستپێک (پارەدانی یەکجارە)',
        descriptionKu: 'پارەدانی یەکجارەی ١٠،٠٠٠ دیناری عێراقی؛ ماوەی ئەندامێتی لەلایەن سەرپەرشتیارەوە دیاری دەکرێت و نوێبوونەوەی خۆکار نییە.',
        priceIqd: 10000,
        durationDays: null,
        isActive: true,
        featuresKu: [
          'پارەدانی یەکجارە (١٠،٠٠٠ IQD) بەبێ نوێبوونەوەی خۆکار',
          'پێداچوونەوە و دیاریکردنی ماوەی دەستگەیشتن لەلایەن سەرپەرشتیارەوە',
          'دەستگەیشتن بە تەواوی بەشەکان لە دوای پشتڕاستکردنەوەی پارەدان و پەسەندکردنی سەرپەرشتیار',
          'پشتیوانی فەرمی لە ڕێگەی دەروازەکانی FIB و FastPay'
        ]
      }
    ];
  }

  getPlanById(planId: string): MembershipPlan | undefined {
    const plans = this.getPlans();
    return plans.find(p => p.id === planId && p.isActive);
  }

  updatePlanPrice(planId: string, newPriceIqd: number, adminUsername: string): MembershipPlan {
    if (newPriceIqd <= 0 || !Number.isFinite(newPriceIqd)) {
      throw new Error('نرخی پلان دەبێت ژمارەیەکی ئەرێنی بێت بە دیناری عێراقی.');
    }

    const db = getDb();
    if (!Array.isArray(db.membershipPlans) || db.membershipPlans.length === 0) {
      db.membershipPlans = this.getDefaultPlans();
    }

    const plan = db.membershipPlans.find(p => p.id === planId && p.isActive);
    if (!plan) {
      throw new Error('پلانی داواکراو نەدۆزرایەوە.');
    }

    const oldPrice = plan.priceIqd;
    plan.priceIqd = Math.round(newPriceIqd);

    db.auditLogs.unshift({
      id: `log_${Date.now()}`,
      actionKu: `گۆڕینی نرخی پلانی ${plan.nameKu} لە ${oldPrice.toLocaleString()} IQD بۆ ${plan.priceIqd.toLocaleString()} IQD`,
      adminUsername,
      targetKu: plan.id,
      timestamp: new Date().toLocaleString('ckb-IQ')
    });

    saveDb();
    return plan;
  }

  getProviderStatuses() {
    return {
      fib: fibAdapter.getConfigStatus(),
      fastpay: fastpayAdapter.getConfigStatus()
    };
  }

  calculateMembershipDates(input: DurationCalculationInput): DurationCalculationResult {
    const today = getBaghdadDateStr();
    const startDate = input.startDate && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate.trim())
      ? input.startDate.trim()
      : today;

    const startMs = Date.parse(`${startDate}T00:00:00Z`);
    if (Number.isNaN(startMs)) {
      throw new Error('بەرواری دەستپێک نادروستە.');
    }

    let validUntil: string;
    let durationDays: number;

    if (input.validUntil && /^\d{4}-\d{2}-\d{2}$/.test(input.validUntil.trim())) {
      validUntil = input.validUntil.trim();
      const endMs = Date.parse(`${validUntil}T00:00:00Z`);
      if (Number.isNaN(endMs) || endMs < startMs) {
        throw new Error('بەرواری کۆتایی دەبێت دوای بەرواری دەستپێک یان هەمان ڕۆژ بێت.');
      }
      durationDays = Math.round((endMs - startMs) / 86400000) + 1;
      if (durationDays < 1 || durationDays > MAX_MEMBERSHIP_DURATION_DAYS) {
        throw new Error(`ماوەی ئەندامێتی دەبێت لە نێوان ١ تا ${MAX_MEMBERSHIP_DURATION_DAYS} ڕۆژ بێت.`);
      }
    } else if (input.durationDays !== undefined && Number.isFinite(Number(input.durationDays))) {
      const daysInt = Math.floor(Number(input.durationDays));
      if (daysInt <= 0 || daysInt > MAX_MEMBERSHIP_DURATION_DAYS) {
        throw new Error(`ژمارەی ڕۆژەکان دەبێت لە نێوان ١ تا ${MAX_MEMBERSHIP_DURATION_DAYS} ڕۆژ بێت.`);
      }
      validUntil = addDaysUtc(startDate, daysInt - 1);
      durationDays = daysInt;
    } else {
      throw new Error('پێویستە ژمارەی ڕۆژ یان بەرواری کۆتایی بەسەرچوون بە دەستی دیاری بکرێت.');
    }

    return {
      startDate,
      validUntil,
      durationDays
    };
  }

  async initiateCheckout(
    user: UserProfile, 
    planId: string, 
    provider: PaymentProvider, 
    appBaseUrl: string
  ): Promise<PaymentInitiateResult & { record: PaymentRecord }> {
    const plan = this.getPlanById(planId);
    if (!plan) {
      throw new Error('پلانی هەڵبژێردراو بەردەست نییە یان ناچالاک کراوە.');
    }

    const db = getDb();
    if (!Array.isArray(db.paymentRecords)) {
      db.paymentRecords = [];
    }

    const adapter = this.getAdapter(provider);
    const orderId = `kr_${provider}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const callbackUrl = `${appBaseUrl}/api/payments/verify/${orderId}`;
    const cancelUrl = `${appBaseUrl}/api/payments/cancel/${orderId}`;

    const initiateRes = await adapter.initiatePayment({
      orderId,
      amountIqd: plan.priceIqd,
      description: `KURD RESET - ${plan.nameKu}`,
      callbackUrl,
      cancelUrl,
      userPhoneOrId: user.id
    });

    const record: PaymentRecord = {
      id: orderId,
      userId: user.id,
      provider,
      planId: plan.id,
      planType: 'one_time',
      amountIqd: plan.priceIqd,
      currency: 'IQD',
      status: 'pending',
      externalReferenceId: initiateRes.externalTransactionId,
      paymentUrl: initiateRes.paymentUrl,
      qrCodeData: initiateRes.qrCode,
      readableCode: initiateRes.readableCode || orderId,
      createdAt: new Date().toISOString(),
      errorMessage: initiateRes.isAwaitingMerchantCredentials 
        ? 'Awaiting merchant credentials' 
        : (!initiateRes.success ? initiateRes.messageKu : undefined),
      metadata: {
        planNameKu: plan.nameKu,
        isAwaitingMerchantCredentials: Boolean(initiateRes.isAwaitingMerchantCredentials)
      }
    };

    db.paymentRecords.unshift(record);
    saveDb();

    return {
      ...initiateRes,
      record
    };
  }

  async verifyAndActivatePayment(orderId: string, callingUserId?: string): Promise<{ success: boolean; record: PaymentRecord; user?: UserProfile; messageKu: string }> {
    const db = getDb();
    if (!Array.isArray(db.paymentRecords)) {
      db.paymentRecords = [];
    }

    const record = db.paymentRecords.find(r => r.id === orderId);
    if (!record) {
      throw new Error('تۆماری ئەم پارەدانە نەدۆزرایەوە.');
    }

    // Ownership check if called by user
    if (callingUserId && record.userId !== callingUserId) {
      throw new Error('دەسەڵاتی پشکنینی ئەم پارەدانەت نییە.');
    }

    // Idempotency: If already paid, do not double-process
    if (record.status === 'paid') {
      const user = db.users[record.userId];
      return {
        success: true,
        record,
        user,
        messageKu: 'ئەم پارەدانە پێشتر بە سەرکەوتوویی پشتڕاستکراوەتەوە.'
      };
    }

    if (record.provider === 'manual') {
      return {
        success: false,
        record,
        messageKu: 'ئەم تۆمارە بە شێوازی دەستی هێشتا وەک پارەدراو پشتڕاست نەکراوەتەوە.'
      };
    }

    const adapter = this.getAdapter(record.provider);
    if (!adapter.isConfigured()) {
      return {
        success: false,
        record,
        messageKu: 'دەروازەی پارەدان هێشتا کلیلە بازرگانییەکانی فەرمی وەرنەگرتووە. تکایە چاوەڕوانی چالاککردنی دەروازەکە بە.'
      };
    }

    const verifyResult = await adapter.verifyPayment(record.externalReferenceId || record.id, record.amountIqd);

    if (verifyResult.success && verifyResult.status === 'paid') {
      // Strictly verify amount matches plan
      if (verifyResult.amountIqd < record.amountIqd) {
        record.status = 'failed';
        record.errorMessage = `Amount mismatch: expected ${record.amountIqd} IQD, received ${verifyResult.amountIqd} IQD`;
        saveDb();
        return {
          success: false,
          record,
          messageKu: 'بڕی پارەی دراو لەگەڵ نرخی ئەندامێتی یەکناگرێتەوە.'
        };
      }

      // Mark record as paid
      record.status = 'paid';
      record.paidAt = verifyResult.paidAt || new Date().toISOString();
      record.externalReferenceId = verifyResult.externalTransactionId || record.externalReferenceId;

      // Update User Payment State ONLY — access NEVER auto-activates before admin approval & manual duration
      const user = db.users[record.userId];
      if (user) {
        user.paymentStatus = 'paid';
        user.membership = {
          ...(user.membership || { tier: 'free' }),
          tier: user.applicationStatus === 'approved' ? user.membership.tier : 'free',
          subscriptionStatus: user.applicationStatus === 'approved' ? user.membership.subscriptionStatus : 'pending_approval',
          totalPaidIqd: (user.membership?.totalPaidIqd || 0) + record.amountIqd,
          subscriptionId: `sub_${record.userId}`,
          autoRenew: false
        };
        db.users[user.id] = user;

        if (!Array.isArray(db.subscriptions)) {
          db.subscriptions = [];
        }

        const existingSubIndex = db.subscriptions.findIndex(s => s.userId === user.id);
        const subData: Subscription = {
          id: `sub_${user.id}`,
          userId: user.id,
          tier: 'free',
          planId: record.planId,
          planType: 'one_time',
          provider: record.provider,
          status: 'pending_approval',
          durationDays: null,
          startDate: undefined,
          validUntil: undefined,
          lastPaymentRecordId: record.id,
          autoRenew: false
        };

        if (existingSubIndex >= 0) {
          db.subscriptions[existingSubIndex] = {
            ...db.subscriptions[existingSubIndex],
            lastPaymentRecordId: record.id,
            provider: record.provider,
            planType: 'one_time',
            autoRenew: false
          };
        } else {
          db.subscriptions.push(subData);
        }

        db.stats.totalRevenueIqd = (db.stats.totalRevenueIqd || 0) + record.amountIqd;

        db.auditLogs.unshift({
          id: `log_${Date.now()}`,
          actionKu: `پارەدانی یەکجارە لە ڕێگەی ${record.provider.toUpperCase()} پشتڕاستکرایەوە (${record.amountIqd.toLocaleString()} IQD) — چاوەڕوانی پەسەندکردن و ماوە لەلایەن سەرپەرشتیار`,
          adminUsername: 'سیستەمی پارەدان',
          targetKu: `${user.firstName} (${user.id})`,
          timestamp: new Date().toLocaleString('ckb-IQ')
        });

        saveDb();

        return {
          success: true,
          record,
          user,
          messageKu: 'پارەدانەکەت بە سەرکەوتوویی پشتڕاستکرایەوە. ئێستا لە چاوەڕوانی پەسەندکردن و دیاریکردنی ماوەی دەستگەیشتندایت لەلایەن سەرپەرشتیارەوە.'
        };
      }
    } else if (verifyResult.status === 'failed' || verifyResult.status === 'cancelled') {
      record.status = verifyResult.status;
      record.errorMessage = verifyResult.error || 'Payment declined by provider';
      saveDb();
      return {
        success: false,
        record,
        messageKu: 'پارەدانەکە سەرکەوتوو نەبوو یان لە لایەن بەکارهێنەرەوە هەڵوەشێنرایەوە.'
      };
    }

    return {
      success: false,
      record,
      messageKu: 'پارەدانەکە هێشتا تەواو نەکراوە.'
    };
  }

  approveMembershipWithDuration(
    userId: string,
    params: {
      action: 'approve' | 'extend' | 'suspend' | 'restore' | 'reject';
      startDate?: string;
      durationDays?: number;
      validUntil?: string;
      reason?: string;
      markPaidManual?: boolean;
      paymentNote?: string;
    },
    adminUsername: string
  ): { user: UserProfile; subscription?: Subscription } {
    const db = getDb();
    let user = db.users[userId];
    if (!user) {
      const found = Object.values(db.users).find(u => u.id === userId);
      if (found) user = found;
    }
    if (!user) {
      throw new Error('بەکارهێنەر یان داواکار نەدۆزرایەوە.');
    }

    if (!Array.isArray(db.subscriptions)) {
      db.subscriptions = [];
    }
    if (!Array.isArray(db.paymentRecords)) {
      db.paymentRecords = [];
    }

    const existingSubIdx = db.subscriptions.findIndex(s => s.userId === user.id);
    const existingSub = existingSubIdx >= 0 ? db.subscriptions[existingSubIdx] : undefined;
    const baghdadToday = getBaghdadDateStr();

    if (params.action === 'approve' || params.action === 'extend' || params.action === 'restore') {
      let verifiedPayment = db.paymentRecords.find(
        r =>
          r.userId === user.id &&
          r.status === 'paid' &&
          r.amountIqd === 10000 &&
          r.currency === 'IQD' &&
          r.planId === 'plan_onboarding_access' &&
          (r.provider === 'fib' || r.provider === 'fastpay' || r.provider === 'manual')
      );

      if (params.action === 'restore') {
        if (user.applicationStatus !== 'suspended' && existingSub?.status !== 'suspended') {
          throw new Error('چالاککردنەوە تەنها بۆ ئەو هەژمارانەیە کە دۆخیان ڕاگیراو (Suspended) بووە.');
        }
      }

      let finalStartDate: string;
      let finalValidUntil: string;
      let finalDurationDays: number;
      let extendFromDate: string | undefined;

      if (params.action === 'extend') {
        if (!existingSub) {
          throw new Error('ناتوانرێت ماوە درێژبکرێتەوە چونکە هیچ ئەندامێتییەکی پێشوو نییە.');
        }

        // Preserve historical startDate — never reset existing startDate to today
        finalStartDate = existingSub.startDate || (params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate.trim()) ? params.startDate.trim() : baghdadToday);

        const dayAfterExisting = existingSub.validUntil ? addDaysUtc(existingSub.validUntil, 1) : baghdadToday;
        const defaultExtendFrom = dayAfterExisting > baghdadToday ? dayAfterExisting : baghdadToday;
        extendFromDate =
          params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate.trim()) && params.startDate.trim() !== existingSub.startDate
            ? params.startDate.trim()
            : defaultExtendFrom;

        if (params.validUntil && /^\d{4}-\d{2}-\d{2}$/.test(params.validUntil.trim())) {
          finalValidUntil = params.validUntil.trim();
        } else if (params.durationDays !== undefined && Number.isFinite(Number(params.durationDays))) {
          const addedDays = Math.floor(Number(params.durationDays));
          if (addedDays <= 0 || addedDays > MAX_MEMBERSHIP_DURATION_DAYS) {
            throw new Error(`ژمارەی ڕۆژەکان دەبێت لە نێوان ١ تا ${MAX_MEMBERSHIP_DURATION_DAYS} ڕۆژ بێت.`);
          }
          finalValidUntil = addDaysUtc(extendFromDate, addedDays - 1);
        } else {
          throw new Error('پێویستە ژمارەی ڕۆژ یان بەرواری کۆتایی بەسەرچوون بە دەستی دیاری بکرێت.');
        }

        if (finalValidUntil < finalStartDate) {
          throw new Error('بەرواری کۆتایی ناتوانێت پێش بەرواری دەستپێک بێت.');
        }
        if (finalValidUntil < baghdadToday) {
          throw new Error('بەرواری کۆتایی درێژکراوە ناتوانێت لە ڕابردوودا بێت.');
        }

        finalDurationDays = diffDaysInclusive(finalStartDate, finalValidUntil);
        if (finalDurationDays < 1 || finalDurationDays > MAX_MEMBERSHIP_DURATION_DAYS) {
          throw new Error(`کۆی ماوەی ئەندامێتی دەبێت لە نێوان ١ تا ${MAX_MEMBERSHIP_DURATION_DAYS} ڕۆژ بێت.`);
        }
      } else {
        const calculated = this.calculateMembershipDates({
          startDate: params.startDate,
          durationDays: params.durationDays,
          validUntil: params.validUntil
        });
        if (calculated.validUntil < baghdadToday) {
          throw new Error('بەرواری کۆتایی ناتوانێت پێش بەرواری ئەمڕۆ بێت.');
        }
        finalStartDate = calculated.startDate;
        finalValidUntil = calculated.validUntil;
        finalDurationDays = calculated.durationDays;
      }

      const prevStart = existingSub?.startDate || '—';
      const prevEnd = existingSub?.validUntil || '—';

      let markedManualPaidNow = false;
      if (params.action === 'approve' && params.markPaidManual && !verifiedPayment) {
        const plan = this.getPlanById('plan_onboarding_access');
        const manualAmount = plan?.priceIqd || 10000;
        const noteText = (params.paymentNote || params.reason || '').trim();
        const manualRecord: PaymentRecord = {
          id: `kr_manual_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          userId: user.id,
          provider: 'manual',
          planId: 'plan_onboarding_access',
          planType: 'one_time',
          amountIqd: manualAmount,
          currency: 'IQD',
          status: 'paid',
          readableCode: noteText || 'MANUAL-OTHER',
          createdAt: new Date().toISOString(),
          paidAt: new Date().toISOString(),
          metadata: {
            paymentMethod: 'other_manual',
            note: noteText || 'پارەدان بە شێوازێکی تر (لەلایەن سەرپەرشتیارەوە پشتڕاستکرایەوە)',
            approvedBy: adminUsername
          }
        };
        db.paymentRecords.unshift(manualRecord);
        db.stats.totalRevenueIqd = (db.stats.totalRevenueIqd || 0) + manualAmount;
        verifiedPayment = manualRecord;
        markedManualPaidNow = true;
      }

      if (markedManualPaidNow || verifiedPayment) {
        user.paymentStatus = 'paid';
      }

      user.applicationStatus = 'approved';
      user.membership = {
        ...(user.membership || {}),
        tier: 'premium',
        startDate: finalStartDate,
        validUntil: finalValidUntil,
        durationDays: finalDurationDays,
        subscriptionStatus: 'active',
        subscriptionId: `sub_${user.id}`,
        totalPaidIqd: markedManualPaidNow
          ? (user.membership?.totalPaidIqd || 0) + (verifiedPayment?.amountIqd || 10000)
          : user.membership?.totalPaidIqd,
        autoRenew: false
      };

      const updatedSub: Subscription = {
        id: existingSub?.id || `sub_${user.id}`,
        userId: user.id,
        tier: 'premium',
        planId: 'plan_onboarding_access',
        planType: 'one_time',
        provider: verifiedPayment?.provider || 'admin',
        status: 'active',
        durationDays: finalDurationDays,
        startDate: finalStartDate,
        validUntil: finalValidUntil,
        approvedBy: adminUsername,
        approvedAt: new Date().toISOString(),
        lastPaymentRecordId: verifiedPayment?.id || existingSub?.lastPaymentRecordId,
        autoRenew: false
      };

      if (existingSubIdx >= 0) {
        db.subscriptions[existingSubIdx] = updatedSub;
      } else {
        db.subscriptions.push(updatedSub);
      }

      db.users[user.id] = user;
      db.stats.premiumMembers = Object.values(db.users).filter(u => u.membership?.tier === 'premium').length;

      const manualNoteSuffix = params.paymentNote?.trim() || params.reason?.trim();
      db.auditLogs.unshift({
        id: `log_dur_${Date.now()}`,
        actionKu: params.action === 'extend'
          ? `درێژکردنەوەی ماوەی ئەندامێتی (پێشوو: ${prevStart} تا ${prevEnd} → نوێ: ${finalStartDate} تا ${finalValidUntil} • کۆی ${finalDurationDays} ڕۆژ)`
          : params.action === 'restore'
          ? `چالاککردنەوەی ئەندامێتی ڕاگیراو (${finalStartDate} تا ${finalValidUntil} • ${finalDurationDays} ڕۆژ)`
          : markedManualPaidNow
          ? `پەسەندکردنی ئەندامێتی (بە شێوازێکی تر پارەی دا • ${finalStartDate} تا ${finalValidUntil} • ${finalDurationDays} ڕۆژ)${manualNoteSuffix ? ` [${manualNoteSuffix}]` : ''}`
          : `پەسەندکردنی ئەندامێتی و دیاریکردنی ماوە (${finalStartDate} تا ${finalValidUntil} • ${finalDurationDays} ڕۆژ)`,
        adminUsername,
        targetKu: `${user.firstName} (${user.phoneNumber || user.email || user.id})`,
        timestamp: new Date().toLocaleString('ckb-IQ')
      });

      saveDb();
      return { user, subscription: updatedSub };
    }

    if (params.action === 'suspend') {
      user.applicationStatus = 'suspended';
      user.membership = {
        ...(user.membership || {}),
        tier: 'free',
        subscriptionStatus: 'suspended',
        autoRenew: false
      };
      if (existingSubIdx >= 0) {
        db.subscriptions[existingSubIdx].status = 'suspended';
        db.subscriptions[existingSubIdx].tier = 'free';
      }
    } else if (params.action === 'reject') {
      user.applicationStatus = 'rejected';
      const paidRecords = db.paymentRecords.filter(
        r => r.userId === user.id && r.status === 'paid' && r.amountIqd === 10000 && r.currency === 'IQD' && r.planId === 'plan_onboarding_access'
      );
      if (user.paymentStatus === 'paid' || paidRecords.length > 0) {
        user.paymentStatus = 'refund_required';
        paidRecords.forEach(r => {
          r.status = 'refund_required';
          r.errorMessage = params.reason || 'Application rejected after payment; manual refund required';
        });
      }
      user.membership = {
        ...(user.membership || {}),
        tier: 'free',
        subscriptionStatus: 'cancelled',
        autoRenew: false
      };
      if (existingSubIdx >= 0) {
        db.subscriptions[existingSubIdx].status = 'cancelled';
        db.subscriptions[existingSubIdx].tier = 'free';
      }
    }

    db.users[user.id] = user;
    db.stats.premiumMembers = Object.values(db.users).filter(u => u.membership?.tier === 'premium').length;

    db.auditLogs.unshift({
      id: `log_app_${Date.now()}`,
      actionKu: `${params.action === 'suspend' ? 'ڕاگرتنی ئەندامێتی' : 'ڕەتکردنەوەی داواکاری'}${params.reason ? ` (${params.reason})` : ''}`,
      adminUsername,
      targetKu: `${user.firstName} (${user.phoneNumber || user.email || user.id})`,
      timestamp: new Date().toLocaleString('ckb-IQ')
    });

    saveDb();
    return {
      user,
      subscription: existingSubIdx >= 0 ? db.subscriptions[existingSubIdx] : undefined
    };
  }

  processRefundStatus(
    userId: string,
    action: 'mark_refund_required' | 'mark_refunded',
    adminUsername: string,
    refundReference?: string,
    reason?: string
  ): { user: UserProfile; paymentRecord?: PaymentRecord } {
    const db = getDb();
    let user = db.users[userId];
    if (!user) {
      const found = Object.values(db.users).find(u => u.id === userId);
      if (found) user = found;
    }
    if (!user) {
      throw new Error('داواکار نەدۆزرایەوە.');
    }

    if (!Array.isArray(db.paymentRecords)) db.paymentRecords = [];
    if (!Array.isArray(db.subscriptions)) db.subscriptions = [];

    let targetRecord: PaymentRecord | undefined;

    if (action === 'mark_refund_required') {
      targetRecord = db.paymentRecords.find(r => r.userId === user.id && r.status === 'paid');
      if (!targetRecord && user.paymentStatus !== 'paid') {
        throw new Error('هیچ پارەدانێکی پشتڕاستکراو نییە بۆ نیشانەکردنی گەڕاندنەوە.');
      }
      if (targetRecord) {
        targetRecord.status = 'refund_required';
        targetRecord.errorMessage = reason || 'Manual refund required';
      }
      user.paymentStatus = 'refund_required';
    } else {
      targetRecord = db.paymentRecords.find(r => r.userId === user.id && r.status === 'refund_required');
      if (!targetRecord && user.paymentStatus !== 'refund_required') {
        throw new Error('پێویستە دۆخی پارەدان لە قۆناغی refund_required بێت پێش تۆمارکردنی Refunded.');
      }
      if (targetRecord) {
        targetRecord.status = 'refunded';
        targetRecord.metadata = {
          ...(targetRecord.metadata || {}),
          refundedAt: new Date().toISOString(),
          refundedBy: adminUsername,
          ...(refundReference ? { refundReference: refundReference.trim() } : {}),
          ...(reason ? { refundReason: reason.trim() } : {})
        };
      }
      user.paymentStatus = 'refunded';
      user.membership = {
        ...(user.membership || {}),
        tier: 'free',
        subscriptionStatus: 'cancelled',
        autoRenew: false
      };
      const sub = db.subscriptions.find(s => s.userId === user.id);
      if (sub) {
        sub.status = 'cancelled';
        sub.tier = 'free';
      }
    }

    db.users[user.id] = user;
    db.stats.premiumMembers = Object.values(db.users).filter(u => u.membership?.tier === 'premium').length;

    db.auditLogs.unshift({
      id: `log_ref_${Date.now()}`,
      actionKu: action === 'mark_refunded'
        ? `تۆمارکردنی تەواوبوونی گەڕاندنەوەی پارە (Refunded)${refundReference ? ` • ژ.سەرچاوە: ${refundReference}` : ''}`
        : `دیاریکردنی پێویستی گەڕاندنەوەی پارە (Refund Required)${reason ? ` (${reason})` : ''}`,
      adminUsername,
      targetKu: `${user.firstName} (${user.phoneNumber || user.email || user.id})`,
      timestamp: new Date().toLocaleString('ckb-IQ')
    });

    saveDb();
    return { user, paymentRecord: targetRecord };
  }

  enforceUserMembershipValidity(user: UserProfile): { valid: boolean; reason?: 'unpaid' | 'pending' | 'rejected' | 'suspended' | 'expired' } {
    if (user.role === 'admin') {
      return { valid: true };
    }
    if (!user.onboardingCompleted) return { valid: false, reason: 'pending' };
    if (user.applicationStatus === 'rejected') return { valid: false, reason: 'rejected' };
    if (user.applicationStatus === 'suspended' || user.membership?.subscriptionStatus === 'suspended') {
      return { valid: false, reason: 'suspended' };
    }
    if (user.applicationStatus !== 'approved') return { valid: false, reason: 'pending' };

    const baghdadToday = getBaghdadDateStr();
    const startDate = user.membership?.startDate;
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) && startDate > baghdadToday) {
      return { valid: false, reason: 'pending' };
    }

    const validUntil = user.membership?.validUntil;
    if (user.membership?.subscriptionStatus === 'expired' || (validUntil && /^\d{4}-\d{2}-\d{2}$/.test(validUntil) && validUntil < baghdadToday)) {
      const db = getDb();
      user.membership.tier = 'free';
      user.membership.subscriptionStatus = 'expired';
      const sub = (db.subscriptions || []).find(s => s.userId === user.id);
      if (sub && sub.status !== 'expired') {
        sub.status = 'expired';
        sub.tier = 'free';
        saveDb();
      }
      return { valid: false, reason: 'expired' };
    }

    return { valid: true };
  }

  getUserHistory(userId: string): PaymentRecord[] {
    const db = getDb();
    if (!Array.isArray(db.paymentRecords)) return [];
    return db.paymentRecords.filter(r => r.userId === userId);
  }

  getAllRecords(): PaymentRecord[] {
    const db = getDb();
    return db.paymentRecords || [];
  }

  getSubscriptions(): Subscription[] {
    const db = getDb();
    return (db.subscriptions || []).map(s => ({
      ...s,
      planType: 'one_time',
      autoRenew: false
    }));
  }

  updateSubscriptionStatus(
    userId: string,
    status: 'active' | 'suspended' | 'cancelled',
    adminUsername: string,
    durationInput?: DurationCalculationInput
  ): Subscription | undefined {
    const db = getDb();
    if (!Array.isArray(db.subscriptions)) return undefined;

    const sub = db.subscriptions.find(s => s.userId === userId);
    if (!sub) return undefined;

    if (status === 'active') {
      const targetUser = db.users[userId];

      if (durationInput && (durationInput.durationDays || durationInput.validUntil)) {
        const calc = this.calculateMembershipDates(durationInput);
        sub.startDate = calc.startDate;
        sub.validUntil = calc.validUntil;
        sub.durationDays = calc.durationDays;
      } else if (!sub.startDate || !sub.validUntil) {
        throw new Error('تکایە ماوەی ئەندامێتی بە ڕۆژ یان بەرواری کۆتایی دیاری بکە.');
      }

      sub.status = 'active';
      sub.tier = 'premium';
      sub.approvedBy = adminUsername;
      sub.approvedAt = new Date().toISOString();
      sub.autoRenew = false;

      if (targetUser) {
        targetUser.applicationStatus = 'approved';
        targetUser.membership = {
          ...(targetUser.membership || {}),
          tier: 'premium',
          startDate: sub.startDate,
          validUntil: sub.validUntil,
          durationDays: sub.durationDays ?? undefined,
          subscriptionStatus: 'active',
          autoRenew: false
        };
      }
    } else {
      sub.status = status;
      sub.tier = 'free';
      sub.autoRenew = false;
      const user = db.users[userId];
      if (user) {
        user.membership.tier = 'free';
        user.membership.subscriptionStatus = status;
        if (status === 'suspended') {
          user.applicationStatus = 'suspended';
        }
      }
    }

    db.auditLogs.unshift({
      id: `log_${Date.now()}`,
      actionKu: `گۆڕینی دۆخی ئەندامێتی بۆ: ${status}${sub.validUntil ? ` (تاکو ${sub.validUntil})` : ''}`,
      adminUsername,
      targetKu: userId,
      timestamp: new Date().toLocaleString('ckb-IQ')
    });

    saveDb();
    return sub;
  }
}

export const paymentService = new PaymentService();
