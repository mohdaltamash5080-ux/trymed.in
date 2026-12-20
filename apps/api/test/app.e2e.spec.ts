import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

describe('API (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let db: DbService;
  const JAMIA = { lat: 28.56, lng: 77.29 };
  const email = `test${Date.now()}@example.com`;

  beforeAll(async () => {
    process.env.OTP_DEMO_MODE = 'true';
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    configure(app);
    await app.init();
    db = app.get(DbService);
  });
  afterAll(async () => {
    await db.query(`DELETE FROM users WHERE email = $1 OR mobile = '+919999900001'`, [email]);
    await db.query(`DELETE FROM otp_challenges WHERE mobile = '+919999900001'`);
    await app.close();
  });

  it('lists categories', async () => {
    const r = await request(app.getHttpServer()).get('/categories').expect(200);
    expect(r.body.length).toBe(16);
  });

  it('finds only approved pharmacies near Jamia Nagar, nearest first', async () => {
    const r = await request(app.getHttpServer()).get(`/pharmacies/nearby?lat=${JAMIA.lat}&lng=${JAMIA.lng}`).expect(200);
    expect(r.body.pharmacies.length).toBeGreaterThan(0);
    const names = r.body.pharmacies.map((p: any) => p.name);
    expect(names).not.toContain('Demo Pharmacy - Pending Application');
    // Open pharmacies come first, ranked by delivery time; closed ones follow, nearest first.
    const open = r.body.pharmacies.filter((p: any) => p.openNow), closed = r.body.pharmacies.filter((p: any) => !p.openNow);
    expect(r.body.pharmacies.slice(0, open.length)).toEqual(open);
    const eta = open.map((p: any) => p.estimatedDeliveryMinutes), dist = closed.map((p: any) => p.distanceMeters);
    expect([...eta].sort((x, y) => x - y)).toEqual(eta);
    expect([...dist].sort((x, y) => x - y)).toEqual(dist);
    expect(r.body.pharmacies[0].rating).toBeNull();
  });

  it('reports unserviceable for a far-away location', async () => {
    const r = await request(app.getHttpServer()).get('/pharmacies/nearby?lat=19.07&lng=72.87').expect(200);
    expect(r.body.serviceable).toBe(false);
    expect(r.body.pharmacies).toEqual([]);
  });

  it('resolves a serviceable PIN code to a location and rejects an unserviced one', async () => {
    const ok = await request(app.getHttpServer()).get('/pharmacies/pincode/110025').expect(200);
    expect(ok.body.serviceable).toBe(true);
    expect(typeof ok.body.lat).toBe('number');
    const no = await request(app.getHttpServer()).get('/pharmacies/pincode/560001').expect(200);
    expect(no.body.serviceable).toBe(false);
  });

  it('reports whether mobile OTP can actually deliver codes', async () => {
    const r = await request(app.getHttpServer()).get('/auth/config').expect(200);
    expect(r.body.otpAvailable).toBe(true); // tests run in demo mode; production without an SMS sender reports false
    expect(r.body.onlinePayments).toBe(false); // true only with a provider set to production, never for sandbox or demo
  });

  it('rejects invalid coordinates', async () => {
    await request(app.getHttpServer()).get('/pharmacies/nearby?lat=abc&lng=1').expect(400);
  });

  it('searches inventory, tolerating a spelling mistake', async () => {
    const ok = await request(app.getHttpServer()).get(`/medicines/search?q=paracetamol&lat=${JAMIA.lat}&lng=${JAMIA.lng}`).expect(200);
    expect(ok.body[0].name).toMatch(/Paracetamol/);
    expect(ok.body[0].pharmacyCount).toBeGreaterThan(0);
    const typo = await request(app.getHttpServer()).get(`/medicines/search?q=paracetmol&lat=${JAMIA.lat}&lng=${JAMIA.lng}`).expect(200);
    expect(typo.body.length).toBeGreaterThan(0);
  });

  it('filters by prescription requirement', async () => {
    const r = await request(app.getHttpServer()).get('/medicines/search?rx=required').expect(200);
    expect(r.body.every((m: any) => m.requiresPrescription)).toBe(true);
  });

  it('does not return out-of-stock items', async () => {
    await db.query(`UPDATE pharmacy_inventory SET quantity = 0 WHERE medicine_id = (SELECT id FROM medicines WHERE name='ORS Powder')`);
    const r = await request(app.getHttpServer()).get('/medicines/search?q=ORS').expect(200);
    expect(r.body.find((m: any) => m.name === 'ORS Powder')).toBeUndefined();
    await db.query(`UPDATE pharmacy_inventory SET quantity = 40 WHERE medicine_id = (SELECT id FROM medicines WHERE name='ORS Powder')`);
  });

  it('registers, reads profile, and blocks unauthenticated address access', async () => {
    await request(app.getHttpServer()).get('/addresses').expect(401);
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/register').send({ fullName: 'Test User', email, password: 'longpassword1' }).expect(201);
    const me = await agent.get('/auth/me').expect(200);
    expect(me.body.email).toBe(email);
    await agent.post('/addresses').send({ label: 'home', line1: '12 Test Street', pincode: '110025', lat: 28.56, lng: 77.29 }).expect(201);
    const list = await agent.get('/addresses').expect(200);
    expect(list.body[0].isDefault).toBe(true);
    await agent.post('/auth/logout').expect(200);
    await agent.get('/auth/me').expect(401);
  });

  it('rejects wrong password and short password', async () => {
    await request(app.getHttpServer()).post('/auth/login').send({ email, password: 'wrongwrong' }).expect(401);
    await request(app.getHttpServer()).post('/auth/register').send({ fullName: 'X', email: 'x@example.com', password: 'short' }).expect(400);
  });

  it('OTP login works in demo mode and wrong codes are rejected', async () => {
    await db.query(`DELETE FROM otp_challenges WHERE mobile = '+919999900001'`); // isolate from per-number rate limit
    const req = await request(app.getHttpServer()).post('/auth/otp/request').send({ mobile: '9999900001' }).expect(200);
    expect(req.body.demoMode).toBe(true);
    await request(app.getHttpServer()).post('/auth/otp/verify').send({ mobile: '9999900001', code: '000000' }).expect(401);
    await request(app.getHttpServer()).post('/auth/otp/verify').send({ mobile: '9999900001', code: req.body.demoCode, fullName: 'OTP User', password: 'Tr7!mapleRiver' }).expect(200);
  });

  it("one customer cannot delete another's address", async () => {
    const a = request.agent(app.getHttpServer());
    const b = request.agent(app.getHttpServer());
    const ea = `a${Date.now()}@example.com`, eb = `b${Date.now()}@example.com`;
    await a.post('/auth/register').send({ fullName: 'A', email: ea, password: 'longpassword1' });
    await b.post('/auth/register').send({ fullName: 'B', email: eb, password: 'longpassword1' });
    const addr = await a.post('/addresses').send({ label: 'home', line1: '1 A Street', pincode: '110025' });
    await b.delete(`/addresses/${addr.body.id}`).expect(404);
    await db.query(`DELETE FROM users WHERE email IN ($1,$2)`, [ea, eb]);
  });
});
