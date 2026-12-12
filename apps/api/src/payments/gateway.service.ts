import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto';

export const hmacHex = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');
export const hmacBase64 = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('base64');
export function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a ?? '', 'utf8'), y = Buffer.from(b ?? '', 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

export interface GatewayOrder { provider: 'cashfree' | 'demo'; providerOrderId: string; paymentSessionId?: string }
export interface ProviderPayment { cfPaymentId: string; status: 'SUCCESS' | 'FAILED' | 'PENDING' | string; amountPaise: number; method: string | null }

const API_VERSION = '2023-08-01';

/**
 * Cashfree Payments when CASHFREE_APP_ID and CASHFREE_SECRET_KEY are set. Otherwise a clearly labelled DEMO gateway, refused in production.
 * CASHFREE_ENV picks the sandbox (test money, the default) or production; real money only moves when it is exactly "production".
 * Written to Cashfree's documented API (orders, payments for an order, refunds, signed webhooks); signatures are covered by tests,
 * the REST calls have only been exercised against a fake server.
 */
@Injectable()
export class GatewayService {
  get mode(): 'cashfree' | 'demo' { return process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY ? 'cashfree' : 'demo'; }
  get available(): boolean { return this.mode === 'cashfree' || process.env.NODE_ENV !== 'production'; }
  get env(): 'sandbox' | 'production' { return process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox'; }
  private get base() { return this.env === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg'; }
  private get headers() { return { 'x-client-id': process.env.CASHFREE_APP_ID!, 'x-client-secret': process.env.CASHFREE_SECRET_KEY!, 'x-api-version': API_VERSION, 'Content-Type': 'application/json' }; }

  /** `phone` is the customer's 10-digit mobile; Cashfree requires one. The return URL is where Cashfree sends the customer after paying. */
  async createOrder(amountPaise: number, receipt: string, customer: { id: string; phone: string }, returnUrl: string): Promise<GatewayOrder> {
    if (!this.available) throw new ServiceUnavailableException('Online payments are not configured');
    if (this.mode === 'demo') return { provider: 'demo', providerOrderId: `demo_order_${randomUUID()}` };
    if (!/^[6-9]\d{9}$/.test(customer.phone)) throw new BadRequestException({ code: 'PHONE_REQUIRED', message: 'Enter a valid 10-digit mobile number to pay online' });
    const providerOrderId = `${receipt.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 36)}_${randomBytes(4).toString('hex')}`;
    const res = await fetch(`${this.base}/orders`, {
      method: 'POST', headers: this.headers,
      body: JSON.stringify({
        order_id: providerOrderId, order_amount: Number((amountPaise / 100).toFixed(2)), order_currency: 'INR',
        customer_details: { customer_id: customer.id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 50), customer_phone: customer.phone },
        order_meta: { return_url: returnUrl },
      }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    const j: any = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok || !j.payment_session_id) throw new ServiceUnavailableException('The payment provider could not start this payment. Please try again.');
    return { provider: 'cashfree', providerOrderId, paymentSessionId: j.payment_session_id };
  }

  /** Asks Cashfree what happened to an order. This, not the browser, decides whether it was paid. */
  async fetchPayments(providerOrderId: string): Promise<ProviderPayment[]> {
    const res = await fetch(`${this.base}/orders/${encodeURIComponent(providerOrderId)}/payments`, { headers: this.headers, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!res || !res.ok) throw new ServiceUnavailableException('We could not check the payment right now. Please try again in a moment.');
    const j: any = await res.json().catch(() => []);
    return (Array.isArray(j) ? j : []).map((p: any) => ({ cfPaymentId: String(p.cf_payment_id), status: String(p.payment_status), amountPaise: Math.round(Number(p.payment_amount) * 100), method: p.payment_group ?? null }));
  }

  /** Cashfree webhook signature: base64( HMAC_SHA256( timestamp + rawBody, client secret ) ). */
  verifyWebhook(rawBody: Buffer | string, signature: string, timestamp: string): boolean {
    const secret = process.env.CASHFREE_SECRET_KEY;
    if (!secret || !signature || !timestamp) return false;
    return safeEqualHex(hmacBase64(secret, timestamp + rawBody.toString()), signature);
  }

  async refund(providerOrderId: string, refundId: string, amountPaise: number, note: string): Promise<{ providerRefundId: string; success: boolean }> {
    if (this.mode === 'demo') return { providerRefundId: `demo_refund_${randomUUID()}`, success: false };
    const res = await fetch(`${this.base}/orders/${encodeURIComponent(providerOrderId)}/refunds`, {
      method: 'POST', headers: this.headers,
      body: JSON.stringify({ refund_id: refundId, refund_amount: Number((amountPaise / 100).toFixed(2)), refund_note: note.slice(0, 100), refund_speed: 'STANDARD' }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Refund request failed (${res.status})`);
    const j: any = await res.json().catch(() => ({}));
    return { providerRefundId: refundId, success: j.refund_status === 'SUCCESS' };
  }
}
