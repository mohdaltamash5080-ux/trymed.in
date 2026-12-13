import 'dotenv/config';
import http from 'http';
import { AddressInfo } from 'net';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

/** A stand-in for MojoAuth: remembers the email per state_id and accepts only the code 123456. */
describe('Email sign-in codes (MojoAuth)', () => {
  let app: INestApplication, db: DbService, mock: http.Server;
  const states = new Map<string, string>(); const seen: any[] = []; let identifierOverride: string | null = null; let n = 0;
  const tag = Date.now();
  const mail = (s: string) => `eo${tag}${s}@example.com`;
  const created: string[] = [];
  let ip = 0; // each call gets its own forwarded address, so the per-address rate limit does not interfere (the per-email limit is what is tested)
  const post = (path: string, body: any) => request(app.getHttpServer()).post(path).set('X-Forwarded-For', `10.77.${tag % 250}.${++ip % 250}`).send(body);

  beforeAll(async () => {
    mock = http.createServer((req, res) => {
      let raw = ''; req.on('data', (d) => (raw += d)); req.on('end', () => {
        seen.push({ url: req.url, key: req.headers['x-api-key'], type: req.headers['content-type'] });
        res.setHeader('Content-Type', 'application/json');
        if (req.url === '/users/emailotp') { const b = JSON.parse(raw); const id = `st${++n}`; states.set(id, b.email); res.end(JSON.stringify({ state_id: id })); return; }
        if (req.url === '/users/emailotp/verify') {
          const f = new URLSearchParams(raw); const ok = f.get('OTP') === '123456' && states.has(f.get('state_id') ?? '');
          if (!ok) { res.statusCode = 400; res.end(JSON.stringify({ message: 'invalid' })); return; }
          res.end(JSON.stringify({ authenticated: true, user: { identifier: identifierOverride ?? states.get(f.get('state_id')!) } })); return;
        }
        res.statusCode = 404; res.end('{}');
      });
    });
    await new Promise<void>((r) => mock.listen(0, '127.0.0.1', () => r()));
    process.env.MOJOAUTH_BASE_URL = `http://127.0.0.1:${(mock.address() as AddressInfo).port}`; process.env.MOJOAUTH_API_KEY = 'test-key'; process.env.OTP_DEMO_MODE = 'false'; process.env.TRUST_PROXY_HOPS = '1';
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
  });
  afterAll(async () => {
    for (const e of created) { await db.query(`DELETE FROM customer_profiles WHERE user_id IN (SELECT id FROM users WHERE email=$1)`, [e]); await db.query(`DELETE FROM refresh_sessions WHERE user_id IN (SELECT id FROM users WHERE email=$1)`, [e]); await db.query(`DELETE FROM users WHERE email=$1`, [e]); }
    await db.query(`DELETE FROM email_otp_challenges WHERE email LIKE $1`, [`eo${tag}%`]);
    delete process.env.TRUST_PROXY_HOPS; delete process.env.MOJOAUTH_BASE_URL; delete process.env.MOJOAUTH_API_KEY; process.env.OTP_DEMO_MODE = 'true'; await app.close(); mock.close();
  });

  it('is reported as available only when configured', async () => {
    expect((await request(app.getHttpServer()).get('/auth/config')).body.emailOtpAvailable).toBe(true);
  });

  it('sends through MojoAuth with the key, and never returns the code or says whether the email has an account', async () => {
    const r = await post('/auth/email-otp/request', { email: mail('a').toUpperCase() }).expect(200);
    expect(r.body).toEqual({ sent: true });
    expect(seen.at(-1)).toMatchObject({ url: '/users/emailotp', key: 'test-key' });
    expect((await db.one<any>(`SELECT state_id, email FROM email_otp_challenges WHERE email=$1`, [mail('a')])).state_id).toBeTruthy();
  });

  it('rejects a wrong code, and locks the session after five wrong tries', async () => {
    const e = mail('b'); await post('/auth/email-otp/request', { email: e }).expect(200);
    for (let i = 0; i < 5; i++) await post('/auth/email-otp/verify', { email: e, code: '000000' }).expect(401);
    await post('/auth/email-otp/verify', { email: e, code: '123456' }).expect(429);
  });

  it('signs in an existing customer with the right code and marks the email verified', async () => {
    const e = mail('c'); created.push(e);
    await post('/auth/register', { fullName: 'Existing Person', email: e, password: 'longpassword1' }).expect(201);
    await post('/auth/email-otp/request', { email: e }).expect(200);
    const agent = request.agent(app.getHttpServer());
    const r = await agent.post('/auth/email-otp/verify').send({ email: e, code: '123456' }).expect(200);
    expect(r.body.user.email).toBe(e); expect(String(r.headers['set-cookie'])).toMatch(/access_token/);
    expect((await agent.get('/auth/me')).body.email).toBe(e);
    expect((await db.one<any>(`SELECT email_verified_at FROM users WHERE email=$1`, [e])).email_verified_at).toBeTruthy();
  });

  it('creates a new account in two steps: right code gives a ticket, the ticket and a name finish it', async () => {
    const e = mail('d'); created.push(e);
    await post('/auth/email-otp/request', { email: e }).expect(200);
    const first = (await post('/auth/email-otp/verify', { email: e, code: '123456' }).expect(200)).body;
    expect(first.newUser).toBe(true); expect(first.ticket).toMatch(/^[0-9a-f]{48}$/);
    expect(await db.one(`SELECT 1 FROM users WHERE email=$1`, [e])).toBeFalsy();
    await post('/auth/email-otp/verify', { email: e, ticket: 'f'.repeat(48), fullName: 'Someone Else' }).expect(401); // a guessed ticket does nothing
    const r = await post('/auth/email-otp/verify', { email: e, ticket: first.ticket, fullName: 'New Person' }).expect(200);
    expect(r.body.user).toMatchObject({ email: e, fullName: 'New Person', role: 'customer' });
    await post('/auth/email-otp/verify', { email: e, ticket: first.ticket, fullName: 'Again' }).expect(401); // used once
  });

  it('refuses administrator accounts and a code verified for a different email', async () => {
    const a = mail('e'); created.push(a);
    await db.query(`INSERT INTO users (email, full_name, role, admin_role) VALUES ($1,'Admin Test','admin','support')`, [a]);
    await post('/auth/email-otp/request', { email: a }).expect(200);
    await post('/auth/email-otp/verify', { email: a, code: '123456' }).expect(401);
    const m = mail('f'); await post('/auth/email-otp/request', { email: m }).expect(200);
    identifierOverride = 'someone.else@example.com';
    await post('/auth/email-otp/verify', { email: m, code: '123456' }).expect(401);
    identifierOverride = null;
  });

  it('limits how many codes one email can ask for, and is unavailable without a key', async () => {
    const e = mail('g');
    for (let i = 0; i < 3; i++) await post('/auth/email-otp/request', { email: e }).expect(200);
    await post('/auth/email-otp/request', { email: e }).expect(429);
    delete process.env.MOJOAUTH_API_KEY;
    await post('/auth/email-otp/request', { email: mail('h') }).expect(503);
    process.env.MOJOAUTH_API_KEY = 'test-key';
  });
});
