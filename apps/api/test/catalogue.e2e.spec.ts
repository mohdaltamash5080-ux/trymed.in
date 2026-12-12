import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { adminAgent } from './helpers';

describe('Admin catalogue management', () => {
  let app: INestApplication, db: DbService, ver: any, fin: any, cust: any, owner: any; const stamp = Date.now(); const name = `Testol ${stamp}`; let id: string; const email = `cat${stamp}@example.com`;
  const body = (o: object = {}) => ({ name, brand: 'TestBrand', genericName: 'Testium', strength: '10 mg', packSize: 'Strip of 10', mrp: 50, categorySlug: 'fever-pain-relief', requiresPrescription: false, isRestricted: false, requiresColdChain: false, ...o });
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    ver = await adminAgent(app, 'demo-verifier@trymed.test'); fin = await adminAgent(app, 'demo-finance@trymed.test');
    cust = request.agent(app.getHttpServer()); await cust.post('/auth/register').send({ fullName: 'Cat Tester', email, password: 'longpassword1' }).expect(201);
    owner = request.agent(app.getHttpServer()); await owner.post('/auth/login').send({ email: 'demo-owner@trymed.test', password: 'DemoPass#2026' }).expect(200);
  });
  afterAll(async () => { await db.query(`DELETE FROM pharmacy_inventory WHERE medicine_id IN (SELECT id FROM medicines WHERE name=$1)`, [name]); await db.query(`DELETE FROM medicines WHERE name=$1`, [name]); await db.query(`DELETE FROM users WHERE email=$1`, [email]); await app.close(); });

  it('is limited to verifiers and super admins', async () => { await fin.get('/admin/catalogue').expect(403); await cust.get('/admin/catalogue').expect(403); await ver.get('/admin/catalogue').expect(200); });
  it('validates, creates, rejects duplicates and unsafe flag combinations', async () => {
    await ver.post('/admin/catalogue').send(body({ isRestricted: true, requiresPrescription: false })).expect(400);
    await ver.post('/admin/catalogue').send(body({ categorySlug: 'nope' })).expect(400);
    await ver.post('/admin/catalogue').send(body({ mrp: 0 })).expect(400);
    id = (await ver.post('/admin/catalogue').send(body()).expect(201)).body.id;
    await ver.post('/admin/catalogue').send(body()).expect(409);
    await ver.put(`/admin/catalogue/${id}`).send(body({ requiresPrescription: true, isRestricted: true, requiresColdChain: true })).expect(200);
    expect((await ver.get(`/admin/catalogue?q=${encodeURIComponent(name)}`)).body[0]).toMatchObject({ requiresPrescription: true, isRestricted: true, requiresColdChain: true });
  });
  it('changing the MRP updates the price in every pharmacy at once', async () => {
    await db.query(`DELETE FROM pharmacy_inventory WHERE medicine_id=$1`, [id]);
    await owner.post('/partner/inventory').send({ medicineId: id, quantity: 4 }).expect(201);
    expect((await db.one<any>(`SELECT selling_price_paise FROM pharmacy_inventory WHERE medicine_id=$1`, [id])).selling_price_paise).toBe(5000);
    await ver.put(`/admin/catalogue/${id}`).send(body({ mrp: 62.5 })).expect(200);
    expect((await db.one<any>(`SELECT selling_price_paise, mrp_paise FROM pharmacy_inventory WHERE medicine_id=$1`, [id]))).toMatchObject({ selling_price_paise: 6250, mrp_paise: 6250 });
    await ver.put(`/admin/catalogue/${id}`).send(body()).expect(200);
    await db.query(`DELETE FROM pharmacy_inventory WHERE medicine_id=$1`, [id]);
  });

  it('a withdrawn medicine leaves search, product page, partner listing and cart, and can be restored', async () => {
    await ver.put(`/admin/catalogue/${id}`).send(body()).expect(200);
    const jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    await db.query(`INSERT INTO pharmacy_inventory (pharmacy_id, medicine_id, mrp_paise, selling_price_paise, quantity) VALUES ($1,$2,5000,4500,10)`, [jamia, id]);
    const find = async () => (await request(app.getHttpServer()).get(`/medicines/search?q=${encodeURIComponent(name)}&lat=28.5605&lng=77.2905`)).body;
    const has = (r: any) => JSON.stringify(r).includes(name);
    expect(has(await find())).toBe(true);
    await ver.post(`/admin/catalogue/${id}/active`).send({ active: false }).expect(200);
    expect(has(await find())).toBe(false);
    await request(app.getHttpServer()).get(`/medicines/${id}`).expect(404);
    expect(has((await owner.get(`/partner/catalogue?q=${encodeURIComponent(name)}`)).body)).toBe(false);
    const addr = (await cust.post('/addresses').send({ label: 'home', line1: '1 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
    await cust.post('/orders/preview').send({ addressId: addr, pharmacyId: jamia, items: [{ medicineId: id, quantity: 1 }], paymentMethod: 'cod' }).expect(400);
    await ver.post(`/admin/catalogue/${id}/active`).send({ active: true }).expect(200);
    expect(has(await find())).toBe(true);
    expect((await db.query(`SELECT 1 FROM audit_logs WHERE entity='medicine' AND entity_id=$1`, [id])).length).toBeGreaterThanOrEqual(3);
  });
});
