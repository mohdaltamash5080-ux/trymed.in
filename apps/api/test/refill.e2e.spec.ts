import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { RemindersService } from '../src/notifications/reminders.service';

describe('Order-again reminders', () => {
  let app: INestApplication, db: DbService, svc: RemindersService, cust: any, other: any, orderId: string, uid: string;
  const stamp = Date.now(); const emails = [`rf${stamp}@example.com`, `rg${stamp}@example.com`];
  const signup = async (email: string) => { const a = request.agent(app.getHttpServer()); await a.post('/auth/register').send({ fullName: 'Refill Tester', email, password: 'longpassword1' }).expect(201); return a; };
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService); svc = app.get(RemindersService);
    [cust, other] = await Promise.all(emails.map(signup));
    uid = (await db.one<any>(`SELECT id FROM users WHERE email=$1`, [emails[0]])).id;
    const addressId = (await cust.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
    const jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    const med = (await db.one<any>(`SELECT id FROM medicines WHERE name='Paracetamol Tablets'`)).id;
    orderId = (await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: med, quantity: 1 }], paymentMethod: 'cod' }).expect(201)).body.id;
  });
  afterAll(async () => {
    await db.query(`DELETE FROM orders WHERE user_id=$1`, [uid]); await db.query(`DELETE FROM notifications WHERE user_id=$1`, [uid]);
    await db.query(`UPDATE pharmacy_inventory SET reserved_quantity = 0`);
    await db.query(`DELETE FROM customer_profiles WHERE user_id = ANY($1::uuid[])`, [[uid]]); await db.query(`DELETE FROM refresh_sessions WHERE user_id=$1`, [uid]);
    await db.query(`DELETE FROM users WHERE email = ANY($1)`, [emails]); await app.close();
  });

  it('can be set only once the order is delivered, and only by its owner', async () => {
    await cust.post(`/orders/${orderId}/refill`).send({ days: 30 }).expect(400);
    await db.query(`UPDATE orders SET status='delivered' WHERE id=$1`, [orderId]);
    await cust.post(`/orders/${orderId}/refill`).send({ days: 5 }).expect(400);      // only the offered intervals
    await other.post(`/orders/${orderId}/refill`).send({ days: 30 }).expect(404);    // not their order
    await cust.post(`/orders/${orderId}/refill`).send({ days: 30 }).expect(200);
    expect((await cust.get(`/orders/${orderId}`)).body.refill).toMatchObject({ sent: false });
  });
  it('sends one generic reminder when due, in daytime only, and can be removed', async () => {
    await db.query(`UPDATE refill_reminders SET remind_at = '2026-12-01T00:00:00Z' WHERE order_id=$1`, [orderId]);
    const night = new Date('2026-12-14T21:30:00Z'); // 03:00 in India
    process.env.REMINDERS_RESPECT_HOURS = 'true';
    expect((await svc.run(night)).refills).toBe(0);
    const day = new Date('2026-12-14T05:30:00Z'); // 11:00 in India
    expect((await svc.run(day)).refills).toBeGreaterThanOrEqual(1);
    expect((await svc.run(day)).refills).toBe(0); // once only
    const n = await db.one<any>(`SELECT title, body, link FROM notifications WHERE user_id=$1 AND title='Time to order again?'`, [uid]);
    expect(n.link).toBe(`/orders/${orderId}`); expect(n.body).not.toMatch(/paracetamol/i);
    expect((await cust.get(`/orders/${orderId}`)).body.refill.sent).toBe(true);
    await cust.delete(`/orders/${orderId}/refill`).expect(200);
    expect((await cust.get(`/orders/${orderId}`)).body.refill).toBeNull();
  });
});
