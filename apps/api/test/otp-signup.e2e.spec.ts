import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

describe('Mobile OTP: new numbers are asked for a name, known numbers just continue', () => {
  let app: INestApplication; let db: DbService; const M = '9999900091'; const E = '+91' + M;
  beforeAll(async () => {
    process.env.OTP_DEMO_MODE = 'true';
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication(); configure(app); await app.init(); db = app.get(DbService);
    await db.query(`DELETE FROM users WHERE mobile=$1`, [E]); await db.query(`DELETE FROM otp_challenges WHERE mobile=$1`, [E]);
  });
  afterAll(async () => { await db.query(`DELETE FROM users WHERE mobile=$1`, [E]); await db.query(`DELETE FROM otp_challenges WHERE mobile=$1`, [E]); await app.close(); });

  it('a new number with a correct code gets "newUser" and no account yet; the same code then creates it with the name', async () => {
    const http = () => request(app.getHttpServer());
    const req = await http().post('/auth/otp/request').send({ mobile: M }).expect(200);
    const code = req.body.demoCode;
    const first = await http().post('/auth/otp/verify').send({ mobile: M, code }).expect(200);
    expect(first.body).toEqual({ newUser: true });
    expect(first.headers['set-cookie']).toBeUndefined();                                   // not signed in yet
    expect((await db.one<any>(`SELECT count(*)::int n FROM users WHERE mobile=$1`, [E])).n).toBe(0);
    await http().post('/auth/otp/verify').send({ mobile: M, code, fullName: ' ', password: 'Tr7!mapleRiver' }).expect(200).expect((r) => expect(r.body).toEqual({ newUser: true })); // a blank name does not count
    const agent = request.agent(app.getHttpServer());
    await http().post('/auth/otp/verify').send({ mobile: M, code, fullName: 'Asha Verma' }).expect(400);                    // a new account needs a password
    await http().post('/auth/otp/verify').send({ mobile: M, code, fullName: 'Asha Verma', password: 'password' }).expect(400); // and not a weak one
    await http().post('/auth/otp/verify').send({ mobile: M, code, fullName: 'Asha Verma', password: 'Tr7!mapleRiver', email: 'not-an-email' }).expect(400);
    await agent.post('/auth/otp/verify').send({ mobile: M, code, fullName: 'Asha Verma', themePreference: 'dark', password: 'Tr7!mapleRiver', email: 'Asha.Verma@trymed.test' }).expect(200);
    const me = (await agent.get('/auth/me').expect(200)).body;
    expect(me.fullName).toBe('Asha Verma'); expect(me.themePreference).toBe('dark');
    expect(me.email).toBe('asha.verma@trymed.test');
    // The chosen password works with the mobile number, with +91, and with the email.
    for (const who of [M, `+91${M}`, 'asha.verma@trymed.test']) await request(app.getHttpServer()).post('/auth/login').send({ identifier: who, password: 'Tr7!mapleRiver' }).expect(200);
    await request(app.getHttpServer()).post('/auth/login').send({ identifier: M, password: 'wrong-password1' }).expect(401);
  });

  it('a known number signs straight in without a name and keeps its details', async () => {
    const http = () => request(app.getHttpServer());
    const code = (await http().post('/auth/otp/request').send({ mobile: M }).expect(200)).body.demoCode;
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/otp/verify').send({ mobile: M, code, fullName: 'Someone Else' }).expect(200);
    expect((await agent.get('/auth/me').expect(200)).body.fullName).toBe('Asha Verma');   // existing details win
    await agent.patch('/auth/profile').send({ fullName: 'A' }).expect(400);
    await agent.patch('/auth/profile').send({ fullName: 'Asha V. Verma' }).expect(200);
    expect((await agent.get('/auth/me').expect(200)).body.fullName).toBe('Asha V. Verma');
    await request(app.getHttpServer()).patch('/auth/profile').send({ fullName: 'Nope' }).expect(401);
  });

  it('a wrong code still fails for a new number', async () => {
    await db.query(`DELETE FROM users WHERE mobile=$1`, [E]);
    const code = (await request(app.getHttpServer()).post('/auth/otp/request').send({ mobile: M }).expect(200)).body.demoCode;
    await request(app.getHttpServer()).post('/auth/otp/verify').send({ mobile: M, code: code === '000000' ? '111111' : '000000' }).expect(401);
  });
});

describe('Forgot password by mobile code', () => {
  let app: INestApplication; let db: DbService; const M2 = '9999900092'; const E2 = '+91' + M2;
  beforeAll(async () => { process.env.OTP_DEMO_MODE = 'true'; const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication(); configure(app); await app.init(); db = app.get(DbService); await db.query(`DELETE FROM users WHERE mobile=$1`, [E2]); });
  afterAll(async () => { await db.query(`DELETE FROM users WHERE mobile=$1`, [E2]); await db.query(`DELETE FROM otp_challenges WHERE mobile=$1`, [E2]); await app.close(); });
  const http = () => request(app.getHttpServer());
  it('a customer proves the number with a code and sets a new password; unknown numbers and weak passwords are refused', async () => {
    let code = (await http().post('/auth/otp/request').send({ mobile: M2 }).expect(200)).body.demoCode;
    await http().post('/auth/otp/verify').send({ mobile: M2, code, fullName: 'Reset Tester', password: 'Tr7!mapleRiver' }).expect(200);
    code = (await http().post('/auth/otp/request').send({ mobile: M2 }).expect(200)).body.demoCode;
    await http().post('/auth/password/reset-by-otp').send({ mobile: M2, code, password: 'password' }).expect(400);
    await http().post('/auth/password/reset-by-otp').send({ mobile: M2, code: '000000', password: 'Newer9!password' }).expect(401);
    await http().post('/auth/password/reset-by-otp').send({ mobile: M2, code, password: 'Newer9!password' }).expect(200);
    await http().post('/auth/login').send({ identifier: M2, password: 'Newer9!password' }).expect(200);
    await http().post('/auth/login').send({ identifier: M2, password: 'Tr7!mapleRiver' }).expect(401);
    const other = (await http().post('/auth/otp/request').send({ mobile: '9999900093' }).expect(200)).body.demoCode;
    await http().post('/auth/password/reset-by-otp').send({ mobile: '9999900093', code: other, password: 'Newer9!password' }).expect(401);   // no account for this number
    await db.query(`DELETE FROM otp_challenges WHERE mobile='+919999900093'`);
  });
});
