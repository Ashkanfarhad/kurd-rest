import { PaymentProvider, PaymentStatus, PlanBillingCycle, MembershipPlan, PaymentRecord, Subscription } from '../../src/types/index.ts';

export interface PaymentInitiateParams {
  orderId: string;
  amountIqd: number;
  description: string;
  callbackUrl: string;
  cancelUrl: string;
  userPhoneOrId?: string;
  metadata?: Record<string, any>;
}

export interface PaymentInitiateResult {
  success: boolean;
  isAwaitingMerchantCredentials?: boolean;
  provider: PaymentProvider;
  orderId: string;
  externalTransactionId?: string;
  paymentUrl?: string;
  qrCode?: string;
  readableCode?: string;
  messageKu: string;
  expiresAt?: string;
  raw?: any;
}

export interface PaymentVerificationResult {
  success: boolean;
  status: PaymentStatus;
  amountIqd: number;
  externalTransactionId?: string;
  paidAt?: string;
  rawResponse?: any;
  error?: string;
}

export interface PaymentAdapter {
  readonly provider: PaymentProvider;
  isConfigured(): boolean;
  getConfigStatus(): { configured: boolean; mode: 'sandbox' | 'production' | 'unconfigured' };
  initiatePayment(params: PaymentInitiateParams): Promise<PaymentInitiateResult>;
  verifyPayment(externalIdOrOrderId: string, orderAmountIqd?: number): Promise<PaymentVerificationResult>;
}
