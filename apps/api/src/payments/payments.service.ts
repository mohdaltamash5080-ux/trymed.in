import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DbService } from '../db/db.service';
import { releaseStock } from '../orders/stock';
import { GatewayOrder, GatewayService } from './gateway.service';

@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Payments');
  private timer?: NodeJS.Timeout;
  constructor(private readonly db: DbService, readonly gateway: GatewayService) {}

  onModuleInit() { this.timer = setInterval(() => this.expireUnpaid().catch(() => {}), 60_000); this.timer.unref(); }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  config() { return { mode: this.gateway.mode, demo: this.gateway.mode === 'demo', available: this.gateway.available, keyId: this.gateway.mode === 'razorpay' ? process.env.RAZORPAY_KEY_ID : null }; }

  /** Creates the provider order and a payments row. Called after the order transaction has committed. */
  async startPayment(orderId: string, amountPaise: number, receipt: string): Promise<GatewayOrder & { amountPaise: number }> {
    const g = await this.gateway.createOrder(amountPaise, receipt);
    await this.db.query(`INSERT INTO payments (order_id, provider, provider_order_id, amount_paise) VALUES ($1,$2,$3,$4)`, [orderId, g.provider, g.providerOrderId, amountPaise]);
    return { ...g, amountPaise };
  }

  /** Unpaid online orders hold stock only briefly: after expiry the reservation is released and the order cancelled. */
  async expireUnpaid() {
    const due = await this.db.query(`SELECT id FROM orders WHERE status='awaiting_payment' AND payment_expires_at < now()`);
    for (const { id } of due) {
      await this.db.tx(async (c) => {
        const o = (await c.query(`SELECT status FROM orders WHERE id=$1 FOR UPDATE`, [id])).rows[0];
        if (o?.status !== 'awaiting_payment') return;
        await releaseStock(c, id, null, false);
        await c.query(`UPDATE orders SET status='cancelled', payment_status='failed', cancel_reason='Payment was not completed in time' WHERE id=$1`, [id]);
        await c.query(`UPDATE payments SET status='failed', failure_reason='expired' WHERE order_id=$1 AND status='created'`, [id]);
        await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'cancelled','Payment was not completed in time')`, [id]);
      });
    }
  }

  async expireNow(orderId: string) {
    await this.db.query(`UPDATE orders SET payment_expires_at = now() - interval '1 second' WHERE id=$1 AND status='awaiting_payment'`, [orderId]);
    await this.expireUnpaid();
  }

  /** Idempotent. If the order was already cancelled/expired when the money arrives, the payment is refunded automatically. */
  async markPaid(orderId: string, providerOrderId: string, providerPaymentId: string, method: string | null, amountPaise?: number) {
    const refundId = await this.db.tx(async (c) => {
      const o = (await c.query(`SELECT * FROM orders WHERE id=$1 FOR UPDATE`, [orderId])).rows[0];
      const p = (await c.query(`SELECT * FROM payments WHERE order_id=$1 AND provider_order_id=$2 FOR UPDATE`, [orderId, providerOrderId])).rows[0];
      if (!o || !p) throw new NotFoundException('Payment not found');
      if (amountPaise !== undefined && amountPaise !== p.amount_paise) { this.log.error(`Amount mismatch on order ${o.order_number}`); throw new BadRequestException('Payment amount does not match the order'); }
      if (p.status === 'paid') return null;
      await c.query(`UPDATE payments SET status='paid', provider_payment_id=$2, method=$3, paid_at=now(), failure_reason=NULL WHERE id=$1`, [p.id, providerPaymentId, method]);
      if (o.status === 'awaiting_payment') {
        await c.query(`UPDATE orders SET status='placed', payment_status='paid', payment_expires_at=NULL WHERE id=$1`, [o.id]);
        await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'placed','Payment received. Order placed')`, [o.id]);
        return null;
      }
      // Order is no longer payable (expired or cancelled): give the money back.
      await c.query(`UPDATE orders SET payment_status='paid' WHERE id=$1`, [o.id]);
      return this.refundOrder(c, o.id, 'Payment received after the order was cancelled', null);
    });
    if (refundId) await this.dispatchRefund(refundId);
    return { ok: true };
  }

  async markFailed(orderId: string, providerOrderId: string, reason: string) {
    await this.db.query(`UPDATE payments SET status='failed', failure_reason=$3 WHERE order_id=$1 AND provider_order_id=$2 AND status='created'`, [orderId, providerOrderId, reason.slice(0, 200)]);
  }

  private async ownOrder(userId: string, orderId: string) {
    const o = await this.db.one<any>(`SELECT id, status, total_paise, order_number, payment_expires_at FROM orders WHERE id=$1 AND user_id=$2`, [orderId, userId]);
    if (!o) throw new NotFoundException();
    return o;
  }

  /** Razorpay checkout callback: only a correctly signed response marks an order paid. */
  async verify(userId: string, orderId: string, providerOrderId: string, paymentId: string, signature: string) {
    await this.ownOrder(userId, orderId);
    if (!this.gateway.verifyPayment(providerOrderId, paymentId, signature)) throw new BadRequestException('Payment could not be verified');
    return this.markPaid(orderId, providerOrderId, paymentId, 'razorpay');
  }

  /** DEMO gateway only (never in production). Lets testers pass or fail a payment without a payment provider. */
  async demoComplete(userId: string, orderId: string, outcome: 'success' | 'failure') {
    if (this.gateway.mode !== 'demo' || process.env.NODE_ENV === 'production') throw new ForbiddenException('Demo payments are not enabled');
    await this.ownOrder(userId, orderId);
    const p = await this.db.one<any>(`SELECT * FROM payments WHERE order_id=$1 AND provider='demo' AND status='created' ORDER BY created_at DESC LIMIT 1`, [orderId]);
    if (!p) throw new BadRequestException('No payment is waiting for this order');
    if (outcome === 'failure') { await this.markFailed(orderId, p.provider_order_id, 'Declined in demo gateway'); return { ok: false }; }
    return this.markPaid(orderId, p.provider_order_id, `demo_pay_${p.id.slice(0, 8)}`, 'demo', undefined);
  }

  async retry(userId: string, orderId: string) {
    const o = await this.ownOrder(userId, orderId);
    if (o.status !== 'awaiting_payment' || new Date(o.payment_expires_at) < new Date()) throw new BadRequestException('This order can no longer be paid. Place a new order.');
    await this.db.query(`UPDATE payments SET status='failed', failure_reason='superseded' WHERE order_id=$1 AND status='created'`, [orderId]);
    return this.startPayment(orderId, o.total_paise, o.order_number);
  }

  async webhook(raw: Buffer | string, signature: string, eventId: string) {
    if (!this.gateway.verifyWebhook(raw, signature)) throw new ForbiddenException('Invalid signature');
    const body = JSON.parse(raw.toString());
    if (eventId) { const ins = await this.db.query(`INSERT INTO processed_webhooks (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id`, [eventId]); if (!ins.length) return { ok: true, duplicate: true }; }
    const pay = body.payload?.payment?.entity;
    if (body.event === 'payment.captured' && pay) {
      const p = await this.db.one<any>(`SELECT order_id FROM payments WHERE provider='razorpay' AND provider_order_id=$1`, [pay.order_id]);
      if (p) await this.markPaid(p.order_id, pay.order_id, pay.id, pay.method ?? null, pay.amount);
    } else if (body.event === 'payment.failed' && pay) {
      const p = await this.db.one<any>(`SELECT order_id FROM payments WHERE provider='razorpay' AND provider_order_id=$1`, [pay.order_id]);
      if (p) await this.markFailed(p.order_id, pay.order_id, pay.error_description ?? 'failed');
    } else if (body.event === 'refund.processed') {
      const rf = body.payload?.refund?.entity;
      if (rf) await this.finishRefund(rf.id);
    }
    return { ok: true };
  }

  // ---------------- refunds ----------------
  /** Inside a transaction: records the refund and moves the order to "refund initiated". Returns the refund id to dispatch after commit. */
  async refundOrder(c: PoolClient, orderId: string, reason: string, actor: string | null): Promise<string | null> {
    const p = (await c.query(`SELECT * FROM payments WHERE order_id=$1 AND status='paid' LIMIT 1`, [orderId])).rows[0];
    if (!p) return null;
    const ins = await c.query(`INSERT INTO refunds (order_id, payment_id, amount_paise, reason, created_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`, [orderId, p.id, p.amount_paise, reason, actor]);
    if (!ins.rowCount) return null;
    await c.query(`UPDATE orders SET status='refund_initiated' WHERE id=$1`, [orderId]);
    await c.query(`INSERT INTO order_status_history (order_id, status, note, actor_user_id) VALUES ($1,'refund_initiated',$2,$3)`, [orderId, reason, actor]);
    return ins.rows[0].id;
  }

  /** Outside any transaction: asks the provider to refund. In demo mode an admin finishes it; with Razorpay the webhook does. */
  async dispatchRefund(refundId: string) {
    const r = await this.db.one<any>(`SELECT r.*, p.provider_payment_id, p.provider, o.order_number FROM refunds r JOIN payments p ON p.id=r.payment_id JOIN orders o ON o.id=r.order_id WHERE r.id=$1`, [refundId]);
    if (!r || r.provider_refund_id || r.provider === 'demo') return;
    try { const g = await this.gateway.refund(r.provider_payment_id, r.amount_paise, r.order_number); await this.db.query(`UPDATE refunds SET provider_refund_id=$2 WHERE id=$1`, [refundId, g.providerRefundId]); }
    catch (e: any) { this.log.error(`Refund dispatch failed for ${refundId}: ${e.message}. An admin can retry it.`); }
  }

  async finishRefund(providerRefundIdOrId: string) {
    await this.db.tx(async (c) => {
      const r = (await c.query(`SELECT * FROM refunds WHERE (provider_refund_id=$1 OR id::text=$1) AND status='initiated' FOR UPDATE`, [providerRefundIdOrId])).rows[0];
      if (!r) return;
      await c.query(`UPDATE refunds SET status='processed', processed_at=now() WHERE id=$1`, [r.id]);
      await c.query(`UPDATE orders SET status='refunded', payment_status='refunded' WHERE id=$1`, [r.order_id]);
      await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'refunded','Refund processed')`, [r.order_id]);
    });
  }
}
