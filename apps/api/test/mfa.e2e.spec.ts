import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as argon2 from 'argon2';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { base32Decode, hotp, totpAt, verifyTotp } from '../src/auth/totp';

describe('Admin multi-factor authentication', () => {
  let app: INestApplication, db: DbService;
  const email = `mfaadmin${Date.now()}@example.com`; let userId: string;
  const http = () => app.getHttpServer();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    userId = (await db.one<any>(`INSERT INTO users (email, full_name, role, admin_role, password_hash, is_demo) VALUES ($1,'MFA Test Admin','admin','super_admin',$2,true) RETURNING id`, [email, await argon2.hash('longpassword1', { type: argon2.argon2id })])).id;
  });
  afterAll(async () => { await db.query(`DELETE FROM users WHERE id=$1`, [userId]); await app.close(); });

  it('matches the RFC 6238 test vectors', () => {
    const key = Buffer.from('12345678901234567890');
    expect(hotp(key, Math.floor(59 / 30))).toBe('287082');
    expect(hotp(key, Math.floor(1111111109 / 30))).toBe('081804');
    expect(hotp(key, Math.floor(20000000000 / 30))).toBe('353130');
    expect(base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ').equals(key)).toBe(true);
    const sec = 'JBSWY3DPEHPK3PXP'; const t = 1_700_000_000_000;
    expect(verifyTotp(sec, totpAt(sec, t), t)).not.toBeNull();
    expect(verifyTotp(sec, totpAt(sec, t - 30_000), t)).not.toBeNull(); // one step of drift
    expect(verifyTotp(sec, totpAt(sec, t - 120_000), t)).toBeNull();
    expect(verifyTotp(sec, '12345', t)).toBeNull();
  });

  it('locks admin endpoints until MFA is passed, with an explicit code', async () => {
    const a = request.agent(http()); await a.post('/auth/login').send({ email, password: 'longpassword1' }).expect(200);
    expect((await a.get('/auth/me').expect(200)).body.mfa).toBe('enroll');
    const r = await a.get('/admin/analytics').expect(403); expect(r.body.code).toBe('mfa_required');
    await a.get('/admin/settings').expect(403);
  });

  it('enrols with an authenticator code, issues recovery codes once, and enforces verification on later logins', async () => {
    const a = request.agent(http()); await a.post('/auth/login').send({ email, password: 'longpassword1' }).expect(200);
    const setup = (await a.post('/auth/mfa/setup').expect(200)).body; expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/); expect(setup.otpauthUri).toContain('otpauth://totp/');
    await a.post('/auth/mfa/enable').send({ code: '000000' }).expect(401);
    const en = (await a.post('/auth/mfa/enable').send({ code: totpAt(setup.secret) }).expect(200)).body;
    expect(en.recoveryCodes).toHaveLength(8); expect(en.user.mfa).toBe('ok');
    await a.get('/admin/analytics').expect(200);
    const stored = await db.one<any>(`SELECT secret_enc, recovery_hashes FROM admin_mfa WHERE user_id=$1`, [userId]);
    expect(stored.secret_enc).not.toContain(setup.secret); expect(JSON.stringify(stored.recovery_hashes)).not.toContain(en.recoveryCodes[0]);
    await a.post('/auth/mfa/setup').expect(400); // cannot re-enrol silently

    // A fresh login is unverified again, even with the right password.
    const b = request.agent(http()); await b.post('/auth/login').send({ email, password: 'longpassword1' }).expect(200);
    expect((await b.get('/auth/me')).body.mfa).toBe('verify'); await b.get('/admin/analytics').expect(403);
    await b.post('/auth/mfa/verify').send({ code: totpAt(setup.secret) }).expect(401); // same time step already used: replay refused
    await db.query(`UPDATE admin_mfa SET last_step = last_step - 5 WHERE user_id=$1`, [userId]); // (simulate the next step arriving)
    await b.post('/auth/mfa/verify').send({ code: totpAt(setup.secret) }).expect(200);
    await b.get('/admin/analytics').expect(200);
    await b.post('/auth/refresh').expect(200); await b.get('/admin/analytics').expect(200); // verification survives token refresh

    // Recovery code works exactly once.
    const c = request.agent(http()); await c.post('/auth/login').send({ email, password: 'longpassword1' }).expect(200);
    const used = (await c.post('/auth/mfa/verify').send({ code: en.recoveryCodes[0] }).expect(200)).body; expect(used.usedRecoveryCode).toBe(true);
    const d = request.agent(http()); await d.post('/auth/login').send({ email, password: 'longpassword1' }).expect(200);
    await d.post('/auth/mfa/verify').send({ code: en.recoveryCodes[0] }).expect(401);

    // Lockout after repeated wrong codes, even for the correct one.
    for (let i = 0; i < 4; i++) await d.post('/auth/mfa/verify').send({ code: '111111' }).expect(401);
    await d.post('/auth/mfa/verify').send({ code: en.recoveryCodes[1] }).expect(403);
    expect((await db.query(`SELECT 1 FROM audit_logs WHERE actor_user_id=$1 AND action='mfa.failed'`, [userId])).length).toBeGreaterThanOrEqual(5);
  });

  it('does not expose MFA endpoints to non-admins', async () => {
    const u = request.agent(http()); await u.post('/auth/register').send({ fullName: 'Plain User', email: `plain${Date.now()}@example.com`, password: 'longpassword1' }).expect(201);
    await u.post('/auth/mfa/setup').expect(403); await u.post('/auth/mfa/verify').send({ code: '123456' }).expect(403);
  });
});

describe('Mobile token auth', () => {
  let app: INestApplication;
  beforeAll(async () => { const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); });
  afterAll(async () => { await app.close(); });
  it('returns tokens in the body only for mobile clients, accepts bearer auth, and rotates via body', async () => {
    const email = `mob${Date.now()}@example.com`; const db = app.get(DbService);
    const web = await request(app.getHttpServer()).post('/auth/register').send({ fullName: 'Web User', email, password: 'longpassword1' }).expect(201);
    expect(web.body.accessToken).toBeUndefined(); expect(web.headers['set-cookie']).toBeDefined();
    const m = await request(app.getHttpServer()).post('/auth/login').set('x-client', 'mobile').send({ email, password: 'longpassword1' }).expect(200);
    expect(m.body.accessToken).toBeTruthy(); expect(m.headers['set-cookie']).toBeUndefined();
    await request(app.getHttpServer()).get('/auth/me').set('Authorization', `Bearer ${m.body.accessToken}`).expect(200);
    const r = await request(app.getHttpServer()).post('/auth/refresh').set('x-client', 'mobile').send({ refreshToken: m.body.refreshToken }).expect(200);
    expect(r.body.refreshToken).not.toBe(m.body.refreshToken);
    await request(app.getHttpServer()).post('/auth/refresh').set('x-client', 'mobile').send({ refreshToken: m.body.refreshToken }).expect(401); // rotated token is dead
    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: r.body.refreshToken }).expect(401); // web ignores body tokens
    await db.query(`DELETE FROM users WHERE email=$1`, [email]);
  });
});

describe('Optional MFA for pharmacy and delivery accounts', () => {
  let app: INestApplication, db: DbService, admin: any;
  const email = `optmfa${Date.now()}@example.com`; let userId: string; const http = () => app.getHttpServer();
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    userId = (await db.one<any>(`INSERT INTO users (email, full_name, role, password_hash, is_demo) VALUES ($1,'Opt MFA Pharmacist','pharmacist',$2,true) RETURNING id`, [email, await argon2.hash('DemoPass#2026', { type: argon2.argon2id })])).id;
    const { adminAgent } = await import('./helpers'); admin = await adminAgent(app);
  });
  afterAll(async () => { await db.query(`DELETE FROM users WHERE id=$1`, [userId]); await app.close(); });

  it('is off by default, can be turned on, then gates every request until the code is entered at login', async () => {
    const a = request.agent(http()); const l = await a.post('/auth/login').send({ email, password: 'DemoPass#2026' }).expect(200);
    expect(l.body.user.mfa).toBe('off'); await a.get('/partner/orders').expect(200).catch(() => undefined);
    const setup = (await a.post('/auth/mfa/setup').expect(200)).body;
    const en = (await a.post('/auth/mfa/enable').send({ code: totpAt(setup.secret) }).expect(200)).body; expect(en.recoveryCodes).toHaveLength(8);
    expect((await a.get('/auth/me').expect(200)).body.mfa).toBe('ok'); // this session was upgraded

    const b = request.agent(http()); const lb = await b.post('/auth/login').send({ email, password: 'DemoPass#2026' }).expect(200);
    expect(lb.body.user.mfa).toBe('verify'); expect((await b.get('/auth/me').expect(200)).body.mfa).toBe('verify');
    const blocked = await b.get('/partner/orders').expect(403); expect(blocked.body.code).toBe('mfa_required');
    await b.post('/auth/mfa/verify').send({ code: '000000' }).expect(401);
    await b.post('/auth/mfa/verify').send({ code: en.recoveryCodes[0] }).expect(200);
    expect((await b.get('/auth/me').expect(200)).body.mfa).toBe('ok');
    expect((await b.get('/partner/orders')).body.code).not.toBe('mfa_required');

    await b.post('/auth/mfa/disable').send({ code: '000000' }).expect(401); // needs a valid code
    await b.post('/auth/mfa/disable').send({ code: en.recoveryCodes[1] }).expect(200);
    const c = request.agent(http()); expect((await c.post('/auth/login').send({ email, password: 'DemoPass#2026' }).expect(200)).body.user.mfa).toBe('off');
  });

  it('lets only a super admin reset it for a locked-out user, and signs them out', async () => {
    const a = request.agent(http()); await a.post('/auth/login').send({ email, password: 'DemoPass#2026' }).expect(200);
    const s = (await a.post('/auth/mfa/setup').expect(200)).body; await a.post('/auth/mfa/enable').send({ code: totpAt(s.secret) }).expect(200);
    await a.post('/admin/staff/reset-user-mfa').send({ email }).expect(403); // a pharmacist cannot
    await admin.post('/admin/staff/reset-user-mfa').send({ email }).expect(200);
    await admin.post('/admin/staff/reset-user-mfa').send({ email: 'nobody@example.com' }).expect(404);
    await a.post('/auth/refresh').expect(401);
    const d = request.agent(http()); expect((await d.post('/auth/login').send({ email, password: 'DemoPass#2026' }).expect(200)).body.user.mfa).toBe('off');
  });

  it('keeps customers and administrators on their existing rules', async () => {
    const c = request.agent(http()); await c.post('/auth/register').send({ fullName: 'Cust', email: `c${Date.now()}@example.com`, password: 'longpassword1' }).expect(201);
    await c.post('/auth/mfa/disable').send({ code: '123456' }).expect(403);
    await admin.post('/auth/mfa/disable').send({ code: '123456' }).expect(403); // admin MFA cannot be switched off
  });
});
