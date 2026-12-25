import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { adminAgent } from './helpers';
import { decrypt } from '../src/common/crypto';

describe('Delivery managed by the store', () => {
  let app: INestApplication, db: DbService, cust: any, pharm: any, admin: any, jamia: string, medId: string, addressId: string;
  const stamp = Date.now(); const email = `sd${stamp}@example.com`; const regEmail = `sdreg${stamp}@example.com`;
  const http = () => app.getHttpServer();
  const mode = (m: string) => db.query(`UPDATE pharmacies SET delivery_mode=$2 WHERE id=$1`, [jamia, m]);
  const order = async (method = 'cod') => (await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: method }).expect(201)).body.id as string;
  const act = (id: string, action: string, note?: string) => pharm.post(`/partner/orders/${id}/action`).send({ action, note });
  const packed = async (id: string) => { for (const a of ['accept', 'packing', 'ready']) await act(id, a).expect(201); };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    medId = (await db.one<any>(`SELECT id FROM medicines WHERE name='Paracetamol Tablets'`)).id;
    cust = request.agent(http()); await cust.post('/auth/register').send({ fullName: 'Test Person', email, password: 'longpassword1' }).expect(201);
    addressId = (await cust.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
    pharm = request.agent(http()); await pharm.post('/auth/login').send({ email: 'demo-pharmacist@trymed.test', password: 'DemoPass#2026' }).expect(200);
    admin = await adminAgent(app);
  });
  afterAll(async () => {
    await mode('trymed');
    const ids = (await db.query(`SELECT id FROM users WHERE email = ANY($1)`, [[email, regEmail]])).map((r) => r.id);
    await db.query(`DELETE FROM orders WHERE user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM pharmacies WHERE owner_user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE stock_adjustments SET actor_user_id = NULL WHERE actor_user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE pharmacy_inventory SET reserved_quantity = 0`);
    await app.close();
  });

  it('registration stores the delivery choice, defaults to TryMed, and refuses anything else', async () => {
    const a = request.agent(http()); await a.post('/auth/register').send({ fullName: 'Owner Test', email: regEmail, password: 'longpassword1' }).expect(201);
    const body = { pharmacyName: 'Store Delivery Test', ownerName: 'Owner Test', contactNumber: '9876543210', contactEmail: regEmail, addressLine: '1 Test Road', pincode: '110025', lat: 28.56, lng: 77.29,
      drugLicenceNumber: `DL${stamp}`, drugLicenceValidUntil: '2099-01-01', pharmacistName: 'Ph Test', pharmacistRegistrationNumber: `PR${stamp}`, bankAccountNumber: '123456789012', bankIfsc: 'SBIN0001234', opensAt: '09:00', closesAt: '21:00', deliveryRadiusM: 3000 };
    await a.post('/partner/register').send({ ...body, deliveryMode: 'drone' }).expect(400);
    await a.post('/partner/register').send({ ...body, deliveryMode: 'store' }).expect(201);
    expect((await a.get('/partner/me').expect(200)).body.pharmacy.deliveryMode).toBe('store');
    await a.put('/partner/delivery-mode').send({ deliveryMode: 'trymed' }).expect(200);
    expect((await a.get('/partner/me').expect(200)).body.pharmacy.deliveryMode).toBe('trymed');
    await a.put('/partner/delivery-mode').send({ deliveryMode: 'x' }).expect(400);
  });

  it('customers can see which stores deliver themselves, on offers and nearby lists', async () => {
    await mode('store');
    const at = 'lat=28.5605&lng=77.2905';
    const nearby = (await request(http()).get(`/pharmacies/nearby?${at}`).expect(200)).body;
    const list = nearby.pharmacies ?? nearby;
    expect(list.find((p: any) => p.id === jamia).deliveryMode).toBe('store');
    const d = (await request(http()).get(`/medicines/${medId}?${at}`).expect(200)).body;
    expect(d.offers.find((o: any) => o.pharmacyId === jamia).deliveryMode).toBe('store');
    const s = (await request(http()).get(`/medicines/search?q=paracetamol&${at}`).expect(200)).body;
    expect(s.flatMap((m: any) => m.stores).find((x: any) => x.pharmacyId === jamia).deliveryMode).toBe('store');
  });

  it('a store-delivered order skips the TryMed delivery pool and the store completes it with the customer code', async () => {
    await mode('store');
    const id = await order();
    expect((await cust.get(`/orders/${id}`).expect(200)).body.deliveryMode).toBe('store');
    await mode('trymed');               // a later change must not alter an order already placed
    await packed(id);
    expect((await cust.get(`/orders/${id}`).expect(200)).body.deliveryMode).toBe('store');
    const t = (await cust.get(`/orders/${id}/tracking`).expect(200)).body;
    expect(t.storeDelivery.name).toBeTruthy(); expect(t.partner).toBeNull();
    expect(t.deliveryCode).toMatch(/^\d{4}$/);
    const row = (await pharm.get('/partner/orders').expect(200)).body.find((o: any) => o.id === id);
    expect(row.deliveryMode).toBe('store'); expect(row.deliveryAddress).toContain('Test Lane'); expect(row.customerPhone === null || typeof row.customerPhone === 'string').toBe(true);
    await act(id, 'deliver', t.deliveryCode).expect(400);             // not out for delivery yet
    await act(id, 'dispatch').expect(201);
    await act(id, 'deliver', t.deliveryCode === '0000' ? '0001' : '0000').expect(400);
    expect(Number((await db.one<any>(`SELECT delivery_otp_attempts AS n FROM orders WHERE id=$1`, [id])).n)).toBe(1);   // the wrong try counted
    await act(id, 'deliver', t.deliveryCode).expect(201);
    const done = (await cust.get(`/orders/${id}`).expect(200)).body;
    expect(done.status).toBe('delivered'); expect(done.paymentStatus).toBe('cod_collected');
    expect(done.history.map((h: any) => h.status)).toEqual(expect.arrayContaining(['ready_for_pickup', 'out_for_delivery', 'delivered']));
  });

  it('TryMed-managed orders are unchanged: no store actions, and the pharmacy has no customer address', async () => {
    await mode('trymed');
    const id = await order(); await packed(id);
    await act(id, 'dispatch').expect(400);
    const row = (await pharm.get('/partner/orders').expect(200)).body.find((o: any) => o.id === id);
    expect(row.deliveryMode).toBe('trymed'); expect(row.deliveryAddress).toBeNull(); expect(row.customerPhone).toBeNull();
    await cust.post(`/orders/${id}/cancel`).send({}).expect(201);
  });

  it('busy-time pricing does not apply to a store that delivers itself, and a failed delivery can be reported', async () => {
    await mode('store');
    const prev = (await cust.post('/orders/preview').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod' }).expect(201)).body;
    expect(prev.deliveryMode).toBe('store'); expect(prev.etaExtraMinutes).toBe(0); expect(prev.demandLevel).toBe('normal');
    const id = await order(); await packed(id); await act(id, 'dispatch').expect(201);
    await act(id, 'fail').expect(400);                                // reason required
    await act(id, 'fail', 'Customer not reachable').expect(201);
    expect((await cust.get(`/orders/${id}`).expect(200)).body.status).toBe('delivery_failed');
  });

  it('settlement pays the store the delivery fee it keeps and takes off cash it already collected', async () => {
    await mode('store');
    const id = await order(); await packed(id); await act(id, 'dispatch').expect(201);
    const code = decrypt((await db.one<any>(`SELECT delivery_otp_enc FROM orders WHERE id=$1`, [id])).delivery_otp_enc);
    await act(id, 'deliver', code).expect(201);
    const o = await db.one<any>(`SELECT items_total_paise AS i, delivery_fee_paise AS f, total_paise AS t FROM orders WHERE id=$1`, [id]);
    const until = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const un = (await admin.get(`/admin/settlements/unsettled?until=${until}`).expect(200)).body.rows.find((r: any) => r.pharmacyId === jamia);
    expect(Number(un.storeDeliveryFeePaise)).toBeGreaterThanOrEqual(o.f); expect(Number(un.storeCashHeldPaise)).toBeGreaterThanOrEqual(o.t);
    if (un.commissionPaise !== null) expect(un.netPaise).toBe(Number(un.grossPaise) - un.commissionPaise + Number(un.storeDeliveryFeePaise) - Number(un.storeCashHeldPaise));
  });
});
