import { agreementOkSql } from '../agreements/agreements';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'crypto';
import { DbService } from '../db/db.service';
import { decrypt, encrypt } from '../common/crypto';
import { sniffMime, StorageService, UploadedFileInfo } from '../common/storage';
import { earningFor, SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { LiveGateway } from './live.gateway';

const JOB_RADIUS_M = 5000;
const SPEED_MPS = 20_000 / 3600; // assumed 20 km/h average city speed: shown only as an estimate
const ACTIVE = ['accepted', 'picked_up', 'out_for_delivery'];

@Injectable()
export class DeliveryService {
  constructor(private readonly db: DbService, private readonly storage: StorageService, private readonly live: LiveGateway, private readonly settings: SettingsService, private readonly notes: NotificationsService) {}

  // ---------- registration ----------
  async register(userId: string, d: any) {
    if (await this.db.one(`SELECT 1 FROM delivery_partners WHERE user_id=$1`, [userId])) throw new ConflictException('You have already applied');
    const bank = d.bankAccount ? encrypt(d.bankAccount) : null;
    const r = await this.db.one<any>(`INSERT INTO delivery_partners (user_id, full_name, vehicle_type, vehicle_number, licence_number, service_pincode, bank_account_enc, bank_ifsc) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, status`,
      [userId, d.fullName, d.vehicleType, d.vehicleNumber ?? null, d.licenceNumber ?? null, d.servicePincode, bank, d.bankIfsc ?? null]);
    return r;
  }

  async uploadDocument(userId: string, kind: string, file?: UploadedFileInfo) {
    const p = await this.partner(userId, false);
    if (!['identity', 'driving_licence', 'vehicle_rc', 'profile_photo'].includes(kind)) throw new BadRequestException('Unknown document type');
    if (!file) throw new BadRequestException('Attach a file');
    const t = sniffMime(file.buffer); if (!t) throw new BadRequestException('Only PDF, JPG or PNG files are accepted');
    const key = await this.storage.save(file.buffer, t.ext);
    await this.db.query(`INSERT INTO delivery_partner_documents (partner_id, kind, storage_key, original_name, mime, size_bytes) VALUES ($1,$2,$3,$4,$5,$6)`, [p.id, kind, key, file.originalname.slice(0, 120), t.mime, file.size]);
    return { ok: true };
  }

  private async partner(userId: string, mustBeApproved = true) {
    const p = await this.db.one<any>(`SELECT id, status, is_online, full_name, ${agreementOkSql('delivery_partners')} AS agreement_ok FROM delivery_partners WHERE user_id=$1`, [userId]);
    if (!p) throw new ForbiddenException('Apply as a delivery partner first');
    if (mustBeApproved && p.status !== 'approved') throw new ForbiddenException('Your application is not approved yet');
    if (mustBeApproved && !p.agreement_ok) throw new ForbiddenException('Accept the delivery partner agreement first');
    return p as { id: string; status: string; is_online: boolean; full_name: string };
  }

  async me(userId: string) {
    const p = await this.db.one<any>(`SELECT id, full_name AS "fullName", vehicle_type AS "vehicleType", service_pincode AS "servicePincode", status, review_note AS "reviewNote", is_online AS "isOnline", is_demo AS "isDemo", ${agreementOkSql('delivery_partners')} AS "agreementOk", agreement_signed_at AS "agreementSignedAt", agreement_signed_name AS "agreementSignedName", agreement_grandfathered AS "agreementGrandfathered" FROM delivery_partners WHERE user_id=$1`, [userId]);
    if (!p) return { registered: false };
    const docs = await this.db.query(`SELECT kind FROM delivery_partner_documents WHERE partner_id=$1`, [p.id]);
    return { registered: true, ...p, documents: docs.map((x) => x.kind) };
  }

  // ---------- availability & location ----------
  async setOnline(userId: string, online: boolean, lat?: number, lng?: number) {
    const p = await this.partner(userId);
    if (online) {
      if (lat == null || lng == null) throw new BadRequestException('Location is needed to go online');
      await this.db.query(`UPDATE delivery_partners SET is_online=true, last_location=ST_SetSRID(ST_MakePoint($2,$3),4326)::geography, last_seen=now() WHERE id=$1`, [p.id, lng, lat]);
    } else {
      if (await this.db.one(`SELECT 1 FROM delivery_assignments WHERE partner_id=$1 AND status = ANY($2)`, [p.id, ACTIVE])) throw new BadRequestException('Finish or release your current delivery first');
      await this.db.query(`UPDATE delivery_partners SET is_online=false WHERE id=$1`, [p.id]);
    }
    return { isOnline: online };
  }

  async updateLocation(userId: string, lat: number, lng: number) {
    const p = await this.partner(userId);
    await this.db.query(`UPDATE delivery_partners SET last_location=ST_SetSRID(ST_MakePoint($2,$3),4326)::geography, last_seen=now() WHERE id=$1`, [p.id, lng, lat]);
    const a = await this.db.one<any>(`SELECT id, order_id FROM delivery_assignments WHERE partner_id=$1 AND status = ANY($2)`, [p.id, ACTIVE]);
    if (a) {
      await this.db.query(`INSERT INTO delivery_tracking (assignment_id, location) VALUES ($1, ST_SetSRID(ST_MakePoint($2,$3),4326)::geography)`, [a.id, lng, lat]);
      this.live.emit(a.order_id, 'location', { lat, lng, at: new Date().toISOString() });
    }
    return { ok: true };
  }

  // ---------- job pool ----------
  /** Privacy: no medicine names, no prescription data, no customer name or phone. Only what is needed to decide on a trip. */
  async jobs(userId: string) {
    const p = await this.partner(userId);
    if (!p.is_online) return [];
    if (await this.db.one(`SELECT 1 FROM delivery_assignments WHERE partner_id=$1 AND status = ANY($2)`, [p.id, ACTIVE])) return [];
    const st = await this.settings.get();
    const rows = await this.db.query(
      `SELECT o.id AS "orderId", o.order_number AS "orderNumber", ph.name AS "pharmacyName", ph.locality AS "pharmacyLocality",
              round(ST_Distance(ph.location, dp.last_location))::int AS "toPharmacyM",
              round(ST_Distance(ph.location, o.delivery_location))::int AS "toCustomerM",
              o.delivery_pincode AS "dropPincode", (o.payment_method='cod') AS "collectCash", CASE WHEN o.payment_method='cod' THEN o.total_paise ELSE 0 END AS "cashToCollectPaise", o.items_total_paise AS "itemsPaise"
         FROM orders o JOIN pharmacies ph ON ph.id=o.pharmacy_id, delivery_partners dp
        WHERE dp.id=$1 AND o.status='ready_for_pickup' AND o.delivery_mode='trymed' AND dp.last_location IS NOT NULL
          AND ST_DWithin(ph.location, dp.last_location, $2)
          AND NOT EXISTS (SELECT 1 FROM delivery_assignments a WHERE a.order_id=o.id AND a.status = ANY(ARRAY['accepted','picked_up','out_for_delivery','delivered']))
        ORDER BY ST_Distance(ph.location, dp.last_location) LIMIT 20`, [p.id, JOB_RADIUS_M]);
    return rows.map(({ itemsPaise, ...r }: any) => ({ ...r, earningPaise: earningFor(st, itemsPaise) }));
  }

  /** First partner to accept wins; the unique partial index makes a double-accept impossible even under concurrency. */
  async accept(userId: string, orderId: string) {
    const p = await this.partner(userId);
    if (!p.is_online) throw new BadRequestException('Go online to accept deliveries');
    const st = await this.settings.get();
    const res = await this.db.tx(async (c) => {
      if ((await c.query(`SELECT 1 FROM delivery_assignments WHERE partner_id=$1 AND status = ANY($2)`, [p.id, ACTIVE])).rowCount) throw new BadRequestException('You already have an active delivery');
      const o = (await c.query(`SELECT o.id, o.status, o.items_total_paise AS "itemsPaise", o.delivery_mode AS "deliveryMode", ST_DWithin(ph.location, dp.last_location, $3) AS near FROM orders o JOIN pharmacies ph ON ph.id=o.pharmacy_id, delivery_partners dp WHERE o.id=$1 AND dp.id=$2 FOR UPDATE OF o`, [orderId, p.id, JOB_RADIUS_M])).rows[0];
      if (!o) throw new NotFoundException();
      if (o.deliveryMode === 'store') throw new ConflictException('This pharmacy delivers its own orders');
      if (o.status !== 'ready_for_pickup') throw new ConflictException('This delivery is no longer available');
      if (!o.near) throw new BadRequestException('This pharmacy is too far from your location');
      try {
        await c.query('SAVEPOINT a');
        await c.query(`INSERT INTO delivery_assignments (order_id, partner_id, earning_paise) VALUES ($1,$2,$3)`, [orderId, p.id, earningFor(st, o.itemsPaise)]);
      } catch (e: any) { if (e.code === '23505') throw new ConflictException('Another partner just accepted this delivery'); throw e; }
      const otp = String(randomInt(0, 10000)).padStart(4, '0');
      await c.query(`UPDATE orders SET status='delivery_assigned', delivery_otp_enc=$2, delivery_otp_attempts=0 WHERE id=$1`, [orderId, encrypt(otp)]);
      await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'delivery_assigned','Delivery partner assigned')`, [orderId]);
      return { orderId };
    });
    this.live.emit(orderId, 'status', { status: 'delivery_assigned' });
    return res;
  }

  private async active(userId: string) {
    const p = await this.partner(userId);
    const a = await this.db.one<any>(`SELECT a.id, a.order_id, a.status FROM delivery_assignments a WHERE a.partner_id=$1 AND a.status = ANY($2)`, [p.id, ACTIVE]);
    return { p, a };
  }

  async current(userId: string) {
    const { a } = await this.active(userId);
    if (!a) return null;
    return this.db.one(
      `SELECT a.status AS "assignmentStatus", o.id AS "orderId", o.order_number AS "orderNumber", ph.name AS "pharmacyName", ph.address_line AS "pharmacyAddress", ph.locality AS "pharmacyLocality",
              ST_Y(ph.location::geometry) AS "pharmacyLat", ST_X(ph.location::geometry) AS "pharmacyLng",
              o.delivery_address AS "dropAddress", ST_Y(o.delivery_location::geometry) AS "dropLat", ST_X(o.delivery_location::geometry) AS "dropLng",
              split_part(u.full_name,' ',1) AS "customerFirstName", CASE WHEN a.status IN ('picked_up','out_for_delivery') THEN u.mobile END AS "customerPhone", (o.payment_method='cod') AS "collectCash", CASE WHEN o.payment_method='cod' THEN o.total_paise ELSE 0 END AS "cashToCollectPaise", a.earning_paise AS "earningPaise"
         FROM delivery_assignments a JOIN orders o ON o.id=a.order_id JOIN pharmacies ph ON ph.id=o.pharmacy_id JOIN users u ON u.id=o.user_id WHERE a.id=$1`, [a.id]);
  }

  async step(userId: string, action: 'pickup' | 'start') {
    const { a } = await this.active(userId);
    if (!a) throw new NotFoundException('No active delivery');
    const [from, to, ord, note] = action === 'pickup' ? ['accepted', 'picked_up', 'picked_up', 'Picked up from the pharmacy'] : ['picked_up', 'out_for_delivery', 'out_for_delivery', 'Out for delivery'];
    if (a.status !== from) throw new BadRequestException(action === 'pickup' ? 'Already picked up' : 'Pick up the order first');
    await this.db.tx(async (c) => {
      // The customer may cancel until pickup: lock the order and make sure it is still in the state this step expects.
      const cur = (await c.query(`SELECT status FROM orders WHERE id=$1 FOR UPDATE`, [a.order_id])).rows[0];
      if (!cur || cur.status !== (action === 'pickup' ? 'delivery_assigned' : 'picked_up')) throw new ConflictException(cur?.status === 'cancelled' ? 'The customer cancelled this order. Do not collect it.' : 'This order has changed. Refresh your deliveries.');
      await c.query(`UPDATE delivery_assignments SET status=$2, picked_up_at = COALESCE(picked_up_at, CASE WHEN $2='picked_up' THEN now() END) WHERE id=$1`, [a.id, to]);
      await c.query(`UPDATE orders SET status=$2::order_status WHERE id=$1`, [a.order_id, ord]);
      await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,$2::order_status,$3)`, [a.order_id, ord, note]);
    });
    this.live.emit(a.order_id, 'status', { status: ord });
    return { status: ord };
  }

  async deliver(userId: string, otp: string) {
    const { a } = await this.active(userId);
    if (!a || a.status !== 'out_for_delivery') throw new BadRequestException('Start the delivery first');
    const out = await this.db.tx(async (c) => {
      const o = (await c.query(`SELECT * FROM orders WHERE id=$1 FOR UPDATE`, [a.order_id])).rows[0];
      if (o.delivery_otp_attempts >= 5) throw new ForbiddenException('Too many wrong codes. Contact support.');
      if (!o.delivery_otp_enc || decrypt(o.delivery_otp_enc) !== otp) {
        await c.query(`UPDATE orders SET delivery_otp_attempts = delivery_otp_attempts + 1 WHERE id=$1`, [o.id]);
        return { ok: false as const, left: 4 - o.delivery_otp_attempts };
      }
      await c.query(`UPDATE delivery_assignments SET status='delivered', delivered_at=now() WHERE id=$1`, [a.id]);
      await c.query(`UPDATE orders SET status='delivered', delivered_at=now(), delivery_otp_enc=NULL, payment_status = CASE WHEN payment_method='cod' THEN 'cod_collected' ELSE payment_status END WHERE id=$1`, [o.id]);
      await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'delivered','Delivered')`, [o.id]);
      return { ok: true as const };
    });
    // Committed either way. (Wrong-code attempts must persist, so they are returned, not thrown, inside the transaction.)
    if (!out.ok) throw new BadRequestException(`Wrong code. ${Math.max(0, out.left)} attempt(s) left.`);
    this.live.emit(a.order_id, 'status', { status: 'delivered' });
    return { status: 'delivered' };
  }

  async fail(userId: string, reason: string) {
    const { a } = await this.active(userId);
    if (!a || !['picked_up', 'out_for_delivery'].includes(a.status)) throw new BadRequestException('Only a delivery in progress can be reported as failed');
    await this.db.tx(async (c) => {
      await c.query(`UPDATE delivery_assignments SET status='failed', failure_reason=$2 WHERE id=$1`, [a.id, reason.trim()]);
      await c.query(`UPDATE orders SET status='delivery_failed', delivery_otp_enc=NULL WHERE id=$1`, [a.order_id]);
      await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'delivery_failed',$2)`, [a.order_id, `Delivery failed: ${reason.trim()}`]);
    });
    this.live.emit(a.order_id, 'status', { status: 'delivery_failed' });
    return { status: 'delivery_failed' };
  }

  /** Allowed only before pickup; the order returns to the pool. */
  async release(userId: string) {
    const { a } = await this.active(userId);
    if (!a || a.status !== 'accepted') throw new BadRequestException('You can only release a delivery before pickup');
    await this.db.tx(async (c) => {
      await c.query(`UPDATE delivery_assignments SET status='released' WHERE id=$1`, [a.id]);
      await c.query(`UPDATE orders SET status='ready_for_pickup', delivery_otp_enc=NULL, delivery_otp_attempts=0 WHERE id=$1`, [a.order_id]);
      await c.query(`INSERT INTO order_status_history (order_id, status, note) VALUES ($1,'ready_for_pickup','Delivery partner released the job; finding another partner')`, [a.order_id]);
    });
    this.live.emit(a.order_id, 'status', { status: 'ready_for_pickup' });
    return { ok: true };
  }

  /** Cash the partner has collected on COD orders and not yet handed over (as recorded by finance). */
  async cash(userId: string) {
    const r = await this.db.one<any>(`SELECT
        COALESCE((SELECT sum(o.total_paise) FROM delivery_assignments a JOIN orders o ON o.id=a.order_id WHERE a.partner_id=dp.id AND a.status='delivered' AND o.payment_method='cod'),0)::bigint AS collected,
        COALESCE((SELECT sum(d.amount_paise) FROM cod_deposits d WHERE d.partner_id=dp.id),0)::bigint AS deposited
      FROM delivery_partners dp WHERE dp.user_id=$1`, [userId]);
    if (!r) throw new NotFoundException('Not a delivery partner');
    return { collectedPaise: Number(r.collected), depositedPaise: Number(r.deposited), outstandingPaise: Number(r.collected) - Number(r.deposited) };
  }

  async earnings(userId: string) {
    const p = await this.partner(userId);
    const sum = (since: string) => this.db.one<any>(`SELECT COALESCE(sum(earning_paise),0)::int AS paise, count(*)::int AS trips FROM delivery_assignments WHERE partner_id=$1 AND status='delivered' AND delivered_at >= ${since}`, [p.id]);
    const [today, week] = await Promise.all([sum(`date_trunc('day', now())`), sum(`date_trunc('day', now()) - interval '6 days'`)]);
    const recent = await this.db.query(`SELECT o.order_number AS "orderNumber", a.earning_paise AS "earningPaise", a.delivered_at AS "deliveredAt" FROM delivery_assignments a JOIN orders o ON o.id=a.order_id WHERE a.partner_id=$1 AND a.status='delivered' ORDER BY a.delivered_at DESC LIMIT 20`, [p.id]);
    return { today, week, recent };
  }

  // ---------- customer tracking ----------
  async tracking(userId: string, orderId: string) {
    const o = await this.db.one<any>(
      `SELECT o.id, o.status, o.delivery_otp_enc, o.delivery_mode AS "deliveryMode", ph.contact_number AS "storePhone", ph.name AS "pharmacyName", ST_Y(ph.location::geometry) AS "pharmacyLat", ST_X(ph.location::geometry) AS "pharmacyLng",
              ST_Y(o.delivery_location::geometry) AS "dropLat", ST_X(o.delivery_location::geometry) AS "dropLng"
         FROM orders o JOIN pharmacies ph ON ph.id=o.pharmacy_id WHERE o.id=$1 AND o.user_id=$2`, [orderId, userId]);
    if (!o) throw new NotFoundException();
    const a = await this.db.one<any>(
      `SELECT split_part(dp.full_name,' ',1) AS "partnerFirstName", dp.vehicle_type AS "vehicleType", pu.mobile AS "partnerPhone",
              (SELECT ST_Y(t.location::geometry) FROM delivery_tracking t WHERE t.assignment_id=a.id ORDER BY t.id DESC LIMIT 1) AS lat,
              (SELECT ST_X(t.location::geometry) FROM delivery_tracking t WHERE t.assignment_id=a.id ORDER BY t.id DESC LIMIT 1) AS lng,
              (SELECT t.created_at FROM delivery_tracking t WHERE t.assignment_id=a.id ORDER BY t.id DESC LIMIT 1) AS "updatedAt", a.status
         FROM delivery_assignments a JOIN delivery_partners dp ON dp.id=a.partner_id JOIN users pu ON pu.id=dp.user_id WHERE a.order_id=$1 AND a.status = ANY(ARRAY['accepted','picked_up','out_for_delivery','delivered']) LIMIT 1`, [orderId]);
    let etaMinutes: number | null = null;
    if (a && a.lat != null && ['accepted', 'picked_up', 'out_for_delivery'].includes(a.status)) {
      const target = a.status === 'accepted' ? [o.pharmacyLat, o.pharmacyLng] : [o.dropLat, o.dropLng];
      const d = (await this.db.one<any>(`SELECT ST_Distance(ST_SetSRID(ST_MakePoint($1,$2),4326)::geography, ST_SetSRID(ST_MakePoint($3,$4),4326)::geography) AS m`, [a.lng, a.lat, target[1], target[0]])).m;
      etaMinutes = Math.max(1, Math.round(d / SPEED_MPS / 60)) + (a.status === 'accepted' ? Math.max(1, Math.round((await this.db.one<any>(`SELECT ST_Distance(ST_SetSRID(ST_MakePoint($1,$2),4326)::geography, ST_SetSRID(ST_MakePoint($3,$4),4326)::geography) AS m`, [o.pharmacyLng, o.pharmacyLat, o.dropLng, o.dropLat])).m / SPEED_MPS / 60)) : 0);
    }
    const store = o.deliveryMode === 'store';
    const showOtp = (store ? ['ready_for_pickup', 'out_for_delivery'] : ['delivery_assigned', 'picked_up', 'out_for_delivery']).includes(o.status) && o.delivery_otp_enc;
    return {
      status: o.status, pharmacy: { name: o.pharmacyName, lat: o.pharmacyLat, lng: o.pharmacyLng }, drop: { lat: o.dropLat, lng: o.dropLng },
      // The partner's position is only shared while the delivery is in progress, never after it is delivered.
      partner: a ? (() => { const live = ['accepted', 'picked_up', 'out_for_delivery'].includes(a.status); return { firstName: a.partnerFirstName, vehicleType: a.vehicleType, phone: live ? a.partnerPhone : null, canChat: live, lat: live ? a.lat : null, lng: live ? a.lng : null, updatedAt: live ? a.updatedAt : null }; })() : null,
      storeDelivery: store ? { name: o.pharmacyName, phone: ['ready_for_pickup', 'out_for_delivery'].includes(o.status) ? o.storePhone : null } : null,
      etaMinutes, etaIsEstimate: true, deliveryCode: showOtp ? decrypt(o.delivery_otp_enc) : null,
    };
  }

  // ---------- customer <-> partner chat (only while the delivery is in progress) ----------
  private async chatOrder(userId: string, side: 'customer' | 'partner', orderId?: string) {
    if (side === 'partner') {
      const { a } = await this.active(userId);
      if (!a) throw new NotFoundException('No active delivery');
      return a.order_id as string;
    }
    const r = await this.db.one<any>(
      `SELECT o.id FROM orders o JOIN delivery_assignments a ON a.order_id=o.id AND a.status = ANY($3) WHERE o.id=$1 AND o.user_id=$2`, [orderId, userId, ACTIVE]);
    if (!r) throw new NotFoundException('Chat is available only while a delivery partner is on the way');
    return r.id as string;
  }
  /** Push + notification-centre entry for the other person. The text is not copied into the alert (it shows on lock screens); at most one alert a minute per person. */
  private async notifyChat(orderId: string, from: 'customer' | 'partner') {
    try {
      const r = await this.db.one<any>(
        `SELECT o.user_id AS "customerId", dp.user_id AS "partnerUserId", split_part(cu.full_name,' ',1) AS "customerName", split_part(dp.full_name,' ',1) AS "partnerName"
           FROM orders o JOIN users cu ON cu.id=o.user_id JOIN delivery_assignments a ON a.order_id=o.id AND a.status = ANY($2) JOIN delivery_partners dp ON dp.id=a.partner_id WHERE o.id=$1`, [orderId, ACTIVE]);
      if (!r) return;
      const to = from === 'customer' ? r.partnerUserId : r.customerId;
      const link = from === 'customer' ? '/delivery' : `/orders/${orderId}`;
      if (await this.db.one(`SELECT 1 FROM notifications WHERE user_id=$1 AND kind='chat' AND link=$2 AND created_at > now() - interval '60 seconds'`, [to, link])) return;
      await this.notes.notify(to, 'chat', from === 'customer' ? `${r.customerName || 'Customer'} sent you a message` : `${r.partnerName || 'Your delivery partner'} sent you a message`, 'Open the app to read and reply.', link);
    } catch { /* an alert failure must never block the message itself */ }
  }
  async chatList(userId: string, side: 'customer' | 'partner', orderId?: string) {
    const id = await this.chatOrder(userId, side, orderId);
    const rows = await this.db.query<any>(`SELECT id, sender_kind AS "from", body, created_at AS "at" FROM delivery_messages WHERE order_id=$1 ORDER BY id DESC LIMIT 100`, [id]);
    return rows.reverse().map((m) => ({ ...m, mine: m.from === side }));
  }
  async chatSend(userId: string, side: 'customer' | 'partner', body: string, orderId?: string) {
    const text = (body ?? '').trim();
    if (!text || text.length > 500) throw new BadRequestException('Write a message up to 500 characters');
    const id = await this.chatOrder(userId, side, orderId);
    const n = await this.db.one<any>(`SELECT count(*)::int AS c FROM delivery_messages WHERE order_id=$1 AND sender_user_id=$2`, [id, userId]);
    if (n.c >= 40) throw new BadRequestException('Message limit reached for this delivery. Please call instead.');
    await this.db.query(`INSERT INTO delivery_messages (order_id, sender_user_id, sender_kind, body) VALUES ($1,$2,$3,$4)`, [id, userId, side, text]);
    this.live.emit(id, 'chat', {});
    await this.notifyChat(id, side);
    return { ok: true };
  }

  // ---------- admin ----------
  partners() {
    return this.db.query(`SELECT dp.id, dp.full_name AS "fullName", dp.vehicle_type AS "vehicleType", dp.service_pincode AS "servicePincode", dp.status, dp.is_online AS "isOnline", dp.is_demo AS "isDemo", dp.agreement_signed_at AS "agreementSignedAt", dp.agreement_signed_name AS "agreementSignedName", dp.agreement_grandfathered AS "agreementGrandfathered", dp.created_at AS "createdAt",
        (SELECT array_agg(kind) FROM delivery_partner_documents d WHERE d.partner_id=dp.id) AS documents FROM delivery_partners dp ORDER BY dp.created_at DESC LIMIT 100`);
  }
  async decide(adminId: string, id: string, decision: string, note?: string) {
    if (['rejected', 'suspended'].includes(decision) && !note?.trim()) throw new BadRequestException('Give a reason');
    if (decision === 'approved') {
      const docs = (await this.db.query(`SELECT kind FROM delivery_partner_documents WHERE partner_id=$1`, [id])).map((r) => r.kind);
      const p = await this.db.one<any>(`SELECT is_demo FROM delivery_partners WHERE id=$1`, [id]);
      if (!p) throw new NotFoundException();
      if (!p.is_demo && !(docs.includes('identity') && docs.includes('driving_licence'))) throw new BadRequestException('Identity and driving licence documents are required before approval');
    }
    const r = await this.db.one(`UPDATE delivery_partners SET status=$2::text::partner_status, review_note=$3, reviewed_by=$4, is_online = CASE WHEN $2::text='approved' THEN is_online ELSE false END WHERE id=$1 RETURNING id`, [id, decision, note ?? null, adminId]);
    if (!r) throw new NotFoundException();
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,$2,'delivery_partner',$3)`, [adminId, `delivery_partner.${decision}`, id]);
    const pu = await this.db.one<any>(`SELECT user_id FROM delivery_partners WHERE id=$1`, [id]);
    if (pu) await this.notes.notify(pu.user_id, 'partner', decision === 'approved' ? 'You are approved as a delivery partner' : 'Update on your delivery partner application', decision === 'approved' ? 'You can go online and accept deliveries.' : 'Open the app to see the decision.', '/delivery');
    return { ok: true };
  }
}
