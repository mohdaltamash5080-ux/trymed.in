import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { DemandService } from '../settings/settings.service';
import { hoursToday, isOpenWithHours } from '../common/eligibility';
import { estimateSeconds, etaMinutes, RoutingService } from '../common/dispatch';

export interface NearbyResult {
  serviceable: boolean;
  message?: string;
  pharmacies: any[];
}

@Injectable()
export class PharmaciesService {
  constructor(private readonly db: DbService, private readonly demand: DemandService, private readonly routing: RoutingService) {}

  async nearby(lat: number, lng: number, limit = 12): Promise<NearbyResult> {
    // Only approved, order-accepting pharmacies whose own coverage radius includes the point.
    const rows = await this.db.query(
      `SELECT p.id, p.name, p.locality, p.pincode, p.photo_url, p.is_demo, p.delivery_mode,
              p.opens_at::text AS opens_at, p.closes_at::text AS closes_at, p.weekly_hours, p.special_days,
              p.pharmacist_available, p.open_order_count, p.avg_prep_minutes,
              p.delivery_radius_m, ST_Y(p.location::geometry) AS plat, ST_X(p.location::geometry) AS plng,
              ST_Distance(p.location, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography)::int AS distance_m
         FROM pharmacies p
        WHERE p.verification_status = 'approved'
          AND p.accepting_orders
          AND EXISTS (SELECT 1 FROM pharmacy_licences l WHERE l.pharmacy_id = p.id AND l.valid_until >= CURRENT_DATE)
          AND ST_DWithin(p.location, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography, p.delivery_radius_m)
        ORDER BY distance_m ASC
        LIMIT $3`,
      [lat, lng, limit],
    );

    const extra = (await this.demand.current()).extraMinutes;
    // Open pharmacies are ranked by how soon the order would reach the customer (road time when Google is set up, otherwise straight-line).
    const openRows = rows.filter((r) => isOpenWithHours(hoursToday(r.opens_at, r.closes_at, r.weekly_hours, r.special_days))).slice(0, 8);
    const legs = await this.routing.legs({ lat, lng }, openRows.map((r) => ({ id: r.id, lat: Number(r.plat), lng: Number(r.plng), distanceM: r.distance_m })));
    // Real customer ratings only. An average is shown once a pharmacy has at least 3, so one review does not decide it.
    const rated = new Map<string, { avg: number; count: number }>();
    if (rows.length) for (const x of await this.db.query<any>(`SELECT pharmacy_id, round(avg(pharmacy_stars)::numeric,1)::float AS avg, count(*)::int AS count FROM order_ratings WHERE pharmacy_stars IS NOT NULL AND pharmacy_id = ANY($1::uuid[]) GROUP BY pharmacy_id HAVING count(*) >= 3`, [rows.map((r) => r.id)])) rated.set(x.pharmacy_id, x);
    const pharmacies = rows.map((r) => ({
      id: r.id,
      name: r.name,
      locality: r.locality,
      pincode: r.pincode,
      photoUrl: r.photo_url,
      distanceMeters: legs.get(r.id)?.distanceM ?? r.distance_m,
      opensAt: hoursToday(r.opens_at, r.closes_at, r.weekly_hours, r.special_days).from,
      closesAt: hoursToday(r.opens_at, r.closes_at, r.weekly_hours, r.special_days).to,
      openNow: isOpenWithHours(hoursToday(r.opens_at, r.closes_at, r.weekly_hours, r.special_days)),
      closedToday: !hoursToday(r.opens_at, r.closes_at, r.weekly_hours, r.special_days).open,
      pharmacistAvailable: r.pharmacist_available,
      estimatedDeliveryMinutes: etaMinutes(legs.get(r.id)?.seconds ?? estimateSeconds(r.distance_m), r.avg_prep_minutes, r.open_order_count) + extra,
      etaSource: legs.get(r.id)?.source ?? 'estimate',
      isDemo: r.is_demo,
      deliveryMode: r.delivery_mode === 'store' ? 'store' : 'trymed',
      rating: rated.get(r.id)?.avg ?? null, // only real customer ratings, shown from 3 ratings up; never fabricated
      ratingCount: rated.get(r.id)?.count ?? 0,
    }));

    pharmacies.sort((a, b) => Number(b.openNow) - Number(a.openNow) || (a.openNow ? a.estimatedDeliveryMinutes - b.estimatedDeliveryMinutes : a.distanceMeters - b.distanceMeters));
    const open = pharmacies.filter((p) => p.openNow);
    if (open.length === 0) {
      return {
        serviceable: false,
        message: pharmacies.length
          ? 'Pharmacies near you are currently closed. Please check back during their opening hours.'
          : 'We do not deliver to this location yet.',
        pharmacies,
      };
    }
    return { serviceable: true, pharmacies };
  }

  async byPincode(pincode: string) {
    return this.db.one(
      `SELECT s.pincode, s.locality, s.is_active,
              ST_Y(ST_Centroid(ST_Collect(p.location::geometry))) AS lat,
              ST_X(ST_Centroid(ST_Collect(p.location::geometry))) AS lng
         FROM service_areas s
         LEFT JOIN pharmacies p ON p.pincode = s.pincode AND p.verification_status = 'approved'
        WHERE s.pincode = $1
        GROUP BY s.pincode, s.locality, s.is_active`,
      [pincode],
    );
  }
}
