import { assertEnv, envProblems } from '../src/config/validate-env';

const good = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x', DATA_ENCRYPTION_KEY: 'a'.repeat(64), JWT_ACCESS_SECRET: 'k9Qz3vX7mLp2Rt8Wn5Yc1Bd4Hf6Js0Ae', WEB_ORIGIN: 'https://trymed.example', SMS_GATEWAY_USER: 'u', SMS_GATEWAY_PASSWORD: 'p', STORAGE_DIR: '/var/data', RAZORPAY_KEY_ID: 'a', RAZORPAY_KEY_SECRET: 'b', RAZORPAY_WEBHOOK_SECRET: 'c' } as NodeJS.ProcessEnv;

describe('startup configuration checks', () => {
  it('accepts a complete production configuration', () => { expect(envProblems(good)).toEqual([]); expect(() => assertEnv(good)).not.toThrow(); });
  it('rejects demo OTP, placeholder secrets and a localhost origin in production', () => {
    const bad = { ...good, OTP_DEMO_MODE: 'true', JWT_ACCESS_SECRET: 'change-me-access', WEB_ORIGIN: 'http://localhost:3000' };
    const p = envProblems(bad).join(' ');
    expect(p).toMatch(/OTP_DEMO_MODE/); expect(p).toMatch(/JWT_ACCESS_SECRET/); expect(p).toMatch(/WEB_ORIGIN/);
    expect(() => assertEnv(bad)).toThrow(/Configuration problems/);
  });
  it('rejects a malformed encryption key and partial Razorpay config', () => {
    const p = envProblems({ ...good, DATA_ENCRYPTION_KEY: 'short', RAZORPAY_WEBHOOK_SECRET: '' }).join(' ');
    expect(p).toMatch(/DATA_ENCRYPTION_KEY/); expect(p).toMatch(/partly configured/);
  });
  it('treats missing Razorpay as a warning, not a startup failure', () => {
    const e = { ...good, RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', RAZORPAY_WEBHOOK_SECRET: '' } as NodeJS.ProcessEnv;
    expect(() => assertEnv(e)).not.toThrow();
  });
  it('treats a missing SMS key as a warning too (email sign-in still works)', () => { expect(() => assertEnv({ ...good, SMS_GATEWAY_USER: '', SMS_GATEWAY_PASSWORD: '' } as NodeJS.ProcessEnv)).not.toThrow(); });
  it('a half-set Fast2SMS setup is a fatal misconfiguration', () => { expect(() => assertEnv({ ...good, SMS_GATEWAY_USER: '', SMS_GATEWAY_PASSWORD: '', FAST2SMS_API_KEY: 'k' } as NodeJS.ProcessEnv)).toThrow(/Fast2SMS is partly configured/); });
  it('Fast2SMS alone is enough', () => { expect(() => assertEnv({ ...good, SMS_GATEWAY_USER: '', SMS_GATEWAY_PASSWORD: '', FAST2SMS_API_KEY: 'k', FAST2SMS_SENDER_ID: 'TRYMED', FAST2SMS_TEMPLATE_ID: '1107' } as NodeJS.ProcessEnv)).not.toThrow(); });
  it('Fast2SMS Quick SMS test mode needs only the key and is a warning, not a failure', () => { expect(() => assertEnv({ ...good, SMS_GATEWAY_USER: '', SMS_GATEWAY_PASSWORD: '', FAST2SMS_API_KEY: 'k', FAST2SMS_ROUTE: 'q' } as NodeJS.ProcessEnv)).not.toThrow(); });
  it('a half-set SMS gateway is a fatal misconfiguration', () => { expect(() => assertEnv({ ...good, SMS_GATEWAY_PASSWORD: '' } as NodeJS.ProcessEnv)).toThrow(/partly configured/); });
  it('only warns in development', () => { expect(() => assertEnv({ NODE_ENV: 'development' } as NodeJS.ProcessEnv)).not.toThrow(); });
});
