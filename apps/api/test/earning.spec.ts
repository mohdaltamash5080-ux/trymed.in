import { earningFor } from '../src/settings/settings.service';

const s = { partnerEarningPaise: 3000, earnLowUpToPaise: 20_000, earnMidUpToPaise: 50_000, earnMidPaise: 4000, earnHighPaise: 5000 };

describe('delivery partner earning by order value', () => {
  it('pays more for bigger orders', () => {
    expect(earningFor(s, 10_000)).toBe(3000);  // Rs 100 order
    expect(earningFor(s, 50_000)).toBe(5000);  // Rs 500 order
    expect(earningFor(s, 10_000)).toBeLessThan(earningFor(s, 50_000));
  });
  it('uses the limits as exclusive upper bounds', () => {
    expect(earningFor(s, 19_999)).toBe(3000);
    expect(earningFor(s, 20_000)).toBe(4000);
    expect(earningFor(s, 49_999)).toBe(4000);
    expect(earningFor(s, 50_000)).toBe(5000);
  });
});
