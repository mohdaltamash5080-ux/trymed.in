import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { SettingsService } from '../settings/settings.service';

const TZ = `'Asia/Kolkata'`;

@Injectable()
export class AdminOpsService {
  constructor(private readonly db: DbService, private readonly settings: SettingsService) {}

  /** Real aggregates only: every figure comes from orders, payments, refunds and tickets in this database. */
  async analytics(days: number) {
    const since = `(date_trunc('day', now() AT TIME ZONE ${TZ}) - ($1::int - 1) * interval '1 day') AT TIME ZONE ${TZ}`;
    const [totals, byDay, byStatus, topPharm, topMeds, ops] = await Promise.all([
      this.db.one<any>(`SELECT count(*)::int AS orders,
          count(*) FILTER (WHERE status='delivered')::int AS delivered,
          count(*) FILTER (WHERE status IN ('cancelled','refund_initiated','refunded','delivery_failed'))::int AS "cancelledOrFailed",
          COALESCE(sum(total_paise) FILTER (WHERE status='delivered'),0)::bigint AS "deliveredValuePaise",
          COALESCE(sum(platform_fee_paise + delivery_fee_paise) FILTER (WHERE status='delivered'),0)::bigint AS "feesPaise",
          count(*) FILTER (WHERE payment_method='online')::int AS online, count(*) FILTER (WHERE payment_method='cod')::int AS cod,
          round(avg(extract(epoch FROM (delivered_at - created_at))/60) FILTER (WHERE status='delivered'))::int AS "avgDeliveryMinutes"
        FROM orders WHERE status <> 'awaiting_payment' AND created_at >= ${since}`, [days]),
      this.db.query(`SELECT to_char(d::date,'YYYY-MM-DD') AS day, count(o.id)::int AS orders, COALESCE(sum(o.total_paise) FILTER (WHERE o.status='delivered'),0)::bigint AS "deliveredValuePaise"
        FROM generate_series((now() AT TIME ZONE ${TZ})::date - ($1::int - 1), (now() AT TIME ZONE ${TZ})::date, interval '1 day') d
        LEFT JOIN orders o ON (o.created_at AT TIME ZONE ${TZ})::date = d::date AND o.status <> 'awaiting_payment' GROUP BY d ORDER BY d`, [days]),
      this.db.query(`SELECT status, count(*)::int AS count FROM orders WHERE created_at >= ${since} GROUP BY status ORDER BY count DESC`, [days]),
      this.db.query(`SELECT p.name, count(*)::int AS orders, COALESCE(sum(o.items_total_paise),0)::bigint AS "itemsValuePaise" FROM orders o JOIN pharmacies p ON p.id=o.pharmacy_id
        WHERE o.status='delivered' AND o.created_at >= ${since} GROUP BY p.name ORDER BY orders DESC, p.name LIMIT 5`, [days]),
      // Counts of products only (no customer or prescription detail).
      this.db.query(`SELECT i.name, sum(i.quantity)::int AS units FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.status='delivered' AND o.created_at >= ${since} GROUP BY i.name ORDER BY units DESC, i.name LIMIT 5`, [days]),
      this.db.one<any>(`SELECT
          (SELECT count(*)::int FROM pharmacies WHERE verification_status IN ('submitted','under_verification','additional_documents_required')) AS "pharmaciesAwaitingReview",
          (SELECT count(*)::int FROM delivery_partners WHERE status IN ('submitted','under_verification')) AS "partnersAwaitingReview",
          (SELECT count(*)::int FROM refunds WHERE status='initiated') AS "refundsPending",
          (SELECT count(*)::int FROM support_tickets WHERE status IN ('open','in_progress')) AS "openTickets",
          (SELECT count(*)::int FROM delivery_partners WHERE is_online AND status='approved') AS "partnersOnline",
          (SELECT count(*)::int FROM orders WHERE status IN ('placed','pharmacy_confirmed','packing','ready_for_pickup','delivery_assigned','picked_up','out_for_delivery')) AS "ordersInProgress",
          (SELECT count(*)::int FROM orders WHERE status='ready_for_pickup' AND delivery_mode='trymed' AND NOT EXISTS (SELECT 1 FROM delivery_assignments a WHERE a.order_id=orders.id AND a.status IN ('accepted','picked_up','out_for_delivery','delivered'))) AS "awaitingPartner"`),
    ]);
    return { days, totals, byDay, byStatus, topPharmacies: topPharm, topProducts: topMeds, operations: ops, demoData: (await this.db.one<any>(`SELECT bool_or(is_demo) AS d FROM pharmacies`))?.d ?? false };
  }

  // ---------- settlements ----------
  private eligible = `o.status='delivered' AND o.settlement_id IS NULL AND o.delivered_at < ($2::date + 1)`;

  async unsettled(until: string) {
    const s = await this.settings.get();
    const rows = await this.db.query(`SELECT p.id AS "pharmacyId", p.name, count(*)::int AS "orderCount", sum(o.items_total_paise)::bigint AS "grossPaise",
        COALESCE(sum(o.items_total_paise) FILTER (WHERE o.payment_method='cod'),0)::bigint AS "codPaise", p.commission_bps AS "overrideBps",
        count(*) FILTER (WHERE o.delivery_mode='store')::int AS "storeOrderCount",
        COALESCE(sum(o.delivery_fee_paise) FILTER (WHERE o.delivery_mode='store'),0)::bigint AS "storeDeliveryFeePaise",
        COALESCE(sum(o.total_paise) FILTER (WHERE o.delivery_mode='store' AND o.payment_method='cod'),0)::bigint AS "storeCashHeldPaise"
      FROM orders o JOIN pharmacies p ON p.id=o.pharmacy_id WHERE ${this.eligible.replace('$2', '$1')} GROUP BY p.id, p.name, p.commission_bps ORDER BY p.name`, [until]);
    return { commissionBps: s.commissionBps, rows: rows.map((r) => { const bps: number | null = r.overrideBps ?? s.commissionBps; const commissionPaise = bps == null ? null : Math.round(Number(r.grossPaise) * bps / 10000); return { ...r, commissionBps: bps, usesOverride: r.overrideBps != null, commissionPaise, netPaise: commissionPaise == null ? null : Number(r.grossPaise) - commissionPaise + Number(r.storeDeliveryFeePaise) - Number(r.storeCashHeldPaise) }; }) };
  }

  /** Set or clear (null) one pharmacy's commission rate. Applies to future settlements only. */
  async setPharmacyRate(adminId: string, pharmacyId: string, bps: number | null) {
    if (bps !== null && (!Number.isInteger(bps) || bps < 0 || bps > 5000)) throw new BadRequestException('commissionBps must be a whole number between 0 and 5000');
    const r = await this.db.one<any>(`UPDATE pharmacies SET commission_bps=$2 WHERE id=$1 RETURNING id`, [pharmacyId, bps]);
    if (!r) throw new NotFoundException('Pharmacy not found');
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'pharmacy.commission','pharmacy',$2)`, [adminId, pharmacyId]);
    return { pharmacyId, commissionBps: bps };
  }

  async createSettlement(adminId: string, pharmacyId: string, until: string) {
    const s = await this.settings.get();
    const ph = await this.db.one<any>(`SELECT commission_bps AS bps FROM pharmacies WHERE id=$1`, [pharmacyId]);
    if (!ph) throw new NotFoundException('Pharmacy not found');
    const rate: number | null = ph.bps ?? s.commissionBps;
    if (rate == null) throw new BadRequestException('Set the commission rate in Settings (or for this pharmacy) before creating settlements');
    return this.db.tx(async (c) => {
      const t = (await c.query(`SELECT count(*)::int AS n, COALESCE(sum(o.items_total_paise),0)::bigint AS gross,
          count(*) FILTER (WHERE o.delivery_mode='store')::int AS stores, COALESCE(sum(o.delivery_fee_paise) FILTER (WHERE o.delivery_mode='store'),0)::bigint AS fee, COALESCE(sum(o.total_paise) FILTER (WHERE o.delivery_mode='store' AND o.payment_method='cod'),0)::bigint AS cash FROM orders o WHERE o.pharmacy_id=$1 AND ${this.eligible}`, [pharmacyId, until])).rows[0];
      if (!t.n) throw new BadRequestException('No unsettled delivered orders up to that date');
      const gross = Number(t.gross); const commission = Math.round(gross * rate / 10000);
      // Store-delivered orders: the delivery fee is the store's (no commission on it), and cash the store already collected on its cash-on-delivery orders is taken off what TRYMED pays. A negative net means the store owes TRYMED.
      const fee = Number(t.fee), cash = Number(t.cash), net = gross - commission + fee - cash;
      const st = (await c.query(`INSERT INTO settlements (pharmacy_id, period_end, order_count, gross_paise, commission_bps, commission_paise, net_paise, store_delivery_fee_paise, store_cash_held_paise, store_order_count, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [pharmacyId, until, t.n, gross, rate, commission, net, fee, cash, t.stores, adminId])).rows[0];
      await c.query(`UPDATE orders o SET settlement_id=$3 WHERE o.pharmacy_id=$1 AND ${this.eligible}`, [pharmacyId, until, st.id]);
      await c.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'settlement.create','settlement',$2)`, [adminId, st.id]);
      return { id: st.id, grossPaise: gross, commissionPaise: commission, netPaise: net };
    });
  }

  listSettlements(pharmacyId?: string) {
    return this.db.query(`SELECT s.id, p.name AS "pharmacyName", s.period_end AS "periodEnd", s.order_count AS "orderCount", s.gross_paise::bigint AS "grossPaise", s.commission_bps AS "commissionBps", s.commission_paise::bigint AS "commissionPaise",
        s.net_paise::bigint AS "netPaise", s.store_delivery_fee_paise::bigint AS "storeDeliveryFeePaise", s.store_cash_held_paise::bigint AS "storeCashHeldPaise", s.store_order_count AS "storeOrderCount", s.status, s.payment_reference AS "paymentReference", s.created_at AS "createdAt", s.paid_at AS "paidAt"
      FROM settlements s JOIN pharmacies p ON p.id=s.pharmacy_id WHERE ($1::uuid IS NULL OR s.pharmacy_id=$1) ORDER BY s.created_at DESC LIMIT 100`, [pharmacyId ?? null]);
  }

  async markPaid(adminId: string, id: string, reference: string) {
    const r = await this.db.one(`UPDATE settlements SET status='paid', payment_reference=$2, paid_at=now() WHERE id=$1 AND status='pending' RETURNING id`, [id, reference.trim()]);
    if (!r) throw new NotFoundException('Settlement not found or already paid');
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'settlement.paid','settlement',$2)`, [adminId, id]);
    return { ok: true };
  }

  async pharmacySettlements(userId: string) {
    const m = await this.db.one<any>(`SELECT s.pharmacy_id FROM pharmacy_staff s JOIN pharmacies p ON p.id=s.pharmacy_id WHERE s.user_id=$1 AND s.staff_role='owner' AND p.verification_status='approved' LIMIT 1`, [userId]);
    if (!m) throw new ForbiddenException('Only a pharmacy owner can view settlements');
    return this.listSettlements(m.pharmacy_id);
  }

  // ---------- COD cash reconciliation ----------
  // Cash collected = total of COD orders a partner delivered. Outstanding = collected minus deposits recorded by finance.
  private cashSql = `SELECT dp.id AS "partnerId", dp.full_name AS "name", dp.is_demo AS "isDemo",
      COALESCE((SELECT sum(o.total_paise) FROM delivery_assignments a JOIN orders o ON o.id=a.order_id WHERE a.partner_id=dp.id AND a.status='delivered' AND o.payment_method='cod'),0)::bigint AS "collectedPaise",
      COALESCE((SELECT sum(d.amount_paise) FROM cod_deposits d WHERE d.partner_id=dp.id),0)::bigint AS "depositedPaise"
    FROM delivery_partners dp`;

  async cashByPartner() {
    const rows = await this.db.query(`SELECT * FROM (${this.cashSql}) t WHERE "collectedPaise" > 0 OR "depositedPaise" > 0 ORDER BY ("collectedPaise" - "depositedPaise") DESC, name`);
    return rows.map((r) => ({ ...r, outstandingPaise: Number(r.collectedPaise) - Number(r.depositedPaise) }));
  }

  async recordDeposit(adminId: string, partnerId: string, amountPaise: number, reference: string) {
    return this.db.tx(async (c) => {
      await c.query(`SELECT 1 FROM delivery_partners WHERE id=$1 FOR UPDATE`, [partnerId]); // serialise deposits per partner
      const r = (await c.query(`SELECT * FROM (${this.cashSql}) t WHERE "partnerId"=$1`, [partnerId])).rows[0];
      if (!r) throw new NotFoundException('Delivery partner not found');
      const outstanding = Number(r.collectedPaise) - Number(r.depositedPaise);
      if (amountPaise > outstanding) throw new BadRequestException(`That is more than the outstanding cash (${outstanding / 100} rupees).`);
      const d = (await c.query(`INSERT INTO cod_deposits (partner_id, amount_paise, reference, recorded_by) VALUES ($1,$2,$3,$4) RETURNING id`, [partnerId, amountPaise, reference.trim(), adminId])).rows[0];
      await c.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'cod.deposit','cod_deposit',$2)`, [adminId, d.id]);
      return { id: d.id, outstandingPaise: outstanding - amountPaise };
    });
  }

  async depositHistory(partnerId?: string) {
    return this.db.query(`SELECT d.id, dp.full_name AS "partnerName", d.amount_paise AS "amountPaise", d.reference, d.created_at AS "createdAt" FROM cod_deposits d JOIN delivery_partners dp ON dp.id=d.partner_id ${partnerId ? 'WHERE d.partner_id=$1' : ''} ORDER BY d.created_at DESC LIMIT 100`, partnerId ? [partnerId] : []);
  }
}
