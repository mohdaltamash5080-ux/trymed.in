/** True only when a payment provider is set up for REAL money (not the test sandbox). Used to word the public pages honestly. */
export function onlinePaymentsLive(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!(env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY && env.CASHFREE_ENV === 'production');
}
