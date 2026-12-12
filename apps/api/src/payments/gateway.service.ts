import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';

export const hmacHex = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');
export function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a ?? '', 'utf8'), y = Buffer.from(b ?? '', 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

export interface GatewayOrder { provider: 'razorpay' | 'demo'; providerOrderId: string; keyId?: string }

/**
 * Razorpay when RAZORPAY_KEY_ID/SECRET are set. Otherwise a clearly labelled DEMO gateway, which is refused in production.
 * The Razorpay REST calls are written to Razorpay's documented API but have not been exercised against the live service
 * (no credentials in this environment). Signature verification is covered by tests.
 */
@Injectable()
export class GatewayService {
  get mode(): 'razorpay' | 'demo' { return process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? 'razorpay' : 'demo'; }
  get available(): boolean { return this.mode === 'razorpay' || process.env.NODE_ENV !== 'production'; }
  private get auth() { return 'Basic ' + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64'); }

  async createOrder(amountPaise: number, receipt: string): Promise<GatewayOrder> {
    if (!this.available) throw new ServiceUnavailableException('Online payments are not configured');
    if (this.mode === 'demo') return { provider: 'demo', providerOrderId: `demo_order_${randomUUID()}` };
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST', headers: { Authorization: this.auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt: receipt.slice(0, 40) }),
    });
    if (!res.ok) throw new ServiceUnavailableException('The payment provider could not start this payment. Please try again.');
    const j: any = await res.json();
    return { provider: 'razorpay', providerOrderId: j.id, keyId: process.env.RAZORPAY_KEY_ID };
  }

  /** Razorpay checkout signature: HMAC_SHA256(order_id|payment_id, key_secret). */
  verifyPayment(orderId: string, paymentId: string, signature: string): boolean {
    if (this.mode !== 'razorpay') return false;
    return safeEqualHex(hmacHex(process.env.RAZORPAY_KEY_SECRET!, `${orderId}|${paymentId}`), signature);
  }

  verifyWebhook(rawBody: Buffer | string, signature: string): boolean {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return false;
    return safeEqualHex(hmacHex(secret, rawBody), signature);
  }

  async refund(providerPaymentId: string, amountPaise: number, receipt: string): Promise<{ providerRefundId: string }> {
    if (this.mode === 'demo') return { providerRefundId: `demo_refund_${randomUUID()}` };
    const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(providerPaymentId)}/refund`, {
      method: 'POST', headers: { Authorization: this.auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: amountPaise, receipt: receipt.slice(0, 40) }),
    });
    if (!res.ok) throw new Error(`Refund request failed (${res.status})`);
    const j: any = await res.json();
    return { providerRefundId: j.id };
  }
}
