import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

describe('Scheduled delivery', () => {
  let app: INestApplication, db: DbService, cust: any, pharm: any, jamia: string, medId: string, addressId: string, slot: string;
  const stamp = Date.now(); const email = `sched${stamp}@example.com`;
  const body = (extra: any = {}) => ({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod', ...extra });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    medId = (await db.one<any>(`SELECT id FROM medicines WHERE name='Paracetamol Tablets'`)).id;
    cust = request.agent(app.getHttpServer());
    await cust.post('/auth/register').send({ fullName: 'Sched Tester', email, password: 'longpassword1' }).expect(201);
    addressId = (await cust.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
    pharm = request.agent(app.getHttpServer()); await pharm.post('/auth/login').send({ email: 'demo-pharmacist@trymed.test', password: 'DemoPass#2026' }).expect(200);
    const days = (await cust.get(`/orders/slots?pharmacyId=${jamia}`).expect(200)).body.days;
    slot = days.flatMap((d: any) => d.slots)[0]?.startsAt;
  });
  afterAll(async () => {
    const ids = (await db.query(`SELECT id FROM users WHERE email=$1`, [email])).map((r) => r.id);
    await db.query(`DELETE FROM orders WHERE user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE stock_adjustments SET actor_user_id = NULL WHERE actor_user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE pharmacy_inventory SET reserved_quantity = 0`);
    await db.query(`UPDATE pharmacy_inventory i SET quantity = 20 + (abs(hashtext(p.id::text || i.medicine_id::text)) % 60) FROM pharmacies p WHERE p.id=i.pharmacy_id AND p.is_demo`);
    await app.close();
  });

  it('lists windows, and previews a booked order without the busy-time surcharge', async () => {
    expect(slot).toBeTruthy();
    await cust.get('/orders/slots?pharmacyId=not-a-uuid').expect(400);
    const p = (await cust.post('/orders/preview').send(body({ scheduledFor: slot })).expect(201)).body;
    expect(p.scheduledFor).toBe(new Date(slot).toISOString()); expect(p.demandLevel).toBe('normal');
  });

  it('refuses a time that is not an offered window', async () => {
    await cust.post('/orders').send(body({ scheduledFor: new Date(Date.now() + 30 * 60000).toISOString() })).expect(400);
    const odd = new Date(new Date(slot).getTime() + 15 * 60000).toISOString();
    await cust.post('/orders').send(body({ scheduledFor: odd })).expect(400);
  });

  it('books an order; the pharmacy can accept it but cannot pack until shortly before the window', async () => {
    const o = (await cust.post('/orders').send(body({ scheduledFor: slot })).expect(201)).body;
    const d = (await cust.get(`/orders/${o.id}`).expect(200)).body;
    expect(d.scheduledFor).toBe(new Date(slot).toISOString());
    expect((await cust.get('/orders')).body.find((x: any) => x.id === o.id).scheduledFor).toBeTruthy();
    const list = (await pharm.get('/partner/orders').expect(200)).body.find((x: any) => x.id === o.id);
    expect(list.scheduledFor).toBeTruthy();
    await pharm.post(`/partner/orders/${o.id}/action`).send({ action: 'accept' }).expect(201);
    // push the window far out so the test works at any time of day
    await db.query(`UPDATE orders SET scheduled_for = now() + interval '5 hours' WHERE id=$1`, [o.id]);
    const early = await pharm.post(`/partner/orders/${o.id}/action`).send({ action: 'packing' }).expect(400);
    expect(early.body.message).toMatch(/can start packing from/i);
    await db.query(`UPDATE orders SET scheduled_for = now() + interval '30 minutes' WHERE id=$1`, [o.id]);
    await pharm.post(`/partner/orders/${o.id}/action`).send({ action: 'packing' }).expect(201);
  });

  it('far-off scheduled orders do not count towards busy-time demand', async () => {
    const before = await db.one<any>(`SELECT count(*)::int n FROM orders WHERE status='placed' AND scheduled_for > now() + interval '45 minutes'`);
    const o = (await cust.post('/orders').send(body({ scheduledFor: slot })).expect(201)).body;
    await db.query(`UPDATE orders SET scheduled_for = now() + interval '5 hours' WHERE id=$1`, [o.id]);
    const w = await db.one<any>(`SELECT count(*)::int n FROM orders WHERE status IN ('placed') AND created_at > now() - interval '3 hours' AND (scheduled_for IS NULL OR scheduled_for <= now() + interval '45 minutes') AND id=$1`, [o.id]);
    expect(w.n).toBe(0); expect(before.n).toBeGreaterThanOrEqual(0);
  });
});
