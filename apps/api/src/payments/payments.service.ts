import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DbService } from '../db/db.service';
import { releaseStock } from '../orders/stock';
import { GatewayOrder, GatewayService } from './gateway.service';
import { DispatchService } from '../common/dispatch';

@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Payments');
  private timer?: NodeJS.Timeout;
  constructor(private readonly db: DbService, readonly gateway: GatewayService, private readonly dispatch: DispatchService) {}

  onModuleInit() { this.timer = setInterval(() => this.expireUnpaid().catch(() => {}), 60_000); this.timer.unref(); }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  config() { return { mode: this.gateway.mode, demo: this.gateway.mode === 'demo', available: this.gateway.available, env: this.gateway.env }; }

  /** Creates the provider order and a payments row. Called after the order transaction has committed.
   *  Cashfree needs the customer's mobile: the account's own, or one typed on the payment page (`phone`). Without one, throws PHONE_REQUIRED. */
  async startPayment(orderId: string, amountPaise: number, receipt: string, phone?: string): Promise<GatewayOrder & { amountPaise: number }> {
    const u = await this.db.one<any>(`SELECT u.id, u.mobile FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=$1`, [orderId]);
    const digits = (phone ?? u?.mobile ?? '').replace(/\D/g, '').slice(-10);
    const origin = (process.env.WEB_ORIGIN || 'http://localhost:3000').replace(/\/+$/, '');
    const g = await this.gateway.createOrder(amountPaise, receipt, { id: u?.id ?? orderId, phone: digits }, `${origin}/orders/${orderId}/pay?cf=1`);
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
    let placed: { pharmacyId: string; number: string; rx: boolean } | null = null;
    const refundId = await this.db.tx(async (c) => {
      const o = (await c.query(`SELECT * FROM orders WHERE id=$1 FOR UPDATE`, [orderId])).rows[0];
      const p = (await c.query(`SELECT * FROM payments WHERE order_id=$1 AND provider_order_id=$2 FOR UPDATE`, [orderId, providerOrderId])).rows[0];
      if (!o || !p) throw new NotFoundException('Payment not found');
      if (amountPaise !== undefined && amountPaise !== p.amount_paise) { this.log.error(`Amount mismatch on order ${o.order_number}`); throw new BadRequestException('Payment amount does not match the order'); }
      if (p.status === 'paid') return null;
      await c.query(`UPDATE payments SET status='paid', provider_payment_id=$2, method=$3, paid_at=now(), failure_reason=NULL WHERE id=$1`, [p.id, providerPaymentId, method]);
      if (o.status === 'awaiting_payment') {
        // An order with a prescription that is not yet verified waits for the pharmacist's check; it is dispatched only after approval.
        const rxPending = !!o.prescription_id && !o.quotation_id && !!(await c.query(`SELECT 1 FROM prescriptions WHERE id=$1 AND status<>'approved'`, [o.prescription_id])).rows[0];
        const next = rxPending ? 'prescription_review' : 'placed';
        await c.query(`UPDATE orders SET status=$2::text::order_status, payment_status='paid', payment_expires_at=NULL WHERE id=$1`, [o.id, next]);
        await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,$2::text::order_status,$3)`, [o.id, next, rxPending ? 'Payment received. A registered pharmacist is checking your prescription' : 'Payment received. Order placed']);
        placed = { pharmacyId: o.pharmacy_id, number: o.order_number, rx: rxPending };
        return null;
      }
      // Order is no longer payable (expired or cancelled): give the money back.
      await c.query(`UPDATE orders SET payment_status='paid' WHERE id=$1`, [o.id]);
      return this.refundOrder(c, o.id, 'Payment received after the order was cancelled', null);
    });
    if (refundId) await this.dispatchRefund(refundId);
    if (placed) await this.dispatch.notifyPharmacy((placed as any).pharmacyId, orderId, (placed as any).number, (placed as any).rx).catch(() => {});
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

  /** Called when the customer comes back from Cashfree. We ask Cashfree directly what happened; the browser's word is never trusted. */
  async verify(userId: string, orderId: string): Promise<{ status: 'paid' | 'pending' | 'failed' }> {
    await this.ownOrder(userId, orderId);
    const p = await this.db.one<any>(`SELECT * FROM payments WHERE order_id=$1 AND provider='cashfree' ORDER BY created_at DESC LIMIT 1`, [orderId]);
    if (!p) throw new BadRequestException('No payment was started for this order');
    if (p.status === 'paid') return { status: 'paid' };
    const list = await this.gateway.fetchPayments(p.provider_order_id);
    const ok = list.find((x) => x.status === 'SUCCESS');
    if (ok) { await this.markPaid(orderId, p.provider_order_id, ok.cfPaymentId, ok.method, ok.amountPaise); return { status: 'paid' }; }
    return { status: list.length > 0 && list.every((x) => x.status === 'FAILED') ? 'failed' : 'pending' };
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

  async retry(userId: string, orderId: string, phone?: string) {
    const o = await this.ownOrder(userId, orderId);
    if (o.status !== 'awaiting_payment' || new Date(o.payment_expires_at) < new Date()) throw new BadRequestException('This order can no longer be paid. Place a new order.');
    await this.db.query(`UPDATE payments SET status='failed', failure_reason='superseded' WHERE order_id=$1 AND status='created'`, [orderId]);
    return this.startPayment(orderId, o.total_paise, o.order_number, phone);
  }

  /** Cashfree webhooks: signed with the client secret. Payment success marks the order paid (idempotent); refund status finishes refunds. */
  async webhook(raw: Buffer | string, signature: string, timestamp: string) {
    if (!this.gateway.verifyWebhook(raw, signature, timestamp)) throw new ForbiddenException('Invalid signature');
    const body = JSON.parse(raw.toString());
    const pay = body.data?.payment, ord = body.data?.order, rf = body.data?.refund;
    // One event is recorded once, so duplicate deliveries do nothing.
    const eventId = `cf:${body.type}:${pay?.cf_payment_id ?? rf?.cf_refund_id ?? ord?.order_id}:${pay?.payment_status ?? rf?.refund_status ?? ''}`;
    const ins = await this.db.query(`INSERT INTO processed_webhooks (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id`, [eventId]);
    if (!ins.length) return { ok: true, duplicate: true };
    if (body.type === 'PAYMENT_SUCCESS_WEBHOOK' && pay?.payment_status === 'SUCCESS' && ord?.order_id) {
      const p = await this.db.one<any>(`SELECT order_id FROM payments WHERE provider='cashfree' AND provider_order_id=$1`, [ord.order_id]);
      if (p) await this.markPaid(p.order_id, ord.order_id, String(pay.cf_payment_id), pay.payment_group ?? null, Math.round(Number(pay.payment_amount) * 100));
    } else if (body.type === 'REFUND_STATUS_WEBHOOK' && rf?.refund_id) {
      if (rf.refund_status === 'SUCCESS') await this.finishRefund(rf.refund_id);
      else if (rf.refund_status === 'CANCELLED') this.log.error(`Cashfree cancelled refund ${rf.refund_id}. An admin should look into it.`);
    }
    // Failed attempts are not recorded: the customer can try again on the same Cashfree order, and unpaid orders expire on their own.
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

  /** Outside any transaction: asks the provider to refund. In demo mode an admin finishes it; with Cashfree the refund webhook does. */
  async dispatchRefund(refundId: string) {
    const r = await this.db.one<any>(`SELECT r.*, p.provider_order_id, p.provider, o.order_number FROM refunds r JOIN payments p ON p.id=r.payment_id JOIN orders o ON o.id=r.order_id WHERE r.id=$1`, [refundId]);
    if (!r || r.provider_refund_id || r.provider === 'demo') return;
    try {
      const g = await this.gateway.refund(r.provider_order_id, `rf_${refundId}`, r.amount_paise, `Refund for order ${r.order_number}`);
      await this.db.query(`UPDATE refunds SET provider_refund_id=$2 WHERE id=$1`, [refundId, g.providerRefundId]);
      if (g.success) await this.finishRefund(g.providerRefundId);
    }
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
