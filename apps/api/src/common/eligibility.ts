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

export const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type DayKey = (typeof DAYS)[number];
export interface DayHours { open: boolean; from: string; to: string }
export interface SpecialDay { date: string; closed: boolean; from?: string; to?: string }

/** Today's date (YYYY-MM-DD) and weekday key in India Standard Time. */
export function istDay(now: Date = new Date()): { date: string; day: DayKey } {
  const ist = new Date(now.getTime() + (5 * 60 + 30) * 60000);
  return { date: ist.toISOString().slice(0, 10), day: DAYS[ist.getUTCDay()] };
}

/** Hours that apply today: a special day wins over the weekly timetable, which wins over the default opens_at/closes_at. */
export function hoursToday(opens: string, closes: string, weekly?: Partial<Record<DayKey, DayHours>> | null, special?: SpecialDay[] | null, now: Date = new Date()): DayHours {
  const { date, day } = istDay(now);
  const sp = (special ?? []).find((x) => x.date === date);
  if (sp) return sp.closed ? { open: false, from: opens.slice(0, 5), to: closes.slice(0, 5) } : { open: true, from: (sp.from ?? opens).slice(0, 5), to: (sp.to ?? closes).slice(0, 5) };
  const w = weekly?.[day];
  if (w) return { open: !!w.open, from: w.from.slice(0, 5), to: w.to.slice(0, 5) };
  return { open: true, from: opens.slice(0, 5), to: closes.slice(0, 5) };
}

export function isOpenWithHours(h: DayHours, nowMin = istMinutes()): boolean {
  return h.open && isOpenNow(h.from, h.to, nowMin);
}

/**
 * When a closed pharmacy next opens (an instant, as an ISO string), looking up to three days ahead.
 * Returns null when it is open now or no opening is found. An overnight shop is treated as opening at its start time.
 */
export function nextOpening(p: { opens_at: string; closes_at: string; weekly_hours?: Partial<Record<DayKey, DayHours>> | null; special_days?: SpecialDay[] | null }, now: Date = new Date()): string | null {
  if (isOpenWithHours(hoursToday(p.opens_at, p.closes_at, p.weekly_hours, p.special_days, now), istMinutes(now))) return null;
  const IST = (5 * 60 + 30) * 60000;
  const midnight = Math.floor((now.getTime() + IST) / 86400000) * 86400000 - IST; // today's 00:00 IST as an instant
  for (let d = 0; d <= 3; d++) {
    const dayStart = midnight + d * 86400000;
    const h = hoursToday(p.opens_at, p.closes_at, p.weekly_hours, p.special_days, new Date(dayStart + 12 * 3600000));
    if (!h.open) continue;
    const t = dayStart + toMinutes(h.from) * 60000;
    if (t > now.getTime()) return new Date(t).toISOString();
  }
  return null;
}

/** The latest moment today at which the pharmacy opened (an instant), or null if it is closed now. Used to count waiting time only while the shop is open. */
export function openedSince(p: { opens_at: string; closes_at: string; weekly_hours?: Partial<Record<DayKey, DayHours>> | null; special_days?: SpecialDay[] | null }, now: Date = new Date()): Date | null {
  const h = hoursToday(p.opens_at, p.closes_at, p.weekly_hours, p.special_days, now);
  if (!isOpenWithHours(h, istMinutes(now))) return null;
  const IST = (5 * 60 + 30) * 60000;
  const midnight = Math.floor((now.getTime() + IST) / 86400000) * 86400000 - IST;
  let t = midnight + toMinutes(h.from) * 60000;
  if (t > now.getTime()) t -= 86400000; // an overnight shop that opened yesterday evening
  return new Date(t);
}
