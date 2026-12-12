import { hoursToday, isOpenWithHours, istDay, estimateDeliveryMinutes, isEligible, isOpenNow } from './eligibility';

describe('eligibility', () => {
  const base = { verification_status: 'approved', accepting_orders: true, distance_m: 1000, delivery_radius_m: 3000, opens_at: '09:00', closes_at: '22:00', open_order_count: 0, avg_prep_minutes: 8 };

  it('accepts approved pharmacies inside their radius', () => expect(isEligible(base)).toBe(true));
  it('rejects unverified pharmacies', () => expect(isEligible({ ...base, verification_status: 'under_verification' })).toBe(false));
  it('rejects suspended pharmacies', () => expect(isEligible({ ...base, verification_status: 'suspended' })).toBe(false));
  it('rejects locations beyond the coverage radius', () => expect(isEligible({ ...base, distance_m: 3500 })).toBe(false));

  it('handles opening hours incl. overnight', () => {
    expect(isOpenNow('09:00', '22:00', 10 * 60)).toBe(true);
    expect(isOpenNow('09:00', '22:00', 23 * 60)).toBe(false);
    expect(isOpenNow('20:00', '02:00', 1 * 60)).toBe(true);
  });

  it('estimate grows with distance and workload', () => {
    const near = estimateDeliveryMinutes({ distance_m: 500, open_order_count: 0, avg_prep_minutes: 8 });
    const far = estimateDeliveryMinutes({ distance_m: 3000, open_order_count: 5, avg_prep_minutes: 8 });
    expect(far).toBeGreaterThan(near);
  });
});

describe('store hours', () => {
  const sat = new Date('2026-12-12T08:00:00Z'); // Saturday 13:30 IST
  const weekly: any = { sat: { open: false, from: '09:00', to: '21:00' }, sun: { open: true, from: '10:00', to: '14:00' } };
  it('weekly closed day wins over the default hours', () => { expect(hoursToday('09:00', '22:00', weekly, [], sat).open).toBe(false); });
  it('a special day beats the weekly timetable', () => {
    const h = hoursToday('09:00', '22:00', weekly, [{ date: '2026-12-12', closed: false, from: '12:00', to: '15:00' }], sat);
    expect(h).toEqual({ open: true, from: '12:00', to: '15:00' }); expect(isOpenWithHours(h, 13 * 60 + 30)).toBe(true); expect(isOpenWithHours(h, 16 * 60)).toBe(false);
  });
  it('a special closed date closes the store', () => { expect(isOpenWithHours(hoursToday('09:00', '22:00', null, [{ date: '2026-12-12', closed: true }], sat), 13 * 60)).toBe(false); });
  it('without a timetable the default hours apply', () => { expect(hoursToday('09:00:00', '22:00:00', null, [], sat)).toEqual({ open: true, from: '09:00', to: '22:00' }); });
  it('uses the India date, not UTC', () => { expect(istDay(new Date('2026-12-11T20:00:00Z'))).toEqual({ date: '2026-12-12', day: 'sat' }); });
});
