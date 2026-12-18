import { onlinePaymentsLive } from '../src/payments/live';

describe('onlinePaymentsLive', () => {
  it('is true only for a provider in production mode', () => {
    expect(onlinePaymentsLive({})).toBe(false);
    expect(onlinePaymentsLive({ CASHFREE_APP_ID: 'a', CASHFREE_SECRET_KEY: 'b' } as any)).toBe(false);                       // sandbox
    expect(onlinePaymentsLive({ CASHFREE_APP_ID: 'a', CASHFREE_SECRET_KEY: 'b', CASHFREE_ENV: 'sandbox' } as any)).toBe(false);
    expect(onlinePaymentsLive({ CASHFREE_APP_ID: 'a', CASHFREE_ENV: 'production' } as any)).toBe(false);                      // half set
    expect(onlinePaymentsLive({ CASHFREE_APP_ID: 'a', CASHFREE_SECRET_KEY: 'b', CASHFREE_ENV: 'production' } as any)).toBe(true);
  });
});
