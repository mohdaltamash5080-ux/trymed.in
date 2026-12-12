import { DayHours, SpecialDay, DayKey, hoursToday } from './eligibility';

/** Scheduled delivery rules. Windows are one hour long, start on the hour (India time) and must sit fully inside the pharmacy's hours that day. */
export const SCHEDULE_MIN_LEAD_MIN = 90;   // earliest window starts at least this long from now
export const SCHEDULE_DAYS = 3;            // today and the next two days
export const SCHEDULE_PREP_LEAD_MIN = 45;  // the pharmacy may start packing this long before the window starts

const IST_MS = (5 * 60 + 30) * 60000;
const hm = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

export interface Slot { startsAt: string; endsAt: string }
export interface SlotDay { date: string; slots: Slot[] }

export function scheduleSlots(
  p: { opens_at: string; closes_at: string; weekly_hours?: Partial<Record<DayKey, DayHours>> | null; special_days?: SpecialDay[] | null },
  now: Date = new Date(),
): SlotDay[] {
  const out: SlotDay[] = [];
  const earliest = now.getTime() + SCHEDULE_MIN_LEAD_MIN * 60000;
  const istMidnight = Math.floor((now.getTime() + IST_MS) / 86400000) * 86400000 - IST_MS; // UTC instant of today's 00:00 IST
  for (let d = 0; d < SCHEDULE_DAYS; d++) {
    const dayStart = istMidnight + d * 86400000;
    const h = hoursToday(p.opens_at, p.closes_at, p.weekly_hours, p.special_days, new Date(dayStart + 12 * 3600000));
    const slots: Slot[] = [];
    if (h.open) {
      const from = hm(h.from), to = hm(h.to) <= from ? 24 * 60 : hm(h.to); // an overnight shop is offered until midnight
      for (let m = Math.ceil(from / 60) * 60; m + 60 <= to; m += 60) {
        const t = dayStart + m * 60000;
        if (t >= earliest) slots.push({ startsAt: new Date(t).toISOString(), endsAt: new Date(t + 3600000).toISOString() });
      }
    }
    out.push({ date: new Date(dayStart + IST_MS).toISOString().slice(0, 10), slots });
  }
  return out;
}

export const isValidSlot = (days: SlotDay[], iso: string) => { const t = new Date(iso).getTime(); return days.some((d) => d.slots.some((s) => new Date(s.startsAt).getTime() === t)); };
