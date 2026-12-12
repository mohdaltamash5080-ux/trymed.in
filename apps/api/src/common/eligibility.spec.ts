import { estimateDeliveryMinutes, isEligible, isOpenNow } from './eligibility';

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
