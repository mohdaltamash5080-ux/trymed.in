import { earningFor } from '../src/settings/settings.service';

const s = { partnerEarningPaise: 3000, earnLowUpToPaise: 20_000, earnMidUpToPaise: 50_000, earnMidPaise: 4000, earnHighPaise: 5000, freeDeliveryAbovePaise: 29_900, freeEarnLowPaise: 3000, freeEarnUpToPaise: 50_000, freeEarnHighPaise: 4000 };

describe('delivery partner earning by order value', () => {
  it('pays more for bigger orders', () => {
    expect(earningFor(s, 10_000)).toBe(3000);  // Rs 100 order
    expect(earningFor(s, 25_000)).toBe(4000);  // Rs 250 order, customer still pays delivery
    expect(earningFor(s, 10_000)).toBeLessThan(earningFor(s, 25_000));
  });
  it('uses the limits as exclusive upper bounds', () => {
    expect(earningFor(s, 19_999)).toBe(3000);
    expect(earningFor(s, 20_000)).toBe(4000);
    expect(earningFor(s, 29_899)).toBe(4000);
  });
  it('uses separate amounts when delivery is free', () => {
    expect(earningFor(s, 29_900)).toBe(3000);  // Rs 299 order
    expect(earningFor(s, 49_999)).toBe(3000);  // just under Rs 500
    expect(earningFor(s, 50_000)).toBe(4000);  // Rs 500 and above
    expect(earningFor(s, 200_000)).toBe(4000);
  });
});
