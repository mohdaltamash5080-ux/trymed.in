export interface PharmacyRow {
  verification_status: string;
  accepting_orders: boolean;
  distance_m: number;
  delivery_radius_m: number;
  opens_at: string; // HH:MM[:SS]
  closes_at: string;
  open_order_count: number;
  avg_prep_minutes: number;
}

function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/** minutes since midnight in India Standard Time */
export function istMinutes(now: Date = new Date()): number {
  const ist = new Date(now.getTime() + (5 * 60 + 30) * 60000);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}

export function isOpenNow(opens: string, closes: string, nowMin = istMinutes()): boolean {
  const o = toMinutes(opens);
  const c = toMinutes(closes);
  return o <= c ? nowMin >= o && nowMin < c : nowMin >= o || nowMin < c;
}

export function isEligible(p: PharmacyRow): boolean {
  return p.verification_status === 'approved' && p.distance_m <= p.delivery_radius_m;
}

/** Transparent estimate: prep time + queue + travel at ~18 km/h. Shown as an estimate, not a promise. */
export function estimateDeliveryMinutes(p: Pick<PharmacyRow, 'distance_m' | 'open_order_count' | 'avg_prep_minutes'>): number {
  const travel = Math.ceil((p.distance_m / 1000) / 18 * 60);
  const queue = Math.min(p.open_order_count, 10) * 1;
  return Math.max(10, p.avg_prep_minutes + queue + travel + 2);
}
