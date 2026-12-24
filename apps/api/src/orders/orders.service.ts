import { agreementOkSql } from '../agreements/agreements';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomBytes, randomInt } from 'crypto';
import { decrypt, encrypt } from '../common/crypto';
import { PoolClient } from 'pg';
import { DbService } from '../db/db.service';
import { CheckoutDto } from './dto';
import { computeFees } from './fees';
import { DemandService, SettingsService } from '../settings/settings.service';
import { PaymentsService } from '../payments/payments.service';
import { buildInvoicePdf } from './invoice-pdf';
import { releaseStock } from './stock';
import { NotificationsService } from '../notifications/notifications.service';
import { isValidSlot, scheduleSlots, SCHEDULE_PREP_LEAD_MIN } from '../common/schedule';
import { Candidate, DispatchService, maxOffers, offerSeconds } from '../common/dispatch';

interface Line { inventoryId: string; medicineId: string; name: string; qty: number; price: number; mrp: number; rx: boolean }

const newNumber = () => `TM${new Date().toISOString().slice(2, 10).replace(/-/g, '')}${randomBytes(3).toString('hex').toUpperCase()}`;

export const CUSTOMER_CAN_CANCEL = ['awaiting_payment', 'placed', 'prescription_review', 'pharmacy_confirmed', 'packing', 'ready_for_pickup', 'delivery_assigned'];

/** Hours a pharmacist has to check the prescription of an order before it is cancelled and refunded. */
export const reviewHours = () => Math.max(1, Number(process.env.RX_REVIEW_HOURS) || 12);

/** Minutes a pharmacy has to accept a new order before it is cancelled for the customer. */
export const acceptMinutes = () => Math.max(2, Number(process.env.ORDER_ACCEPT_MINUTES) || 10);

@Injectable()
export class OrdersService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Orders');
  private timer?: NodeJS.Timeout;
  constructor(private readonly db: DbService, private readonly payments: PaymentsService, private readonly settings: SettingsService, private readonly demand: DemandService, private readonly notes: NotificationsService, private readonly dispatch: DispatchService) {}
  private timer2?: NodeJS.Timeout; private timer3?: NodeJS.Timeout;
  onModuleInit() {
    this.timer = setInterval(() => this.expireUnaccepted().catch((e) => this.log.error(`Could not check unanswered orders: ${e.message}`)), 60_000); this.timer.unref();
    this.timer3 = setInterval(() => this.expireUnreviewed().catch((e) => this.log.error(`Could not check unreviewed prescription orders: ${e.message}`)), 5 * 60_000); this.timer3.unref();
    this.timer2 = setInterval(() => this.passOnDue().catch((e) => this.log.error(`Could not pass on unanswered offers: ${e.message}`)), 5_000); this.timer2.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); if (this.timer2) clearInterval(this.timer2); if (this.timer3) clearInterval(this.timer3); }

  /**
   * An order the pharmacy has not accepted in time is cancelled, so the customer is not left waiting. The clock starts when the order became "placed"
   * (after payment for online orders). A booked order may wait until an hour before its window, but never less than the normal time.
   */
  async expireUnaccepted() {
    const mins = acceptMinutes();
    const due = await this.db.query(
      `SELECT o.id FROM orders o WHERE o.status='placed' AND o.dispatch_mode='chosen'
          AND now() > GREATEST(COALESCE((SELECT max(h.created_at) FROM order_status_history h WHERE h.order_id=o.id AND h.status='placed'), o.created_at) + make_interval(mins => $1),
                               COALESCE(o.scheduled_for - interval '60 minutes', '-infinity'))`, [mins]);
    for (const { id } of due) {
      const reason = 'The pharmacy did not respond in time';
      let refundId: string | null = null; let userId: string | null = null; let number = '';
      await this.db.tx(async (c) => {
        const o = (await c.query(`SELECT * FROM orders WHERE id=$1 FOR UPDATE`, [id])).rows[0];
        if (o?.status !== 'placed') return;
        userId = o.user_id; number = o.order_number;
        await this.release(c, id, null as any, false);
        await c.query(`UPDATE orders SET status='cancelled', cancel_reason=$2 WHERE id=$1`, [id, reason]);
        await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'cancelled',$2)`, [id, reason]);
        if (o.payment_status === 'paid') refundId = await this.payments.refundOrder(c, id, reason, null as any);
      });
      if (!userId) continue;
      if (refundId) await this.payments.dispatchRefund(refundId).catch((e) => this.log.error(`Refund dispatch failed for ${id}: ${e.message}`));
      await this.notes.notify(userId, 'order', `Order ${number} was cancelled`, refundId ? 'The pharmacy did not respond in time. Your payment will be refunded. You can order again from another pharmacy.' : 'The pharmacy did not respond in time. You can order again from another pharmacy.', `/orders/${id}`).catch(() => {});
    }
  }

  /**
   * Nearest-pharmacy dispatch. An order that the current pharmacy did not accept in time, or declined, goes to the next pharmacy with the shortest
   * delivery time that has every item. Prices are the new pharmacy's own; the customer never pays more than the total they confirmed, and a
   * pharmacy whose prices would change what an online-paid customer already paid is skipped. When nobody is left the order is cancelled and refunded.
   */
  async passOnDue() {
    const due = await this.db.query(
      `SELECT o.id FROM orders o WHERE o.status='placed' AND o.dispatch_mode='nearest'
          AND now() > GREATEST(COALESCE((SELECT max(h.created_at) FROM order_status_history h WHERE h.order_id=o.id AND h.status='placed'), o.created_at), COALESCE(o.offer_since, '-infinity')) + make_interval(secs => $1)`, [offerSeconds()]);
    for (const { id } of due) {
      const out = await this.db.tx((c) => this.passOnTx(c, id, 'timed_out', null, 'did not respond in time')).catch((e) => { this.log.error(`Could not pass on order ${id}: ${e.message}`); return null; });
      if (out) await this.afterPassOn(id, out);
    }
  }

  private async passOnTx(c: PoolClient, id: string, outcome: 'timed_out' | 'declined', actor: string | null, why: string) {
    const o = (await c.query(`SELECT *, ST_Y(delivery_location::geometry) AS lat, ST_X(delivery_location::geometry) AS lng FROM orders WHERE id=$1 FOR UPDATE`, [id])).rows[0];
    if (!o || o.status !== 'placed' || o.dispatch_mode !== 'nearest') return null;
    const cur = (await c.query(`SELECT name FROM pharmacies WHERE id=$1`, [o.pharmacy_id])).rows[0]?.name ?? 'The pharmacy';
    await c.query(`UPDATE order_offers SET outcome=$2, resolved_at=now() WHERE order_id=$1 AND outcome='offered'`, [id, outcome]);
    const tried = (await c.query(`SELECT pharmacy_id FROM order_offers WHERE order_id=$1`, [id])).rows.map((r) => r.pharmacy_id as string);
    const items = (await c.query(`SELECT medicine_id AS "medicineId", quantity FROM order_items WHERE order_id=$1`, [id])).rows as { medicineId: string; quantity: number }[];
    const paid = o.payment_status === 'paid';
    const st = await this.settings.get();
    const wantsFee = (itemsTotal: number) => (itemsTotal >= st.freeDeliveryAbovePaise ? 0 : o.delivery_fee_paise);

    let next: { cand: Candidate; lines: NonNullable<Awaited<ReturnType<DispatchService['lines']>>>; itemsTotal: number; total: number } | null = null;
    if (tried.length < maxOffers()) {
      const cands = await this.dispatch.rank(c, { lat: o.lat, lng: o.lng }, items, { exclude: tried });
      for (const cand of cands) {
        const total = cand.itemsTotalPaise + wantsFee(cand.itemsTotalPaise) + o.platform_fee_paise;
        if (paid ? total !== o.total_paise : total > o.total_paise) continue; // never charge more; a paid order cannot be re-priced
        const lines = await this.dispatch.lines(c, cand.id, items);
        if (!lines) continue;
        next = { cand, lines, itemsTotal: cand.itemsTotalPaise, total }; break;
      }
    }

    await this.release(c, id, actor as any, false);
    if (!next) {
      const reason = 'No pharmacy near you could take this order right now';
      await c.query(`UPDATE orders SET status='cancelled', cancel_reason=$2 WHERE id=$1`, [id, reason]);
      await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'cancelled',$2)`, [id, `${cur} ${why}. ${reason}`]);
      const refundId = paid ? await this.payments.refundOrder(c, id, reason, null as any) : null;
      return { cancelled: true as const, userId: o.user_id as string, number: o.order_number as string, refundId };
    }
    await c.query(`DELETE FROM order_items WHERE order_id=$1`, [id]);
    for (const l of next.lines) {
      const r = await c.query(`UPDATE pharmacy_inventory SET reserved_quantity = reserved_quantity + $2 WHERE id=$1 AND quantity - reserved_quantity >= $2`, [l.inventoryId, l.qty]);
      if (!r.rowCount) throw new BadRequestException(`${l.name} just went out of stock`);
      await c.query(`INSERT INTO order_items (order_id, inventory_id, medicine_id, name, quantity, unit_price_paise, mrp_paise, requires_prescription) VALUES ($1,$2,$3,$4,$5,$6,$7,false)`, [id, l.inventoryId, l.medicineId, l.name, l.qty, l.price, l.mrp]);
    }
    await c.query(`UPDATE orders SET pharmacy_id=$2, delivery_mode=(SELECT delivery_mode FROM pharmacies WHERE id=$2), items_total_paise=$3, delivery_fee_paise=$4, total_paise=$5, offer_since=now() WHERE id=$1`, [id, next.cand.id, next.itemsTotal, wantsFee(next.itemsTotal), next.total]);
    await c.query(`INSERT INTO order_offers (order_id, pharmacy_id, rank, distance_m, travel_seconds, eta_source) VALUES ($1,$2,$3,$4,$5,$6)`, [id, next.cand.id, tried.length + 1, next.cand.distanceM, next.cand.travelSeconds, next.cand.source]);
    await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'placed',$2)`, [id, `${cur} ${why}. Sent to ${next.cand.name}, the next nearest pharmacy`]);
    return { cancelled: false as const, pharmacyId: next.cand.id, number: o.order_number as string };
  }

  private async afterPassOn(orderId: string, out: NonNullable<Awaited<ReturnType<OrdersService['passOnTx']>>>) {
    if (out.cancelled) {
      if (out.refundId) await this.payments.dispatchRefund(out.refundId).catch((e) => this.log.error(`Refund dispatch failed for ${orderId}: ${e.message}`));
      await this.notes.notify(out.userId, 'order', `Order ${out.number} was cancelled`, out.refundId ? 'No pharmacy near you could take it right now. Your payment will be refunded.' : 'No pharmacy near you could take it right now. You can try again in a few minutes.', `/orders/${orderId}`).catch(() => {});
    } else await this.dispatch.notifyPharmacy(out.pharmacyId, orderId, out.number).catch(() => {});
  }

  /**
   * Re-validates everything on the server: prices come from inventory (or an accepted quotation), never from the client.
   * Prescription-only medicines can be bought only through an accepted quotation on an approved, unexpired prescription.
   */
  private async prepare(c: PoolClient, userId: string, d: CheckoutDto) {
    if (d.paymentMethod === 'online' && !this.payments.gateway.available) throw new BadRequestException('Online payment is not available right now. Choose cash on delivery.');
    const addr = (await c.query(`SELECT id, line1, line2, locality, city, pincode, ST_Y(location::geometry) lat, ST_X(location::geometry) lng FROM addresses WHERE id=$1 AND user_id=$2`, [d.addressId, userId])).rows[0];
    if (!addr) throw new BadRequestException('Choose a delivery address');
    if (addr.lat == null) throw new BadRequestException('This address has no map location. Select a location and save the address again.');

    let pharmacyId: string; let lines: Line[] = []; let prescriptionId: string | null = null; let quotationId: string | null = null; let nearest: Candidate | null = null; let rxReview = false;

    if (d.quotationId) {
      const q = (await c.query(`SELECT q.*, p.user_id, p.status AS rx_status, p.valid_until AS rx_valid_until FROM quotations q JOIN prescriptions p ON p.id=q.prescription_id WHERE q.id=$1 FOR UPDATE OF q`, [d.quotationId])).rows[0];
      if (!q || q.user_id !== userId) throw new NotFoundException('Quotation not found');
      if (q.status !== 'accepted') throw new BadRequestException('Approve the quotation before checkout');
      if (new Date(q.valid_until) < new Date()) throw new BadRequestException('The quotation has expired');
      if (q.rx_status !== 'approved' || q.rx_valid_until < new Date(new Date().toISOString().slice(0, 10))) throw new BadRequestException('The prescription is no longer valid');
      pharmacyId = q.pharmacy_id; prescriptionId = q.prescription_id; quotationId = q.id;
      const items = (await c.query(`SELECT qi.*, m.name, m.requires_prescription, m.requires_cold_chain FROM quotation_items qi JOIN medicines m ON m.id=qi.medicine_id WHERE qi.quotation_id=$1`, [q.id])).rows;
      const cold = items.find((i) => i.requires_cold_chain); if (cold) throw new BadRequestException(`${cold.name} needs cold storage and can't be delivered yet.`);
      lines = items.map((i) => ({ inventoryId: i.inventory_id, medicineId: i.medicine_id, name: i.name, qty: i.quantity, price: i.unit_price_paise, mrp: i.mrp_paise, rx: i.requires_prescription }));
    } else {
      if (!d.items?.length) throw new BadRequestException('Your cart is empty');
      // A prescription uploaded for this order: it was shared with one pharmacy only (with the customer's consent), so the order goes to that pharmacy and never moves on.
      let rx: any = null;
      if (d.prescriptionId) {
        rx = (await c.query(`SELECT id, pharmacy_id, status, valid_until FROM prescriptions WHERE id=$1 AND user_id=$2 FOR UPDATE`, [d.prescriptionId, userId])).rows[0];
        if (!rx) throw new NotFoundException('Prescription not found');
        if (!['awaiting_review', 'under_review', 'clarification_required', 'approved'].includes(rx.status)) throw new BadRequestException('This prescription cannot be used for an order. Upload a new one.');
        if (rx.status === 'approved' && rx.valid_until < new Date(new Date().toISOString().slice(0, 10))) throw new BadRequestException('This prescription has expired. Upload a new one.');
        const used = (await c.query(`SELECT 1 FROM orders WHERE prescription_id=$1 AND status NOT IN ('cancelled','refunded','refund_initiated','delivery_failed') LIMIT 1`, [rx.id])).rows[0];
        if (used) throw new BadRequestException('This prescription is already attached to an order.');
        prescriptionId = rx.id; rxReview = rx.status !== 'approved';
      }
      // Delivered as soon as possible and not chosen by the customer: the pharmacy with the shortest delivery time gets the order first.
      if (d.nearest && !d.scheduledFor && !rx) {
        nearest = (await this.dispatch.rank(c, { lat: addr.lat, lng: addr.lng }, d.items))[0] ?? null;
        if (!nearest) throw new BadRequestException('No open pharmacy near you has all of these items right now. Please try again shortly.');
      }
      if (!nearest && !d.pharmacyId && !rx) throw new BadRequestException('Your cart is empty');
      pharmacyId = rx ? rx.pharmacy_id : nearest?.id ?? d.pharmacyId!;
      const seen = new Set<string>();
      for (const it of d.items) {
        if (seen.has(it.medicineId)) throw new BadRequestException('Duplicate item in cart'); seen.add(it.medicineId);
        const r = (await c.query(`SELECT i.id, i.selling_price_paise, i.mrp_paise, m.name, m.requires_prescription, m.is_restricted, m.requires_cold_chain FROM pharmacy_inventory i JOIN medicines m ON m.id=i.medicine_id WHERE i.pharmacy_id=$1 AND i.medicine_id=$2 AND m.is_active`, [pharmacyId, it.medicineId])).rows[0];
        if (!r) throw new BadRequestException('An item in your cart is no longer sold by this pharmacy');
        if (r.is_restricted) throw new ForbiddenException(`${r.name} is a controlled medicine and cannot be ordered online.`);
        if (r.requires_prescription && !rx) throw new ForbiddenException(`${r.name} needs a valid prescription verified by a pharmacist. Upload a prescription to order it.`);
        if (r.requires_cold_chain) throw new BadRequestException(`${r.name} needs cold storage and can't be delivered yet.`);
        lines.push({ inventoryId: r.id, medicineId: it.medicineId, name: r.name, qty: it.quantity, price: r.selling_price_paise, mrp: r.mrp_paise, rx: !!r.requires_prescription });
      }
    }

    const ph = (await c.query(
      `SELECT p.verification_status, p.delivery_mode, p.accepting_orders, ${agreementOkSql('p')} AS agreement_ok, p.opens_at, p.closes_at, p.weekly_hours, p.special_days, ST_DWithin(p.location, ST_SetSRID(ST_MakePoint($2,$3),4326)::geography, p.delivery_radius_m) AS in_range FROM pharmacies p WHERE p.id=$1`, [pharmacyId, addr.lng, addr.lat])).rows[0];
    if (!ph || ph.verification_status !== 'approved' || !ph.accepting_orders || !ph.agreement_ok) throw new BadRequestException('This pharmacy is not accepting orders right now');
    if (!ph.in_range) throw new BadRequestException('This pharmacy does not deliver to your address');
    let scheduledFor: string | null = null;
    if (d.scheduledFor) {
      if (!isValidSlot(scheduleSlots(ph), d.scheduledFor)) throw new BadRequestException('That delivery time is no longer available. Please choose another time.');
      scheduledFor = new Date(d.scheduledFor).toISOString();
    }

    // Lock inventory rows and check live stock / availability.
    for (const l of lines) {
      const r = (await c.query(
        `SELECT i.quantity, i.reserved_quantity, i.is_available
           FROM pharmacy_inventory i WHERE i.id=$1 FOR UPDATE`, [l.inventoryId])).rows[0];
      if (!r.is_available) throw new BadRequestException(`${l.name} is no longer available`);
      if (r.quantity - r.reserved_quantity < l.qty) throw new BadRequestException(`Only ${Math.max(0, r.quantity - r.reserved_quantity)} unit(s) of ${l.name} are available`);
    }
    const itemsTotal = lines.reduce((n, l) => n + l.price * l.qty, 0);
    // Busy-time pricing applies to deliveries as soon as possible; a booked window always pays the normal fee.
    // A store that delivers itself is not affected by TRYMED's busy-time pricing, which exists to pay for TRYMED's delivery partners.
    const deliveryMode: 'trymed' | 'store' = ph.delivery_mode === 'store' ? 'store' : 'trymed';
    return { addr, pharmacyId, lines, prescriptionId, quotationId, rxReview, itemsTotal, scheduledFor, nearest, deliveryMode, ...computeFees(itemsTotal, await this.settings.get(), scheduledFor || deliveryMode === 'store' ? undefined : await this.demand.current()) };
  }

  async preview(userId: string, d: CheckoutDto) {
    return this.db.tx(async (c) => {
      const p = await this.prepare(c, userId, d);
      return { pharmacyId: p.pharmacyId, items: p.lines.map((l) => ({ name: l.name, quantity: l.qty, unitPricePaise: l.price, mrpPaise: l.mrp, requiresPrescription: l.rx })),
        itemsTotalPaise: p.itemsTotal, deliveryFeePaise: p.deliveryFeePaise, platformFeePaise: p.platformFeePaise, totalPaise: p.totalPaise, freeDeliveryAbovePaise: p.freeDeliveryAbovePaise,
        demandLevel: p.demandLevel, etaExtraMinutes: p.etaExtraMinutes, baseDeliveryFeePaise: p.baseDeliveryFeePaise, scheduledFor: p.scheduledFor, deliveryMode: p.deliveryMode,
        store: p.nearest ? { id: p.nearest.id, name: p.nearest.name, locality: p.nearest.locality, distanceMeters: p.nearest.distanceM, etaMinutes: p.nearest.etaMinutes + p.etaExtraMinutes, source: p.nearest.source, offerSeconds: offerSeconds() } : null };
    });
  }

  async checkout(userId: string, d: CheckoutDto) {
    if (d.idempotencyKey) {
      const dupe = await this.db.one<any>(`SELECT id, order_number FROM orders WHERE user_id=$1 AND idempotency_key=$2`, [userId, d.idempotencyKey]);
      if (dupe) return { id: dupe.id, orderNumber: dupe.order_number, duplicate: true };
    }
    const online = d.paymentMethod === 'online';
    const res = await this.db.tx(async (c) => {
      const p = await this.prepare(c, userId, d);
      // The customer confirmed a specific delivery fee. If busy-time changed it meanwhile, ask them to review instead of charging a different amount.
      if (p.nearest && d.expectedItemsTotalPaise !== undefined && d.expectedItemsTotalPaise !== p.itemsTotal)
        throw new ConflictException('Prices at the nearest pharmacy changed. Please review your order and place it again.');
      if (d.expectedDeliveryFeePaise !== undefined && d.expectedDeliveryFeePaise !== p.deliveryFeePaise)
        throw new ConflictException(`The delivery fee is now \u20b9${(p.deliveryFeePaise / 100).toFixed(p.deliveryFeePaise % 100 ? 2 : 0)} because demand changed. Please review the new total and place the order again.`);
      const addrText = [p.addr.line1, p.addr.line2, p.addr.locality, p.addr.city].filter(Boolean).join(', ');
      const number = newNumber();
      const o = (await c.query(
        `INSERT INTO orders (order_number, user_id, pharmacy_id, address_id, delivery_address, delivery_pincode, delivery_location, payment_method, payment_status, status, payment_expires_at, items_total_paise, delivery_fee_paise, platform_fee_paise, total_paise, prescription_id, quotation_id, idempotency_key, delivery_mode)
         VALUES ($1,$2,$3,$4,$5,$6,ST_SetSRID(ST_MakePoint($7,$8),4326)::geography,$16,$17,$18::text::order_status,$19,$9,$10,$11,$12,$13,$14,$15,$20) RETURNING id`,
        [number, userId, p.pharmacyId, p.addr.id, addrText, p.addr.pincode, p.addr.lng, p.addr.lat, p.itemsTotal, p.deliveryFeePaise, p.platformFeePaise, p.totalPaise, p.prescriptionId, p.quotationId, d.idempotencyKey ?? null, online ? 'online' : 'cod', online ? 'pending' : 'cod_pending', online ? 'awaiting_payment' : p.rxReview ? 'prescription_review' : 'placed', online ? new Date(Date.now() + 15 * 60_000) : null, p.deliveryMode])).rows[0];
      if (p.scheduledFor) await c.query(`UPDATE orders SET scheduled_for=$2 WHERE id=$1`, [o.id, p.scheduledFor]);
      if (p.nearest) {
        await c.query(`UPDATE orders SET dispatch_mode='nearest', offer_since=now() WHERE id=$1`, [o.id]);
        await c.query(`INSERT INTO order_offers (order_id, pharmacy_id, rank, distance_m, travel_seconds, eta_source) VALUES ($1,$2,1,$3,$4,$5)`, [o.id, p.pharmacyId, p.nearest.distanceM, p.nearest.travelSeconds, p.nearest.source]);
      }
      for (const l of p.lines) {
        // Reservation: guarded so concurrent checkouts can never oversell.
        const r = await c.query(`UPDATE pharmacy_inventory SET reserved_quantity = reserved_quantity + $2 WHERE id=$1 AND quantity - reserved_quantity >= $2`, [l.inventoryId, l.qty]);
        if (!r.rowCount) throw new BadRequestException(`${l.name} just went out of stock`);
        await c.query(`INSERT INTO order_items (order_id, inventory_id, medicine_id, name, quantity, unit_price_paise, mrp_paise, requires_prescription) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [o.id, l.inventoryId, l.medicineId, l.name, l.qty, l.price, l.mrp, l.rx]);
      }
      if (p.quotationId) await c.query(`UPDATE quotations SET status='ordered' WHERE id=$1`, [p.quotationId]);
      await c.query(`INSERT INTO order_status_history (order_id, status, note, actor_user_id) VALUES ($1,$3::text::order_status,$4,$2)`, [o.id, userId, online ? 'awaiting_payment' : p.rxReview ? 'prescription_review' : 'placed', online ? 'Waiting for payment' : p.rxReview ? 'Order placed. A registered pharmacist is checking your prescription' : p.scheduledFor ? `Order placed for delivery at ${new Date(p.scheduledFor).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Order placed']);
      return { id: o.id, orderNumber: number, totalPaise: p.totalPaise, pharmacyId: p.pharmacyId, rxReview: p.rxReview };
    });
    if (!online) { await this.dispatch.notifyPharmacy(res.pharmacyId, res.id, res.orderNumber, res.rxReview).catch(() => {}); return res; }
    try { return { ...res, payment: await this.payments.startPayment(res.id, res.totalPaise, res.orderNumber) }; }
    catch (e: any) {
      // No mobile number on the account yet: the payment page asks for one and starts the payment. The order keeps its 15-minute hold.
      if (e?.response?.code === 'PHONE_REQUIRED') return res;
      await this.payments.expireNow(res.id); throw e;
    }
  }

  /** Delivery windows this pharmacy offers for scheduling (the customer's choice is re-checked at checkout). */
  async slots(pharmacyId: string) {
    const p = await this.db.one<any>(`SELECT opens_at, closes_at, weekly_hours, special_days FROM pharmacies WHERE id=$1 AND verification_status='approved'`, [pharmacyId]);
    if (!p) throw new NotFoundException('Pharmacy not found');
    return { days: scheduleSlots(p) };
  }

  list(userId: string) {
    return this.db.query(`SELECT o.id, o.order_number AS "orderNumber", o.status, o.total_paise AS "totalPaise", o.created_at AS "createdAt", o.scheduled_for AS "scheduledFor", p.name AS "pharmacyName",
        (SELECT count(*)::int FROM order_items i WHERE i.order_id=o.id) AS "itemCount" FROM orders o JOIN pharmacies p ON p.id=o.pharmacy_id WHERE o.user_id=$1 ORDER BY o.created_at DESC LIMIT 50`, [userId]);
  }

  async detail(userId: string, id: string) {
    const o = await this.db.one<any>(
      `SELECT o.id, o.order_number AS "orderNumber", o.status, o.payment_method AS "paymentMethod", o.payment_status AS "paymentStatus", o.items_total_paise AS "itemsTotalPaise",
              o.delivery_fee_paise AS "deliveryFeePaise", o.platform_fee_paise AS "platformFeePaise", o.total_paise AS "totalPaise", o.delivery_address AS "deliveryAddress",
              o.cancel_reason AS "cancelReason", o.payment_expires_at AS "paymentExpiresAt", o.scheduled_for AS "scheduledFor", o.dispatch_mode AS "dispatchMode", o.delivery_mode AS "deliveryMode", CASE WHEN o.status='placed' AND o.dispatch_mode='nearest' THEN GREATEST(COALESCE((SELECT max(h.created_at) FROM order_status_history h WHERE h.order_id=o.id AND h.status='placed'), o.created_at), COALESCE(o.offer_since, '-infinity')) + make_interval(secs => ${offerSeconds()}) END AS "offerExpiresAt", o.created_at AS "createdAt", o.prescription_id AS "prescriptionId", p.name AS "pharmacyName", p.locality AS "pharmacyLocality"
         FROM orders o JOIN pharmacies p ON p.id=o.pharmacy_id WHERE o.id=$1 AND o.user_id=$2`, [id, userId]);
    if (!o) throw new NotFoundException();
    const [items, history] = await Promise.all([
      this.db.query(`SELECT name, quantity, unit_price_paise AS "unitPricePaise", mrp_paise AS "mrpPaise", requires_prescription AS "requiresPrescription" FROM order_items WHERE order_id=$1`, [id]),
      this.db.query(`SELECT status, note, created_at AS "createdAt" FROM order_status_history WHERE order_id=$1 ORDER BY id`, [id]),
    ]);
    const refill = await this.db.one<any>(`SELECT remind_at AS "remindAt", sent_at AS "sentAt" FROM refill_reminders WHERE order_id=$1`, [id]);
    return { ...o, items, history, refill: refill ? { remindAt: refill.remindAt, sent: !!refill.sentAt } : null };
  }

  /** The customer asks to be reminded to order again. The interval is their own choice; we never guess how long a medicine lasts. */
  /** The most recent delivered order (last 7 days) the customer has not rated or skipped, for the pop-up. */
  async ratingPrompt(userId: string) {
    const r = await this.db.one<any>(
      `SELECT o.id, o.order_number AS "orderNumber", p.name AS "pharmacyName",
              (SELECT split_part(dp.full_name,' ',1) FROM delivery_assignments a JOIN delivery_partners dp ON dp.id=a.partner_id WHERE a.order_id=o.id AND a.status='delivered') AS "partnerName"
         FROM orders o JOIN pharmacies p ON p.id=o.pharmacy_id
        WHERE o.user_id=$1 AND o.status='delivered' AND o.created_at > now() - interval '7 days'
          AND NOT EXISTS (SELECT 1 FROM order_ratings r WHERE r.order_id=o.id)
        ORDER BY o.created_at DESC LIMIT 1`, [userId]);
    return r ?? null;
  }

  async rate(userId: string, id: string, d: { pharmacyStars?: number; deliveryStars?: number; pharmacyComment?: string; deliveryComment?: string }, skip = false) {
    const o = await this.db.one<any>(
      `SELECT o.status, o.pharmacy_id, (SELECT a.partner_id FROM delivery_assignments a WHERE a.order_id=o.id AND a.status='delivered') AS partner_id FROM orders o WHERE o.id=$1 AND o.user_id=$2`, [id, userId]);
    if (!o) throw new NotFoundException();
    if (o.status !== 'delivered') throw new BadRequestException('You can rate an order once it is delivered');
    if (!skip && !d.pharmacyStars && !d.deliveryStars) throw new BadRequestException('Choose at least one star rating');
    if (!skip && d.deliveryStars && !o.partner_id) throw new BadRequestException('This order has no delivery partner to rate');
    const c = (v?: string) => (v?.trim() ? v.trim().slice(0, 300) : null);
    const r = await this.db.one<any>(
      `INSERT INTO order_ratings (order_id, user_id, pharmacy_id, partner_id, pharmacy_stars, delivery_stars, pharmacy_comment, delivery_comment, dismissed)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (order_id) DO NOTHING RETURNING id`,
      [id, userId, o.pharmacy_id, o.partner_id, skip ? null : d.pharmacyStars ?? null, skip ? null : o.partner_id ? d.deliveryStars ?? null : null, skip ? null : c(d.pharmacyComment), skip ? null : c(d.deliveryComment), skip]);
    if (!r) throw new ConflictException('You have already answered for this order');
    return { ok: true };
  }

  async setRefill(userId: string, id: string, days: number) {
    const o = await this.db.one<any>(`SELECT status FROM orders WHERE id=$1 AND user_id=$2`, [id, userId]);
    if (!o) throw new NotFoundException();
    if (o.status !== 'delivered') throw new BadRequestException('You can set a reminder once the order is delivered');
    const n = await this.db.one<any>(`SELECT count(*)::int AS c FROM refill_reminders WHERE user_id=$1 AND sent_at IS NULL AND order_id <> $2`, [userId, id]);
    if (n.c >= 10) throw new BadRequestException('You already have 10 reminders set. Remove one first.');
    const r = await this.db.one<any>(
      `INSERT INTO refill_reminders (user_id, order_id, remind_at) VALUES ($1,$2, now() + make_interval(days => $3))
       ON CONFLICT (order_id) DO UPDATE SET remind_at = EXCLUDED.remind_at, sent_at = NULL RETURNING remind_at AS "remindAt"`, [userId, id, days]);
    return { remindAt: r.remindAt, sent: false };
  }
  async clearRefill(userId: string, id: string) {
    await this.db.query(`DELETE FROM refill_reminders WHERE order_id=$1 AND user_id=$2`, [id, userId]);
    return { ok: true };
  }

  /** What from a past order can go back into the cart today, at the same pharmacy and at today's prices. Prescription items are never re-added. */
  async reorder(userId: string, id: string) {
    const o = await this.db.one<any>(`SELECT o.pharmacy_id AS "pharmacyId", p.name AS "pharmacyName", p.accepting_orders AS "accepting" FROM orders o JOIN pharmacies p ON p.id=o.pharmacy_id WHERE o.id=$1 AND o.user_id=$2`, [id, userId]);
    if (!o) throw new NotFoundException();
    const rows = await this.db.query(`SELECT oi.medicine_id AS "medicineId", oi.name, oi.quantity, m.requires_prescription AS "rx", m.requires_cold_chain AS "cold", m.is_active AS "active",
        i.selling_price_paise AS "pricePaise", i.mrp_paise AS "mrpPaise", i.is_available AS "avail", GREATEST(COALESCE(i.quantity - i.reserved_quantity, 0), 0) AS "stock"
      FROM order_items oi JOIN medicines m ON m.id=oi.medicine_id LEFT JOIN pharmacy_inventory i ON i.pharmacy_id=$2 AND i.medicine_id=oi.medicine_id WHERE oi.order_id=$1 ORDER BY oi.name`, [id, o.pharmacyId]);
    const items = rows.map((r) => {
      const status = r.rx ? 'prescription' : r.cold ? 'cold_chain' : !r.active ? 'withdrawn' : !o.accepting || !r.avail || r.stock <= 0 || r.pricePaise == null ? 'unavailable' : 'ok';
      return { medicineId: r.medicineId, name: r.name, status, quantity: status === 'ok' ? Math.min(r.quantity, r.stock, 10) : 0, requestedQuantity: r.quantity, pricePaise: status === 'ok' ? r.pricePaise : null, mrpPaise: status === 'ok' ? r.mrpPaise : null };
    });
    return { pharmacyId: o.pharmacyId, pharmacyName: o.pharmacyName, items };
  }

  async invoicePdf(userId: string, id: string): Promise<{ buffer: Buffer; filename: string }> {
    const { o, inv } = await this.invoiceBase(userId, id);
    const buffer = await buildInvoicePdf({
      invoiceNumber: inv.invoice_number, orderNumber: o.orderNumber, issuedAt: new Date(inv.issued_at), pharmacyName: o.pharmacyName, pharmacyLocality: o.pharmacyLocality,
      deliveryAddress: o.deliveryAddress, paymentLabel: o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Online (' + String(o.paymentStatus).replace(/_/g, ' ') + ')', items: o.items,
      itemsTotalPaise: o.itemsTotalPaise, deliveryFeePaise: o.deliveryFeePaise, platformFeePaise: o.platformFeePaise, totalPaise: o.totalPaise,
    });
    return { buffer, filename: `${inv.invoice_number}.pdf` };
  }

  private async invoiceBase(userId: string, id: string) {
    const o = await this.detail(userId, id);
    if (!['pharmacy_confirmed', 'packing', 'ready_for_pickup', 'delivery_assigned', 'picked_up', 'out_for_delivery', 'delivered'].includes(o.status)) throw new BadRequestException('An invoice is available once the pharmacy confirms the order');
    const inv = (await this.db.query(`INSERT INTO invoices (order_id, invoice_number) VALUES ($1,$2) ON CONFLICT (order_id) DO UPDATE SET order_id=EXCLUDED.order_id RETURNING invoice_number, issued_at`, [id, 'INV-' + o.orderNumber]))[0];
    return { o, inv };
  }

  async invoice(userId: string, id: string): Promise<string> {
    const { o, inv } = await this.invoiceBase(userId, id);
    const esc = (t: any) => String(t ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[ch]);
    const rs = (n: number) => '₹' + (n / 100).toFixed(2);
    const rows = o.items.map((i: any) => `<tr><td>${esc(i.name)}</td><td>${i.quantity}</td><td>${rs(i.unitPricePaise)}</td><td>${rs(i.unitPricePaise * i.quantity)}</td></tr>`).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(inv.invoice_number)}</title><style>body{font:14px Inter,system-ui,sans-serif;color:#202420;max-width:720px;margin:24px auto;padding:0 16px}table{width:100%;border-collapse:collapse}td,th{padding:6px 8px;border-bottom:1px solid #E5E7EB;text-align:left}.r td{text-align:right}small{color:#6B7280}</style></head><body>
<h2>Order summary / invoice ${esc(inv.invoice_number)}</h2><p>Order ${esc(o.orderNumber)} · ${new Date(inv.issued_at).toLocaleDateString('en-IN')}<br>Sold and fulfilled by: ${esc(o.pharmacyName)}${o.pharmacyLocality ? ', ' + esc(o.pharmacyLocality) : ''}<br>Delivered to: ${esc(o.deliveryAddress)}<br>Payment: ${o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Online'} (${esc(o.paymentStatus)})</p>
<table><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr>${rows}
<tr class="r"><td colspan="3">Items</td><td>${rs(o.itemsTotalPaise)}</td></tr><tr class="r"><td colspan="3">Delivery fee</td><td>${rs(o.deliveryFeePaise)}</td></tr><tr class="r"><td colspan="3">Platform fee</td><td>${rs(o.platformFeePaise)}</td></tr><tr class="r"><td colspan="3"><b>Total</b></td><td><b>${rs(o.totalPaise)}</b></td></tr></table>
<p><small>Prices are as billed by the pharmacy and include applicable taxes. A GST/tax breakup is not shown here: the pharmacy's tax invoice is the legal tax document. TRYMED is a marketplace and does not sell medicines.</small></p></body></html>`;
  }

  private release(c: PoolClient, orderId: string, actor: string, restoreDeducted: boolean) { return releaseStock(c, orderId, actor, restoreDeducted); }

  async cancel(userId: string, id: string, reason?: string) {
    const out = await this.db.tx(async (c) => {
      const o = (await c.query(`SELECT * FROM orders WHERE id=$1 AND user_id=$2 FOR UPDATE`, [id, userId])).rows[0];
      if (!o) throw new NotFoundException();
      // Cancelling stays possible until the delivery partner picks the order up; from pickup on it is closed.
      if (!CUSTOMER_CAN_CANCEL.includes(o.status)) throw new BadRequestException(['picked_up', 'out_for_delivery'].includes(o.status) ? 'The delivery partner has already picked up this order, so it can no longer be cancelled. Contact support if there is a problem.' : 'This order can no longer be cancelled. Contact support.');
      await this.release(c, id, userId, o.stock_deducted);
      // A delivery partner who had accepted the job is freed, and the delivery code stops working.
      await c.query(`UPDATE delivery_assignments SET status='released', failure_reason='Cancelled by the customer' WHERE order_id=$1 AND status='accepted'`, [id]);
      await c.query(`UPDATE order_offers SET outcome='cancelled', resolved_at=now() WHERE order_id=$1 AND outcome='offered'`, [id]);
      await c.query(`UPDATE orders SET delivery_otp_enc=NULL WHERE id=$1`, [id]);
      await c.query(`UPDATE orders SET status='cancelled', cancel_reason=$2 WHERE id=$1`, [id, reason?.trim() || 'Cancelled by customer']);
      await c.query(`INSERT INTO order_status_history (order_id, status, note, actor_user_id) VALUES ($1,'cancelled',$2,$3)`, [id, reason?.trim() || 'Cancelled by customer', userId]);
      if (o.status === 'awaiting_payment') await c.query(`UPDATE payments SET status='failed', failure_reason='cancelled' WHERE order_id=$1 AND status='created'`, [id]);
      const refundId = o.payment_status === 'paid' ? await this.payments.refundOrder(c, id, reason?.trim() || 'Cancelled by customer', userId) : null;
      return { status: refundId ? 'refund_initiated' : 'cancelled', refundId };
    });
    if (out.refundId) await this.payments.dispatchRefund(out.refundId);
    return { status: out.status };
  }

  /**
   * The pharmacist decided on the prescription of an order that is waiting for it (called by the prescription review, inside its transaction).
   * Approved: the order is confirmed like an accepted order and the normal packing and delivery steps follow. Rejected: the order is cancelled, the stock is
   * released, and money already paid is refunded (cash on delivery simply stops). Returns the refund to dispatch after the transaction commits.
   */
  async onPrescriptionDecision(c: PoolClient, prescriptionId: string, action: 'approve' | 'reject' | 'clarify', note: string | null, actor: string): Promise<{ refundId: string | null; userId?: string; number?: string; pharmacyId?: string }> {
    const o = (await c.query(`SELECT * FROM orders WHERE prescription_id=$1 AND status='prescription_review' FOR UPDATE`, [prescriptionId])).rows[0];
    if (!o) return { refundId: null };
    const log = (status: string, n: string) => c.query(`INSERT INTO order_status_history (order_id, status, note, actor_user_id) VALUES ($1,$2::text::order_status,$3,$4)`, [o.id, status, n, actor]);
    if (action === 'approve') {
      const items = (await c.query(`SELECT inventory_id, quantity FROM order_items WHERE order_id=$1`, [o.id])).rows;
      for (const i of items) {
        const r = await c.query(`UPDATE pharmacy_inventory SET quantity = quantity - $2, reserved_quantity = reserved_quantity - $2 WHERE id=$1 AND quantity >= $2 AND reserved_quantity >= $2 RETURNING quantity`, [i.inventory_id, i.quantity]);
        if (!r.rowCount) throw new BadRequestException('Stock mismatch. Adjust your inventory before approving this order.');
        await c.query(`INSERT INTO stock_adjustments (inventory_id, delta, quantity_after, reason, actor_user_id) VALUES ($1,$2,$3,$4,$5)`, [i.inventory_id, -i.quantity, r.rows[0].quantity, `Order ${o.order_number} confirmed`, actor]);
      }
      await c.query(`UPDATE orders SET status='pharmacy_confirmed', stock_deducted=true WHERE id=$1`, [o.id]);
      await log('pharmacy_confirmed', 'Prescription verified. Pharmacy confirmed the order');
      return { refundId: null, userId: o.user_id, number: o.order_number, pharmacyId: o.pharmacy_id };
    }
    if (action === 'reject') {
      const why = `Prescription rejected: ${note ?? 'not valid'}`;
      await this.release(c, o.id, actor, false);
      await c.query(`UPDATE orders SET status='cancelled', cancel_reason=$2 WHERE id=$1`, [o.id, why]);
      await log('cancelled', why);
      const refundId = o.payment_status === 'paid' ? await this.payments.refundOrder(c, o.id, why, actor) : null;
      return { refundId, userId: o.user_id, number: o.order_number };
    }
    return { refundId: null }; // clarify: the order keeps waiting while the pharmacist and the customer talk
  }

  /** Customer-facing words after a decision on the prescription. */
  async notifyPrescriptionDecision(out: { refundId: string | null; userId?: string; number?: string; pharmacyId?: string }, action: string) {
    if (out.refundId) await this.payments.dispatchRefund(out.refundId).catch((e) => this.log.error(`Refund dispatch failed: ${e.message}`));
    if (!out.userId) return;
    if (action === 'approve') await this.notes.notify(out.userId, 'order', `Order ${out.number} is confirmed`, 'Your prescription was verified. The pharmacy is preparing your order.', '/orders').catch(() => {});
    if (action === 'reject') await this.notes.notify(out.userId, 'order', `Order ${out.number} was cancelled`, out.refundId ? 'The pharmacist could not accept the prescription. Your payment will be refunded within 3 to 5 working days.' : 'The pharmacist could not accept the prescription. Nothing was charged.', '/orders').catch(() => {});
  }

  /** A prescription order nobody checked in time is cancelled and refunded, so money and stock are not held forever. */
  async expireUnreviewed() {
    const due = await this.db.query(`SELECT o.id, o.prescription_id AS "rxId" FROM orders o WHERE o.status='prescription_review' AND o.created_at < now() - make_interval(hours => $1)`, [reviewHours()]);
    for (const { id } of due) {
      let refundId: string | null = null; let userId: string | null = null; let number = '';
      await this.db.tx(async (c) => {
        const o = (await c.query(`SELECT * FROM orders WHERE id=$1 FOR UPDATE`, [id])).rows[0];
        if (o?.status !== 'prescription_review') return;
        userId = o.user_id; number = o.order_number;
        const why = 'Nobody checked the prescription in time';
        await this.release(c, id, null as any, false);
        await c.query(`UPDATE orders SET status='cancelled', cancel_reason=$2 WHERE id=$1`, [id, why]);
        await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'cancelled',$2)`, [id, why]);
        await c.query(`UPDATE prescriptions SET status='expired', updated_at=now() WHERE id=$1 AND status IN ('awaiting_review','under_review','clarification_required')`, [o.prescription_id]);
        if (o.payment_status === 'paid') refundId = await this.payments.refundOrder(c, id, why, null as any);
      });
      if (!userId) continue;
      if (refundId) await this.payments.dispatchRefund(refundId).catch((e) => this.log.error(`Refund dispatch failed for ${id}: ${e.message}`));
      await this.notes.notify(userId, 'order', `Order ${number} was cancelled`, refundId ? 'The pharmacy did not check your prescription in time. Your payment will be refunded within 3 to 5 working days.' : 'The pharmacy did not check your prescription in time. Nothing was charged.', '/orders').catch(() => {});
    }
  }

  // ---------- pharmacy side ----------
  private async staff(userId: string) {
    const m = await this.db.one<any>(`SELECT s.pharmacy_id FROM pharmacy_staff s JOIN pharmacies p ON p.id=s.pharmacy_id WHERE s.user_id=$1 AND p.verification_status='approved' LIMIT 1`, [userId]);
    if (!m) throw new ForbiddenException('You do not have access to an approved pharmacy');
    return m.pharmacy_id as string;
  }

  async pharmacyOrders(userId: string, status?: string) {
    const pharmacyId = await this.staff(userId);
    const rows = await this.db.query(
      `SELECT o.id, o.order_number AS "orderNumber", o.status, o.total_paise AS "totalPaise", o.created_at AS "createdAt", o.scheduled_for AS "scheduledFor", o.prescription_id IS NOT NULL AS "hasPrescription", o.prescription_id AS "prescriptionId", CASE WHEN o.status='placed' AND o.dispatch_mode='nearest' THEN GREATEST(COALESCE((SELECT max(h.created_at) FROM order_status_history h WHERE h.order_id=o.id AND h.status='placed'), o.created_at), COALESCE(o.offer_since, '-infinity')) + make_interval(secs => ${offerSeconds()}) END AS "offerExpiresAt",
              split_part(u.full_name,' ',1) AS "customerFirstName", o.delivery_pincode AS "deliveryPincode", o.payment_method AS "paymentMethod", o.delivery_mode AS "deliveryMode", o.delivery_fee_paise AS "deliveryFeePaise", CASE WHEN o.payment_method='cod' THEN o.total_paise ELSE 0 END AS "cashToCollectPaise",
              CASE WHEN o.delivery_mode='store' AND o.status IN ('pharmacy_confirmed','packing','ready_for_pickup','out_for_delivery') THEN o.delivery_address END AS "deliveryAddress", CASE WHEN o.delivery_mode='store' AND o.status IN ('pharmacy_confirmed','packing','ready_for_pickup','out_for_delivery') THEN u.mobile END AS "customerPhone"
         FROM orders o JOIN users u ON u.id=o.user_id WHERE o.pharmacy_id=$1 AND o.status <> 'awaiting_payment' AND ($2::text IS NULL OR o.status::text=$2) ORDER BY o.created_at DESC LIMIT 100`, [pharmacyId, status ?? null]);
    const ids = rows.map((r) => r.id);
    const items = ids.length ? await this.db.query(`SELECT order_id, name, quantity FROM order_items WHERE order_id = ANY($1::uuid[])`, [ids]) : [];
    return rows.map((r) => ({ ...r, items: items.filter((i) => i.order_id === r.id).map((i) => ({ name: i.name, quantity: i.quantity })) }));
  }

  async pharmacyAction(userId: string, id: string, action: string, note?: string) {
    const pharmacyId = await this.staff(userId);
    let refundId: string | null = null; let passed: Awaited<ReturnType<OrdersService['passOnTx']>> = null; let wrong: number | null = null;
    const out = await this.db.tx(async (c) => {
      const o = (await c.query(`SELECT * FROM orders WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE`, [id, pharmacyId])).rows[0];
      if (!o) throw new NotFoundException();
      const log = (status: string, n?: string) => c.query(`INSERT INTO order_status_history (order_id, status, note, actor_user_id) VALUES ($1,$2::text::order_status,$3,$4)`, [id, status, n ?? null, userId]);

      if (o.status === 'prescription_review') throw new BadRequestException('Check the prescription first. Approving or rejecting it decides this order.');
      if (action === 'accept') {
        if (o.status !== 'placed') throw new BadRequestException('Only new orders can be accepted');
        const items = (await c.query(`SELECT inventory_id, quantity FROM order_items WHERE order_id=$1`, [id])).rows;
        for (const i of items) { // confirmed order: deduct stock and clear the reservation
          const r = await c.query(`UPDATE pharmacy_inventory SET quantity = quantity - $2, reserved_quantity = reserved_quantity - $2 WHERE id=$1 AND quantity >= $2 AND reserved_quantity >= $2 RETURNING quantity`, [i.inventory_id, i.quantity]);
          if (!r.rowCount) throw new BadRequestException('Stock mismatch. Adjust inventory before accepting.');
          await c.query(`INSERT INTO stock_adjustments (inventory_id, delta, quantity_after, reason, actor_user_id) VALUES ($1,$2,$3,$4,$5)`, [i.inventory_id, -i.quantity, r.rows[0].quantity, `Order ${o.order_number} confirmed`, userId]);
        }
        await c.query(`UPDATE order_offers SET outcome='accepted', resolved_at=now() WHERE order_id=$1 AND outcome='offered'`, [id]);
        await c.query(`UPDATE orders SET status='pharmacy_confirmed', stock_deducted=true WHERE id=$1`, [id]); await log('pharmacy_confirmed', 'Pharmacy confirmed the order');
      } else if (action === 'reject' && o.dispatch_mode === 'nearest' && o.status === 'placed') {
        // The order is not cancelled: it moves on to the next nearest pharmacy, and is cancelled only when none is left.
        if (!note?.trim()) throw new BadRequestException('Give a reason');
        passed = await this.passOnTx(c, id, 'declined', userId, `declined it (${note.trim()})`);
      } else if (action === 'reject') {
        if (o.status !== 'placed') throw new BadRequestException('Only new orders can be rejected');
        if (!note?.trim()) throw new BadRequestException('Give the customer a reason');
        await this.release(c, id, userId, false);
        await c.query(`UPDATE orders SET status='cancelled', cancel_reason=$2 WHERE id=$1`, [id, `Rejected by pharmacy: ${note.trim()}`]); await log('cancelled', `Rejected by pharmacy: ${note.trim()}`);
        if (o.payment_status === 'paid') refundId = await this.payments.refundOrder(c, id, `Rejected by pharmacy: ${note.trim()}`, userId);
      } else if (action === 'packing') {
        if (o.status !== 'pharmacy_confirmed') throw new BadRequestException('Accept the order first');
        if (o.scheduled_for) { // a booked order is packed shortly before its window, so the delivery partner is not called early
          const from = new Date(new Date(o.scheduled_for).getTime() - SCHEDULE_PREP_LEAD_MIN * 60000);
          if (from > new Date()) throw new BadRequestException(`This order is booked for ${new Date(o.scheduled_for).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}. You can start packing from ${from.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}.`);
        }
        await c.query(`UPDATE orders SET status='packing' WHERE id=$1`, [id]); await log('packing', 'Medicines are being packed');
      } else if (action === 'ready') {
        if (o.status !== 'packing') throw new BadRequestException('Start packing first');
        if (o.delivery_mode === 'store') {
          // The store delivers this order itself: it never goes to TRYMED's delivery partners. The customer's code proves it was handed over.
          await c.query(`UPDATE orders SET status='ready_for_pickup', delivery_otp_enc=$2, delivery_otp_attempts=0 WHERE id=$1`, [id, encrypt(String(randomInt(0, 10000)).padStart(4, '0'))]);
          await log('ready_for_pickup', 'Packed. The store will deliver it to you');
        } else { await c.query(`UPDATE orders SET status='ready_for_pickup' WHERE id=$1`, [id]); await log('ready_for_pickup', 'Ready for pickup'); }
      } else if (['dispatch', 'deliver', 'fail'].includes(action)) {
        if (o.delivery_mode !== 'store') throw new BadRequestException('TRYMED delivery partners deliver this order');
        if (action === 'dispatch') {
          if (o.status !== 'ready_for_pickup') throw new BadRequestException('Pack the order first');
          await c.query(`UPDATE orders SET status='out_for_delivery' WHERE id=$1`, [id]); await log('out_for_delivery', 'Out for delivery with the store');
        } else if (o.status !== 'out_for_delivery') {
          throw new BadRequestException('Send the order out for delivery first');
        } else if (action === 'fail') {
          if (!note?.trim()) throw new BadRequestException('Give a reason');
          await c.query(`UPDATE orders SET status='delivery_failed', delivery_otp_enc=NULL WHERE id=$1`, [id]); await log('delivery_failed', `Delivery failed: ${note.trim()}`);
        } else {
          if (o.delivery_otp_attempts >= 5) throw new ForbiddenException('Too many wrong codes. Contact support.');
          if (!o.delivery_otp_enc || decrypt(o.delivery_otp_enc) !== (note ?? '').trim()) {
            await c.query(`UPDATE orders SET delivery_otp_attempts = delivery_otp_attempts + 1 WHERE id=$1`, [id]);
            wrong = Math.max(0, 4 - o.delivery_otp_attempts);
          } else {
            await c.query(`UPDATE orders SET status='delivered', delivered_at=now(), delivery_otp_enc=NULL, payment_status = CASE WHEN payment_method='cod' THEN 'cod_collected' ELSE payment_status END WHERE id=$1`, [id]); await log('delivered', 'Delivered');
          }
        }
      }
      return { ok: true };
    });
    // Wrong-code attempts are saved above, then reported here, so they count.
    if (wrong !== null) throw new BadRequestException(`Wrong code. ${wrong} attempt(s) left.`);
    if (refundId) await this.payments.dispatchRefund(refundId);
    if (passed) await this.afterPassOn(id, passed);
    return out;
  }
}
