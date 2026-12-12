import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DbService } from '../src/db/db.service';
import { totpAt } from '../src/auth/totp';

/** Dev-only secret seeded for demo-admin by scripts/seed-demo-accounts.js (refused in production). */
export const DEMO_ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

/** Logs in as the demo administrator and passes MFA, as a real admin would. */
export async function adminAgent(app: INestApplication, email = 'demo-admin@trymed.test') {
  const db = app.get(DbService);
  const a = request.agent(app.getHttpServer());
  await a.post('/auth/login').send({ email, password: 'DemoPass#2026' }).expect(200);
  await db.query(`UPDATE admin_mfa SET last_step=0, failed_attempts=0, locked_until=NULL WHERE user_id=(SELECT id FROM users WHERE email=$1)`, [email]);
  await a.post('/auth/mfa/verify').send({ code: totpAt(DEMO_ADMIN_TOTP_SECRET) }).expect(200);
  return a;
}
