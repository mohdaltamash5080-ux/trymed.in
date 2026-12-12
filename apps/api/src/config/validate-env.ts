/**
 * Startup configuration checks. In production a misconfiguration is a hard failure,
 * because the alternatives (default secrets, demo OTPs, open CORS) are security holes.
 * Returns a list of problems so it can be unit-tested; `assertEnv` throws.
 */
export function envProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  const p: string[] = [];
  const prod = env.NODE_ENV === 'production';
  const weak = (v?: string) => !v || v.length < 32 || /change-?me|secret|password|replace/i.test(v);

  if (!env.DATABASE_URL) p.push('DATABASE_URL is not set.');
  if (!/^[0-9a-fA-F]{64}$/.test(env.DATA_ENCRYPTION_KEY ?? '')) p.push('DATA_ENCRYPTION_KEY must be 64 hex characters (openssl rand -hex 32).');
  if (weak(env.JWT_ACCESS_SECRET)) p.push('JWT_ACCESS_SECRET must be a random value of at least 32 characters (not a placeholder).');
  for (const k of ['PORT', 'DELIVERY_FEE_PAISE', 'FREE_DELIVERY_ABOVE_PAISE', 'PLATFORM_FEE_PAISE', 'PARTNER_EARNING_PAISE']) {
    if (env[k] !== undefined && env[k] !== '' && !/^\d+$/.test(env[k]!)) p.push(`${k} must be a non-negative integer.`);
  }
  const cf = [env.CASHFREE_APP_ID, env.CASHFREE_SECRET_KEY].filter(Boolean).length;
  if (cf === 1) p.push('Cashfree is partly configured: set CASHFREE_APP_ID and CASHFREE_SECRET_KEY together.');
  if (env.CASHFREE_ENV && !['sandbox', 'production'].includes(env.CASHFREE_ENV)) p.push('CASHFREE_ENV must be "sandbox" or "production".');

  if (prod) {
    if (env.OTP_DEMO_MODE === 'true') p.push('OTP_DEMO_MODE must not be true in production (it returns login codes in the API response).');
    if (!env.WEB_ORIGIN || !/^https:\/\//.test(env.WEB_ORIGIN) || /localhost|127\.0\.0\.1/.test(env.WEB_ORIGIN)) p.push('WEB_ORIGIN must be the public https origin of the website in production.');
    const fast = [env.FAST2SMS_API_KEY, env.FAST2SMS_SENDER_ID, env.FAST2SMS_TEMPLATE_ID].filter(Boolean).length;
    const gate = [env.SMS_GATEWAY_USER, env.SMS_GATEWAY_PASSWORD].filter(Boolean).length;
    const quick = env.FAST2SMS_ROUTE === 'q';
    if (quick) p.push('FAST2SMS_ROUTE=q is the Quick SMS test route (sender shows as RANDOM, messages may be reviewed before delivery). Use the DLT route for real customers.');
    if (!quick && fast > 0 && fast < 3) p.push('Fast2SMS is partly configured: set FAST2SMS_API_KEY, FAST2SMS_SENDER_ID and FAST2SMS_TEMPLATE_ID together.');
    if (gate === 1) p.push('SMS gateway is partly configured: set SMS_GATEWAY_USER and SMS_GATEWAY_PASSWORD together.');
    if (fast === 0 && gate === 0 && !(quick && env.FAST2SMS_API_KEY)) p.push('SMS gateway is not configured: mobile OTP sign-in is unavailable (email sign-in still works). Set the Fast2SMS values (or the android-sms-gateway ones).');
    if (cf === 0) p.push('Cashfree is not configured: online payments will be unavailable (cash on delivery only). Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY to enable them.');
    if (cf === 2 && env.CASHFREE_ENV !== 'production') p.push('Cashfree is in sandbox (test money). Set CASHFREE_ENV=production when you go live.');
    if (!env.STORAGE_DIR) p.push('STORAGE_DIR is not set: uploaded documents need a private, persistent directory.');
  }
  return p;
}

// In production every problem is fatal except the ones that only disable an optional feature.
const OPTIONAL = [/^FAST2SMS_ROUTE=q is the Quick SMS/, /^Cashfree is not configured/, /^Cashfree is in sandbox/, /^SMS gateway is not configured/];
export function assertEnv(env: NodeJS.ProcessEnv = process.env): void {
  const all = envProblems(env);
  const fatal = all.filter((m) => !OPTIONAL.some((r) => r.test(m)));
  for (const m of all.filter((m) => !fatal.includes(m))) console.warn(`[config] ${m}`);
  if (fatal.length && env.NODE_ENV !== 'test') {
    const dev = env.NODE_ENV !== 'production';
    const msg = `Configuration problems:\n - ${fatal.join('\n - ')}`;
    if (dev) console.warn(`[config] (development: continuing)\n${msg}`);
    else throw new Error(msg);
  }
}
