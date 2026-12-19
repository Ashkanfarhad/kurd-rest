import { PaymentAdapter, PaymentInitiateParams, PaymentInitiateResult, PaymentVerificationResult } from './types.ts';

export class FibPaymentAdapter implements PaymentAdapter {
  readonly provider = 'fib' as const;

  private getClientId(): string {
    return process.env.FIB_CLIENT_ID || '';
  }

  private getClientSecret(): string {
    return process.env.FIB_CLIENT_SECRET || '';
  }

  private getEnvironment(): 'sandbox' | 'production' {
    return (process.env.FIB_ENVIRONMENT?.toLowerCase() === 'production') ? 'production' : 'sandbox';
  }

  private getBaseUrl(): string {
    if (process.env.FIB_BASE_URL) return process.env.FIB_BASE_URL.replace(/\/$/, '');
    return this.getEnvironment() === 'production' 
      ? 'https://api.fib.iq' 
      : 'https://aps.fib.iq';
  }

  private getAuthUrl(): string {
    if (process.env.FIB_AUTH_URL) return process.env.FIB_AUTH_URL;
    return `${this.getBaseUrl()}/auth/realms/fib-online-shop/protocol/openid-connect/token`;
  }

  isConfigured(): boolean {
    const id = this.getClientId().trim();
    const secret = this.getClientSecret().trim();
    if (!id || !secret) return false;
    // Disallow default unconfigured placeholder values
    if (id.includes('your_') || id.includes('placeholder') || id === 'test' || secret.includes('your_')) {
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

  private async getAccessToken(): Promise<string> {
    const clientId = this.getClientId();
    const clientSecret = this.getClientSecret();

    const bodyParams = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret
    });

    const response = await fetch(this.getAuthUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: bodyParams.toString()
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`FIB OAuth2 authentication failed with status ${response.status}: ${errText}`);
    }

    const data = await response.json();
    if (!data.access_token) {
      throw new Error('FIB OAuth2 response did not return an access_token');
    }

    return data.access_token;
  }

  async initiatePayment(params: PaymentInitiateParams): Promise<PaymentInitiateResult> {
    // Check credentials guard first
    if (!this.isConfigured()) {
      return {
        success: false,
        isAwaitingMerchantCredentials: true,
        provider: 'fib',
        orderId: params.orderId,
        messageKu: 'دەروازەی پارەدانی بانکی یەکەمی عێراقی (FIB) لە چاوەڕوانی کلیلە فەرمییەکانی بازرگاندایە (Awaiting Merchant Credentials).'
      };
    }

    try {
      const token = await this.getAccessToken();
      const endpoint = `${this.getBaseUrl()}/protected/v1/payments`;

      const payload = {
        monetaryValue: {
          amount: params.amountIqd,
          currency: 'IQD'
        },
        statusCallbackUrl: params.callbackUrl,
        description: params.description || `KURD RESET Order ${params.orderId}`,
        expiresIn: 'PT20M'
      };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`FIB payment creation failed [${response.status}]: ${errText}`);
      }

      const data = await response.json();
      return {
        success: true,
        provider: 'fib',
        orderId: params.orderId,
        externalTransactionId: data.paymentId,
        paymentUrl: data.personalAppLink || data.businessAppLink || undefined,
        qrCode: data.qrCode || undefined,
        readableCode: data.readableCode || undefined,
        expiresAt: data.validUntil || undefined,
        messageKu: 'داواکاری پارەدان لە لایەن بانکی یەکەمی عێراقی (FIB) دروستکرا.',
        raw: data
      };
    } catch (err: any) {
      console.error('Error initiating FIB payment:', err);
      return {
        success: false,
        provider: 'fib',
        orderId: params.orderId,
        messageKu: `هەڵە لە پەیوەندی بە بانکی FIB: ${err.message || 'نەتوانرا پەیوەندی ببەسترێت'}`
      };
    }
  }

  async verifyPayment(externalIdOrOrderId: string, orderAmountIqd?: number): Promise<PaymentVerificationResult> {
    if (!this.isConfigured()) {
      return {
        success: false,
        status: 'pending',
        amountIqd: 0,
        error: 'FIB credentials are not configured'
      };
    }

    try {
      const token = await this.getAccessToken();
      const endpoint = `${this.getBaseUrl()}/protected/v1/payments/${externalIdOrOrderId}/status`;

      const response = await fetch(endpoint, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        const errText = await response.text();
        return {
          success: false,
          status: 'pending',
          amountIqd: 0,
          error: `FIB status verification error: ${errText}`
        };
      }

      const data = await response.json();
      const statusRaw = (data.status || '').toUpperCase();

      let mappedStatus: 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled' = 'pending';
      if (statusRaw === 'PAID') {
        mappedStatus = 'paid';
      } else if (statusRaw === 'DECLINED' || statusRaw === 'FAILED') {
        mappedStatus = 'failed';
      } else if (statusRaw === 'EXPIRED') {
        mappedStatus = 'expired';
      } else if (statusRaw === 'CANCELLED') {
        mappedStatus = 'cancelled';
      }

      const verifiedAmount = data.monetaryValue?.amount || data.amount || orderAmountIqd || 0;
      const currency = data.monetaryValue?.currency || 'IQD';

      if (currency !== 'IQD') {
        return {
          success: false,
          status: 'failed',
          amountIqd: verifiedAmount,
          error: `Currency mismatch: expected IQD, received ${currency}`
        };
      }

      return {
        success: mappedStatus === 'paid',
        status: mappedStatus,
        amountIqd: verifiedAmount,
        externalTransactionId: data.paymentId || externalIdOrOrderId,
        paidAt: data.paidAt || (mappedStatus === 'paid' ? new Date().toISOString() : undefined),
        rawResponse: data
      };
    } catch (err: any) {
      console.error('FIB verifyPayment error:', err);
      return {
        success: false,
        status: 'pending',
        amountIqd: 0,
        error: err.message
      };
    }
  }
}

export const fibAdapter = new FibPaymentAdapter();
