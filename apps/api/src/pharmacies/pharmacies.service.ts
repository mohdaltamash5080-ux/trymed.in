import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { DemandService } from '../settings/settings.service';
import { estimateDeliveryMinutes, hoursToday, isOpenWithHours } from '../common/eligibility';

export interface NearbyResult {
  serviceable: boolean;
  message?: string;
  pharmacies: any[];
}

@Injectable()
export class PharmaciesService {
  constructor(private readonly db: DbService, private readonly demand: DemandService) {}

  async nearby(lat: number, lng: number, limit = 12): Promise<NearbyResult> {
    // Only approved, order-accepting pharmacies whose own coverage radius includes the point.
    const rows = await this.db.query(
      `SELECT p.id, p.name, p.locality, p.pincode, p.photo_url, p.is_demo,
              p.opens_at::text AS opens_at, p.closes_at::text AS closes_at, p.weekly_hours, p.special_days,
              p.pharmacist_available, p.open_order_count, p.avg_prep_minutes,
              p.delivery_radius_m,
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
    const pharmacies = rows.map((r) => ({
      id: r.id,
      name: r.name,
      locality: r.locality,
      pincode: r.pincode,
      photoUrl: r.photo_url,
      distanceMeters: r.distance_m,
      opensAt: hoursToday(r.opens_at, r.closes_at, r.weekly_hours, r.special_days).from,
      closesAt: hoursToday(r.opens_at, r.closes_at, r.weekly_hours, r.special_days).to,
      openNow: isOpenWithHours(hoursToday(r.opens_at, r.closes_at, r.weekly_hours, r.special_days)),
      closedToday: !hoursToday(r.opens_at, r.closes_at, r.weekly_hours, r.special_days).open,
      pharmacistAvailable: r.pharmacist_available,
      estimatedDeliveryMinutes: estimateDeliveryMinutes(r) + extra,
      isDemo: r.is_demo,
      rating: null, // no genuine ratings exist yet; never fabricated
    }));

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
