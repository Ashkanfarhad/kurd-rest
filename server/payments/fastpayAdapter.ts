import { PaymentAdapter, PaymentInitiateParams, PaymentInitiateResult, PaymentVerificationResult } from './types.ts';

export class FastPayPaymentAdapter implements PaymentAdapter {
  readonly provider = 'fastpay' as const;

  private getMerchantMobileNo(): string {
    return process.env.FASTPAY_MERCHANT_MOBILE_NO || '';
  }

  private getStorePassword(): string {
    return process.env.FASTPAY_STORE_PASSWORD || '';
  }

  private getEnvironment(): 'sandbox' | 'production' {
    return (process.env.FASTPAY_ENVIRONMENT?.toLowerCase() === 'production') ? 'production' : 'sandbox';
  }

  private getBaseUrl(): string {
    if (process.env.FASTPAY_BASE_URL) return process.env.FASTPAY_BASE_URL.replace(/\/$/, '');
    return this.getEnvironment() === 'production'
      ? 'https://apigw-merchant.fast-pay.iq'
      : 'https://staging-apigw-merchant.fast-pay.iq';
  }

  isConfigured(): boolean {
    const mobile = this.getMerchantMobileNo().trim();
    const pass = this.getStorePassword().trim();
    if (!mobile || !pass) return false;
    if (mobile.includes('your_') || pass.includes('your_') || mobile === 'test') {
      return false;
    }
    return true;
  }

  getConfigStatus(): { configured: boolean; mode: 'sandbox' | 'production' | 'unconfigured' } {
    if (!this.isConfigured()) {
      return { configured: false, mode: 'unconfigured' };
    }
    return { configured: true, mode: this.getEnvironment() };
  }

  async initiatePayment(params: PaymentInitiateParams): Promise<PaymentInitiateResult> {
    if (!this.isConfigured()) {
      return {
        success: false,
        isAwaitingMerchantCredentials: true,
        provider: 'fastpay',
        orderId: params.orderId,
        messageKu: 'دەروازەی پارەدانی فاستپەی عێراق (FastPay) لە چاوەڕوانی زانیارییە بازرگانییەکانە (Awaiting Merchant Credentials).'
      };
    }

    try {
      const endpoint = `${this.getBaseUrl()}/api/v1/public/pgw/payment/initiation`;
      const payload = {
        merchant_mobile_no: this.getMerchantMobileNo(),
        store_password: this.getStorePassword(),
        order_id: params.orderId,
        bill_amount: params.amountIqd,
        currency: 'IQD',
        cart: JSON.stringify([
          {
            name: params.description || 'KURD RESET Membership',
            qty: 1,
            unit_price: params.amountIqd,
            sub_total: params.amountIqd
          }
        ]),
        success_url: params.callbackUrl,
        cancel_url: params.cancelUrl,
        ipn_url: params.callbackUrl
      };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`FastPay initiation error [${response.status}]: ${errText}`);
      }

      const data = await response.json();
      const redirectUrl = data.data?.redirect_url || data.redirect_url;
      const token = data.data?.token || data.token;

      if (!redirectUrl && !token) {
        throw new Error(data.messages?.[0] || 'FastPay did not return a payment redirect URL');
      }

      return {
        success: true,
        provider: 'fastpay',
        orderId: params.orderId,
        externalTransactionId: token,
        paymentUrl: redirectUrl,
        readableCode: params.orderId,
        messageKu: 'داواکاری پارەدان لە لایەن فاستپەی (FastPay) دروستکرا.',
        raw: data
      };
    } catch (err: any) {
      console.error('Error initiating FastPay payment:', err);
      return {
        success: false,
        provider: 'fastpay',
        orderId: params.orderId,
        messageKu: `هەڵە لە پەیوەندی بە فاستپەی: ${err.message || 'نەتوانرا پەیوەندی ببەسترێت'}`
      };
    }
  }

  async verifyPayment(orderId: string, orderAmountIqd?: number): Promise<PaymentVerificationResult> {
    if (!this.isConfigured()) {
      return {
        success: false,
        status: 'pending',
        amountIqd: 0,
        error: 'FastPay credentials are not configured'
      };
    }

    try {
      const endpoint = `${this.getBaseUrl()}/api/v1/public/pgw/payment/validation`;
      const payload = {
        merchant_mobile_no: this.getMerchantMobileNo(),
        store_password: this.getStorePassword(),
        order_id: orderId
      };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errText = await response.text();
        return {
          success: false,
          status: 'pending',
          amountIqd: 0,
          error: `FastPay verification error: ${errText}`
        };
      }

      const resData = await response.json();
      const txData = resData.data || resData;
      const statusRaw = String(txData.status || '').toLowerCase();

      let mappedStatus: 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled' = 'pending';
      if (statusRaw === 'success' || statusRaw === 'paid') {
        mappedStatus = 'paid';
      } else if (statusRaw === 'cancelled' || statusRaw === 'canceled') {
        mappedStatus = 'cancelled';
      } else if (statusRaw === 'failed' || statusRaw === 'declined') {
        mappedStatus = 'failed';
      }

      const verifiedAmount = Number(txData.received_amount || txData.amount || orderAmountIqd || 0);
      const currency = txData.currency || 'IQD';

      if (currency !== 'IQD') {
        return {
          success: false,
          status: 'failed',
          amountIqd: verifiedAmount,
          error: `FastPay currency mismatch: expected IQD, received ${currency}`
        };
      }

      return {
        success: mappedStatus === 'paid',
        status: mappedStatus,
        amountIqd: verifiedAmount,
        externalTransactionId: txData.transaction_id || txData.order_id || orderId,
        paidAt: txData.at || (mappedStatus === 'paid' ? new Date().toISOString() : undefined),
        rawResponse: resData
      };
    } catch (err: any) {
      console.error('FastPay verifyPayment error:', err);
      return {
        success: false,
        status: 'pending',
        amountIqd: 0,
        error: err.message
      };
    }
  }
}

export const fastpayAdapter = new FastPayPaymentAdapter();
