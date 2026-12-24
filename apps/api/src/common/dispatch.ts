import { agreementOkSql } from '../agreements/agreements';
import { Injectable, Logger } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DbService } from '../db/db.service';
import { NotificationsService } from '../notifications/notifications.service';
import { hoursToday, isOpenWithHours } from './eligibility';

/** Seconds a pharmacy has to accept an order that was offered to it before it moves to the next nearest one. */
export const offerSeconds = () => Math.max(15, Number(process.env.DISPATCH_OFFER_SECONDS) || 60);
/** How many pharmacies one order may be offered to before it is cancelled. */
export const maxOffers = () => Math.max(1, Number(process.env.DISPATCH_MAX_OFFERS) || 5);

export interface Leg { distanceM: number; seconds: number; source: 'road' | 'estimate' }
export interface Point { lat: number; lng: number }
export interface Candidate {
  id: string; name: string; locality: string | null; pincode: string | null;
  distanceM: number; travelSeconds: number; etaMinutes: number; source: 'road' | 'estimate';
  itemsTotalPaise: number;
}

/** Same speed the home page has always used for its estimate: about 18 km/h on city roads. */
export const estimateSeconds = (distanceM: number) => Math.ceil((distanceM / 1000) / 18 * 3600);
/** Preparation + queue + ride + 2 minutes of hand-over. Shown as an estimate, never as a promise. */
export const etaMinutes = (travelSeconds: number, prep: number, openOrders: number) => Math.max(10, (prep || 8) + Math.min(openOrders || 0, 10) + Math.ceil(travelSeconds / 60) + 2);

/**
 * Travel time from the customer to each pharmacy. With GOOGLE_MAPS_SERVER_KEY it asks Google's Routes API (two-wheeler, because most
 * deliveries are by bike); without a key, or if Google does not answer in time, it falls back to the straight-line distance, so ordering never stops.
 */
@Injectable()
export class RoutingService {
  private readonly log = new Logger('Routing');
  private cache = new Map<string, { at: number; leg: Leg }>();
  get enabled() { return !!process.env.GOOGLE_MAPS_SERVER_KEY; }

  async legs(origin: Point, dests: { id: string; lat: number; lng: number; distanceM: number }[]): Promise<Map<string, Leg>> {
    const out = new Map<string, Leg>();
    const guess = (d: { distanceM: number }): Leg => ({ distanceM: d.distanceM, seconds: estimateSeconds(d.distanceM), source: 'estimate' });
    const ttl = 10 * 60_000; const now = Date.now();
    const okey = `${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}`;
    const need: typeof dests = [];
    for (const d of dests) {
      const hit = this.cache.get(`${okey}|${d.id}`);
      if (hit && now - hit.at < ttl) out.set(d.id, hit.leg); else need.push(d);
    }
    if (need.length && this.enabled) await this.askGoogle(origin, need, out);
    for (const d of need) {
      if (!out.has(d.id)) out.set(d.id, guess(d)); // estimates are cheap, so they are never cached: Google takes over as soon as it answers
      else this.cache.set(`${okey}|${d.id}`, { at: now, leg: out.get(d.id)! });
    }
    if (this.cache.size > 5000) { for (const k of [...this.cache.keys()].slice(0, 2500)) this.cache.delete(k); }
    return out;
  }

  /** Customer is the origin because the ride is pharmacy → customer; Google returns one row per pair. */
  private async askGoogle(origin: Point, dests: { id: string; lat: number; lng: number }[], out: Map<string, Leg>) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 3000);
    try {
      const res = await fetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': process.env.GOOGLE_MAPS_SERVER_KEY!, 'X-Goog-FieldMask': 'originIndex,destinationIndex,duration,distanceMeters,status,condition' },
        body: JSON.stringify({
          origins: dests.map((d) => ({ waypoint: { location: { latLng: { latitude: d.lat, longitude: d.lng } } } })),
          destinations: [{ waypoint: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } } }],
          travelMode: 'TWO_WHEELER',
        }),
      });
      if (!res.ok) { this.log.warn(`Google Routes answered ${res.status}; using straight-line estimates.`); return; }
      const rows: any[] = await res.json();
      for (const r of Array.isArray(rows) ? rows : []) {
        const d = dests[r.originIndex]; const secs = parseInt(String(r.duration ?? '').replace('s', ''), 10);
        if (!d || r.condition !== 'ROUTE_EXISTS' || !Number.isFinite(secs) || typeof r.distanceMeters !== 'number') continue;
        out.set(d.id, { distanceM: r.distanceMeters, seconds: secs, source: 'road' });
      }
    } catch (e: any) { this.log.warn(`Google Routes unavailable (${e.name === 'AbortError' ? 'timed out' : e.message}); using straight-line estimates.`); }
    finally { clearTimeout(timer); }
  }
}

type Q = Pick<PoolClient, 'query'>;

@Injectable()
export class DispatchService {
  constructor(private readonly db: DbService, readonly routing: RoutingService, private readonly notes: NotificationsService) {}

  /**
   * Pharmacies that can take this order right now, fastest first. A pharmacy qualifies when it is approved, taking orders, licensed, open, delivers to the
   * customer's point, and has every item in stock. Pharmacies in `exclude` (already offered this order) are skipped.
   */
  async rank(c: Q, to: Point, items: { medicineId: string; quantity: number }[], opts: { exclude?: string[]; limit?: number } = {}): Promise<Candidate[]> {
    if (!items.length) return [];
    const rows = (await c.query(
      `SELECT p.id, p.name, p.locality, p.pincode, p.opens_at::text AS opens_at, p.closes_at::text AS closes_at, p.weekly_hours, p.special_days, p.avg_prep_minutes, p.open_order_count,
              ST_Y(p.location::geometry) AS lat, ST_X(p.location::geometry) AS lng,
              ST_Distance(p.location, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography)::int AS distance_m,
              sum(i.selling_price_paise * r.q)::bigint AS items_total
         FROM pharmacies p
         JOIN unnest($4::uuid[], $5::int[]) AS r(mid, q) ON true
         JOIN pharmacy_inventory i ON i.pharmacy_id = p.id AND i.medicine_id = r.mid AND i.is_available AND i.quantity - i.reserved_quantity >= r.q
        WHERE p.verification_status = 'approved' AND p.accepting_orders AND ${agreementOkSql('p')}
          AND EXISTS (SELECT 1 FROM pharmacy_licences l WHERE l.pharmacy_id = p.id AND l.valid_until >= CURRENT_DATE)
          AND ST_DWithin(p.location, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography, p.delivery_radius_m)
          AND p.id <> ALL($3::uuid[])
        GROUP BY p.id
       HAVING count(*) = $6
        ORDER BY distance_m ASC
        LIMIT 20`,
      [to.lat, to.lng, opts.exclude ?? [], items.map((i) => i.medicineId), items.map((i) => i.quantity), items.length])).rows;
    const open = rows.filter((r) => isOpenWithHours(hoursToday(r.opens_at, r.closes_at, r.weekly_hours, r.special_days))).slice(0, 8);
    const legs = await this.routing.legs(to, open.map((r) => ({ id: r.id, lat: Number(r.lat), lng: Number(r.lng), distanceM: r.distance_m })));
    const ranked = open.map((r): Candidate => {
      const leg = legs.get(r.id)!;
      return { id: r.id, name: r.name, locality: r.locality, pincode: r.pincode, distanceM: leg.distanceM, travelSeconds: leg.seconds, etaMinutes: etaMinutes(leg.seconds, r.avg_prep_minutes, r.open_order_count), source: leg.source, itemsTotalPaise: Number(r.items_total) };
    });
    ranked.sort((a, b) => a.etaMinutes - b.etaMinutes || a.distanceM - b.distanceM);
    return ranked.slice(0, opts.limit ?? 8);
  }

  /** Inventory rows (with live prices) a pharmacy would sell for these items; locks them so a parallel order cannot take the stock. */
  async lines(c: Q, pharmacyId: string, items: { medicineId: string; quantity: number }[]) {
    const out: { inventoryId: string; medicineId: string; name: string; qty: number; price: number; mrp: number; rx: boolean }[] = [];
    for (const it of items) {
      const r = (await c.query(
        `SELECT i.id, i.selling_price_paise, i.mrp_paise, m.name, m.requires_prescription FROM pharmacy_inventory i JOIN medicines m ON m.id=i.medicine_id
          WHERE i.pharmacy_id=$1 AND i.medicine_id=$2 AND i.is_available AND i.quantity - i.reserved_quantity >= $3 AND m.is_active FOR UPDATE OF i`, [pharmacyId, it.medicineId, it.quantity])).rows[0];
      if (!r) return null;
      out.push({ inventoryId: r.id, medicineId: it.medicineId, name: r.name, qty: it.quantity, price: r.selling_price_paise, mrp: r.mrp_paise, rx: r.requires_prescription });
    }
    return out;
  }

  /** Tells everyone who works at the pharmacy that an order is waiting for an answer. */
  async notifyPharmacy(pharmacyId: string, orderId: string, orderNumber: string, rxReview = false) {
    const staff = await this.db.query(`SELECT DISTINCT user_id FROM pharmacy_staff WHERE pharmacy_id=$1`, [pharmacyId]);
    const secs = offerSeconds();
    await Promise.all(staff.map((s: any) => this.notes.notify(s.user_id, 'order', rxReview ? `Prescription order ${orderNumber}` : `New order ${orderNumber}`, rxReview ? 'Check the prescription, then approve or reject the order.' : `Accept it within ${secs} seconds or it goes to the next nearest pharmacy.`, rxReview ? '/partner/prescriptions' : '/partner/orders').catch(() => {})));
  }
}
