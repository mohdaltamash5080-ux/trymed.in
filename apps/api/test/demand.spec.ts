import { demandFor } from '../src/common/demand';
import { computeFees } from '../src/orders/fees';

const s = { surgeEnabled: 1, busyAtRatio10: 20, veryBusyAtRatio10: 40, busyMinWaiting: 3, busyFeePaise: 3500, veryBusyFeePaise: 5000, busyExtraMinutes: 10, veryBusyExtraMinutes: 20, deliveryFeePaise: 2500 };
const fee = { deliveryFeePaise: 2500, freeDeliveryAbovePaise: 29900, platformFeePaise: 200 };

describe('busy-time level', () => {
  it('is normal with few waiting orders, no riders online, or the feature off', () => {
    expect(demandFor(s, 2, 1).level).toBe('normal');
    expect(demandFor(s, 50, 0).level).toBe('normal');
    expect(demandFor({ ...s, surgeEnabled: 0 }, 50, 2).level).toBe('normal');
  });
  it('steps up with orders per rider', () => {
    expect(demandFor(s, 4, 4).level).toBe('normal');      // 1 per rider
    expect(demandFor(s, 6, 3)).toEqual({ level: 'busy', deliveryFeePaise: 3500, extraMinutes: 10 });     // 2 per rider
    expect(demandFor(s, 12, 3)).toEqual({ level: 'very_busy', deliveryFeePaise: 5000, extraMinutes: 20 }); // 4 per rider
  });
});

describe('fees in busy time', () => {
  it('raises only the delivery fee, and keeps free delivery free', () => {
    const busy = demandFor(s, 12, 3);
    expect(computeFees(10_000, fee, busy)).toMatchObject({ deliveryFeePaise: 5000, totalPaise: 10_000 + 5000 + 200, demandLevel: 'very_busy', etaExtraMinutes: 20 });
    expect(computeFees(30_000, fee, busy).deliveryFeePaise).toBe(0);
    expect(computeFees(10_000, fee).deliveryFeePaise).toBe(2500);
  });
});
