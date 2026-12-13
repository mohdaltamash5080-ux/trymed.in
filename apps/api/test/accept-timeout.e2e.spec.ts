import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { OrdersService } from '../src/orders/orders.service';

describe('Orders the pharmacy does not answer', () => {
  let app: INestApplication, db: DbService, svc: OrdersService, cust: any, jamia: string, medId: string, addressId: string, userId: string;
  const email = `acc${Date.now()}@example.com`;
  const place = async (extra: any = {}) => (await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod', ...extra }).expect(201)).body.id as string;
  const age = (id: string, minutes: number) => db.query(`UPDATE order_status_history SET created_at = now() - make_interval(mins => $2) WHERE order_id=$1`, [id, minutes]);
  const status = async (id: string) => (await cust.get(`/orders/${id}`)).body;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService); svc = app.get(OrdersService);
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    medId = (await db.one<any>(`SELECT id FROM medicines WHERE name='Paracetamol Tablets'`)).id;
    cust = request.agent(app.getHttpServer());
    await cust.post('/auth/register').send({ fullName: 'Accept Tester', email, password: 'longpassword1' }).expect(201);
    userId = (await db.one<any>(`SELECT id FROM users WHERE email=$1`, [email])).id;
    addressId = (await cust.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
  });
  afterAll(async () => {
    await db.query(`DELETE FROM orders WHERE user_id=$1`, [userId]); await db.query(`DELETE FROM users WHERE id=$1`, [userId]);
    await db.query(`UPDATE pharmacy_inventory SET reserved_quantity = 0`); await app.close();
  });

  it('cancels an order left unanswered, releases its stock and tells the customer; leaves fresh orders alone', async () => {
    const inv = () => db.one<any>(`SELECT reserved_quantity r FROM pharmacy_inventory WHERE pharmacy_id=$1 AND medicine_id=$2`, [jamia, medId]);
    const r0 = (await inv()).r;
    const stale = await place(); const fresh = await place();
    expect((await inv()).r).toBe(r0 + 2);
    await age(stale, 30);
    await svc.expireUnaccepted();
    const s = await status(stale);
    expect(s.status).toBe('cancelled'); expect(s.cancelReason).toMatch(/did not respond/i);
    expect((await status(fresh)).status).toBe('placed');
    expect((await inv()).r).toBe(r0 + 1);
    const note = await db.one<any>(`SELECT title FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 1`, [userId]);
    expect(note.title).toMatch(/was cancelled/);
  });

  it('a booked order waits until an hour before its window; an accepted order is never cancelled', async () => {
    const booked = await place(); await age(booked, 60);
    await db.query(`UPDATE orders SET scheduled_for = now() + interval '5 hours' WHERE id=$1`, [booked]);
    await svc.expireUnaccepted(); expect((await status(booked)).status).toBe('placed');
    await db.query(`UPDATE orders SET scheduled_for = now() + interval '30 minutes' WHERE id=$1`, [booked]);
    await svc.expireUnaccepted(); expect((await status(booked)).status).toBe('cancelled');
    const accepted = await place(); await age(accepted, 60);
    await db.query(`UPDATE orders SET status='pharmacy_confirmed' WHERE id=$1`, [accepted]);
    await svc.expireUnaccepted(); expect((await status(accepted)).status).toBe('pharmacy_confirmed');
  });

  it('a paid order that is never answered is refunded', async () => {
    const id = await place(); await age(id, 30);
    await db.query(`UPDATE orders SET payment_method='online', payment_status='paid' WHERE id=$1`, [id]);
    await db.query(`INSERT INTO payments (order_id, provider, provider_order_id, amount_paise, status) SELECT id, 'demo', 'demo_acc_' || id, total_paise, 'paid' FROM orders WHERE id=$1`, [id]);
    await svc.expireUnaccepted();
    expect((await status(id)).status).toBe('refund_initiated');
    expect((await db.query(`SELECT 1 FROM refunds WHERE order_id=$1`, [id])).length).toBe(1);
  });
});
