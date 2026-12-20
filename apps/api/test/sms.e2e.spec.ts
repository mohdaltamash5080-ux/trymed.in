import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

/** Real-sender path: demo mode off, the SMS gateway replaced by a fake. */
describe('Mobile OTP by SMS gateway', () => {
  let app: INestApplication; let db: DbService; const realFetch = global.fetch; const M = '9999900077'; const E = '+91' + M;
  let calls: { url: string; init: any }[] = []; let gateway: 'ok' | 'down' | 'error' = 'ok';
  beforeAll(async () => {
    process.env.OTP_DEMO_MODE = 'false';
    process.env.SMS_GATEWAY_USER = 'gwuser'; process.env.SMS_GATEWAY_PASSWORD = 'gwpass'; delete process.env.SMS_GATEWAY_URL; process.env.SMS_MAX_PER_HOUR = '100000';
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication(); configure(app); await app.init(); db = app.get(DbService);
    global.fetch = (async (url: any, init: any) => {
      if (!/sms-gate|fast2sms/.test(String(url))) return realFetch(url, init);
      calls.push({ url: String(url), init });
      if (gateway === 'down') throw new Error('network');
      const ok = gateway === 'ok'; return { ok, status: ok ? 200 : 401, json: async () => (ok ? { return: true, request_id: 'r1', message: ['Message sent successfully'] } : { return: false, message: 'Invalid Authentication' }) } as any;
    }) as any;
  });
  afterAll(async () => { global.fetch = realFetch; process.env.OTP_DEMO_MODE = 'true'; delete process.env.SMS_GATEWAY_USER; delete process.env.SMS_GATEWAY_PASSWORD; delete process.env.SMS_MAX_PER_HOUR; await db.query(`DELETE FROM otp_challenges WHERE mobile=$1`, [E]); await app.close(); });
  beforeEach(async () => { calls = []; gateway = 'ok'; await db.query(`DELETE FROM otp_challenges WHERE mobile=$1`, [E]); });

  it('Fast2SMS (hosted API): sends the code into the approved template, with the 10-digit number', async () => {
    process.env.FAST2SMS_API_KEY = 'f2skey'; process.env.FAST2SMS_SENDER_ID = 'TRYMED'; process.env.FAST2SMS_TEMPLATE_ID = '1107000001';
    try {
      const r = await request(app.getHttpServer()).post('/auth/otp/request').send({ mobile: M }).expect(200);
      expect(r.body).toEqual({ sent: true });
      expect(calls[0].url).toBe('https://www.fast2sms.com/dev/bulkV2');
      expect(calls[0].init.headers.Authorization).toBe('f2skey');
      const b = JSON.parse(calls[0].init.body);
      expect(b).toMatchObject({ route: 'dlt', sender_id: 'TRYMED', message: '1107000001', numbers: M });
      expect(b.variables_values).toMatch(/^\d{6}$/);
      const row = await db.one<any>(`SELECT code_hash FROM otp_challenges WHERE mobile=$1 ORDER BY created_at DESC LIMIT 1`, [E]);
      await request(app.getHttpServer()).post('/auth/otp/verify').send({ mobile: M, code: b.variables_values, fullName: 'F2S Tester', password: 'Tr7!mapleRiver' }).expect(200);
      expect(row.code_hash).toBeTruthy();
      await db.query(`DELETE FROM users WHERE mobile=$1`, [E]);
      gateway = 'error';
      await db.query(`DELETE FROM otp_challenges WHERE mobile=$1`, [E]);
      const bad = await request(app.getHttpServer()).post('/auth/otp/request').send({ mobile: M }).expect(503);   // provider says return:false
      expect(bad.body.message).toMatch(/email sign-in/i);
    } finally { delete process.env.FAST2SMS_API_KEY; delete process.env.FAST2SMS_SENDER_ID; delete process.env.FAST2SMS_TEMPLATE_ID; }
  });

  it('Fast2SMS test mode (Quick SMS route): needs only the key and sends free text', async () => {
    process.env.FAST2SMS_API_KEY = 'f2skey'; process.env.FAST2SMS_ROUTE = 'q';
    try {
      expect((await request(app.getHttpServer()).get('/auth/config').expect(200)).body.otpAvailable).toBe(true);
      await request(app.getHttpServer()).post('/auth/otp/request').send({ mobile: M }).expect(200);
      const b = JSON.parse(calls[0].init.body);
      expect(b).toMatchObject({ route: 'q', numbers: M }); expect(b.message).toMatch(/TRYMED: \d{6} is your login code/);
      expect(b.sender_id).toBeUndefined();
    } finally { delete process.env.FAST2SMS_API_KEY; delete process.env.FAST2SMS_ROUTE; }
  });

  it('reports mobile sign-in as available once the gateway is configured', async () => {
    expect((await request(app.getHttpServer()).get('/auth/config').expect(200)).body.otpAvailable).toBe(true);
  });

  it('sends the code by text, never returns it in the response, and the code then signs the person in', async () => {
    const r = await request(app.getHttpServer()).post('/auth/otp/request').send({ mobile: M }).expect(200);
    expect(r.body).toEqual({ sent: true });                                    // no demoCode leaks
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.sms-gate.app/3rdparty/v1/message');
    expect(calls[0].init.headers.Authorization).toBe('Basic ' + Buffer.from('gwuser:gwpass').toString('base64'));
    const body = JSON.parse(calls[0].init.body);
    expect(body.phoneNumbers).toEqual([E]);
    const code = body.textMessage.text.match(/\b(\d{6})\b/)![1];
    expect(body.textMessage.text).toContain('TRYMED'); expect(body.textMessage.text).toContain('Do not share');
    await request(app.getHttpServer()).post('/auth/otp/verify').send({ mobile: M, code: '000000' }).expect(401);
    await request(app.getHttpServer()).post('/auth/otp/verify').send({ mobile: M, code, fullName: 'SMS Tester', password: 'Tr7!mapleRiver' }).expect(200);
    await db.query(`DELETE FROM users WHERE mobile=$1`, [E]);
  });

  it('a gateway that is down or refuses gives a friendly 503 and does not use up the number\'s limit', async () => {
    const auth = app.get(require('../src/auth/auth.service').AuthService);   // called directly: the HTTP route allows only 5 requests a minute
    for (const g of ['down', 'error', 'down', 'error'] as const) {
      gateway = g;
      await expect(auth.requestOtp(M)).rejects.toMatchObject({ status: 503, response: expect.stringMatching(/email sign-in/i) });
    }
    expect((await db.one<any>(`SELECT count(*)::int n FROM otp_challenges WHERE mobile=$1`, [E])).n).toBe(0);
  });

  it('the overall hourly cap stops a flood and points people to email', async () => {
    const auth = app.get(require('../src/auth/auth.service').AuthService);
    process.env.SMS_MAX_PER_HOUR = '1';
    try {
      await db.query(`INSERT INTO otp_challenges (mobile, code_hash, expires_at) VALUES ('+919999900078','x', now() + interval '5 minutes')`);
      await expect(auth.requestOtp(M)).rejects.toMatchObject({ status: 429 });
      expect(calls).toHaveLength(0);
    } finally { process.env.SMS_MAX_PER_HOUR = '100000'; await db.query(`DELETE FROM otp_challenges WHERE mobile='+919999900078'`); }
  });
});
