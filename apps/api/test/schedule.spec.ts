import { isValidSlot, scheduleSlots, SCHEDULE_DAYS } from '../src/common/schedule';

const shop = { opens_at: '09:00', closes_at: '21:00' };
// 2026-12-14 (Monday) 10:00 India time = 04:30 UTC
const monday10 = new Date('2026-12-14T04:30:00Z');

describe('scheduled delivery windows', () => {
  it('offers one-hour windows on the hour inside opening hours, at least 90 minutes ahead', () => {
    const d = scheduleSlots(shop, monday10);
    expect(d).toHaveLength(SCHEDULE_DAYS);
    expect(d[0].date).toBe('2026-12-14');
    expect(d[0].slots[0].startsAt).toBe('2026-12-14T06:30:00.000Z'); // 12:00 India time; 11:30 would be too soon, 11:00 earlier than 90 min
    expect(d[0].slots.at(-1)!.endsAt).toBe('2026-12-14T15:30:00.000Z'); // last window ends at closing, 21:00
    expect(d[1].slots[0].startsAt).toBe('2026-12-15T03:30:00.000Z'); // tomorrow from 09:00
    expect(d[1].slots).toHaveLength(12);
  });
  it('skips a closed day and respects a special day with shorter hours', () => {
    const weekly = { tue: { open: false, from: '09:00', to: '21:00' } } as any;
    const special = [{ date: '2026-12-16', closed: false, from: '10:00', to: '12:00' }];
    const d = scheduleSlots({ ...shop, weekly_hours: weekly, special_days: special }, monday10);
    expect(d[1].slots).toHaveLength(0);
    expect(d[2].slots.map((s) => s.startsAt)).toEqual(['2026-12-16T04:30:00.000Z', '2026-12-16T05:30:00.000Z']);
  });
  it('late in the evening only later days are offered', () => {
    const d = scheduleSlots(shop, new Date('2026-12-14T15:00:00Z')); // 20:30 India time
    expect(d[0].slots).toHaveLength(0); expect(d[1].slots.length).toBeGreaterThan(0);
  });
  it('validates a chosen window', () => {
    const d = scheduleSlots(shop, monday10);
    expect(isValidSlot(d, d[1].slots[3].startsAt)).toBe(true);
    expect(isValidSlot(d, '2026-12-14T06:45:00.000Z')).toBe(false);
    expect(isValidSlot(d, '2026-12-14T05:30:00.000Z')).toBe(false); // too soon
  });
});
