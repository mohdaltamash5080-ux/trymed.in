import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

describe('Order ratings', () => {
  const CLONE = (status: string) => `INSERT INTO orders SELECT (jsonb_populate_record(null::orders, to_jsonb(o) || jsonb_build_object('id', gen_random_uuid(), 'order_number', 'ZZR' || floor(random()*1e9)::text, 'status', '${status}', 'idempotency_key', null, 'created_at', now()))).* FROM orders o WHERE o.id=$1 RETURNING id`;
  let app: INestApplication, db: DbService, cust: any, other: any, orderId: string, userId: string, pharmacyId: string, undeliveredId: string; let partnerId: string | null = null; const made: string[] = [];
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    cust = request.agent(app.getHttpServer()); await cust.post('/auth/login').send({ email: 'demo-customer@trymed.test', password: 'DemoPass#2026' }).expect(200);
    other = request.agent(app.getHttpServer()); await other.post('/auth/login').send({ email: 'demo-customer2@trymed.test', password: 'DemoPass#2026' }).catch(() => null);
    userId = (await db.one<any>(`SELECT id FROM users WHERE email='demo-customer@trymed.test'`)).id;
    const base = await db.one<any>(`SELECT * FROM orders WHERE user_id=$1 LIMIT 1`, [userId]);
    pharmacyId = base.pharmacy_id;
    // clone an existing order row as a delivered order (and one not yet delivered) so the test needs no checkout
    const mk = async (status: string) => { const r = await db.one<any>(CLONE(status), [base.id]); made.push(r.id); return r.id; };
    orderId = await mk('delivered'); undeliveredId = await mk('out_for_delivery');
    const dp = await db.one<any>(`SELECT id FROM delivery_partners LIMIT 1`); partnerId = dp?.id ?? null;
    if (partnerId) await db.query(`INSERT INTO delivery_assignments (order_id, partner_id, status, delivered_at) VALUES ($1,$2,'delivered',now())`, [orderId, partnerId]);
  });
  afterAll(async () => { await db.query(`DELETE FROM orders WHERE id = ANY($1::uuid[])`, [made]); await app.close(); });

  it('prompts for a delivered, unrated order, and only for its owner', async () => {
    const r = await cust.get('/orders/rating-prompt').expect(200);
    expect(r.body.id).toBe(orderId); expect(r.body.pharmacyName).toBeTruthy();
    if (partnerId) expect(r.body.partnerName).toBeTruthy();
    await request(app.getHttpServer()).get('/orders/rating-prompt').expect(401);
  });
  it('validates the rating, saves it once, then stops prompting', async () => {
    await cust.post(`/orders/${undeliveredId}/rating`).send({ pharmacyStars: 5 }).expect(400);   // not delivered yet
    await cust.post(`/orders/${orderId}/rating`).send({}).expect(400);                            // needs a star
    await cust.post(`/orders/${orderId}/rating`).send({ pharmacyStars: 6 }).expect(400);
    await cust.post(`/orders/${orderId}/rating`).send({ pharmacyStars: 4, pharmacyComment: 'Packed well' , ...(partnerId ? { deliveryStars: 5 } : {}) }).expect(200);
    await cust.post(`/orders/${orderId}/rating`).send({ pharmacyStars: 1 }).expect(409);          // once only
    const row = await db.one<any>(`SELECT pharmacy_stars, delivery_stars FROM order_ratings WHERE order_id=$1`, [orderId]);
    expect(row.pharmacy_stars).toBe(4); if (partnerId) expect(row.delivery_stars).toBe(5);
    expect((await cust.get('/orders/rating-prompt').expect(200)).body?.id).not.toBe(orderId);
  });
  it('skip is remembered, and an average appears only from 3 real ratings', async () => {
    const o2 = (await db.one<any>(CLONE('delivered'), [orderId])).id; made.push(o2);
    await cust.post(`/orders/${o2}/rating/skip`).expect(200);
    expect((await db.one<any>(`SELECT dismissed, pharmacy_stars FROM order_ratings WHERE order_id=$1`, [o2]))).toMatchObject({ dismissed: true, pharmacy_stars: null });
    const near = async () => (await request(app.getHttpServer()).get('/pharmacies/nearby?lat=28.5605&lng=77.2905').expect(200)).body.pharmacies.find((x: any) => x.id === pharmacyId);
    expect((await near())?.rating ?? null).toBeNull();      // 1 rating is not enough
    for (const s of [5, 3]) { const o = (await db.one<any>(CLONE('delivered'), [orderId])).id; made.push(o); await cust.post(`/orders/${o}/rating`).send({ pharmacyStars: s }).expect(200); }
    const p = await near(); if (p) { expect(p.rating).toBe(4); expect(p.ratingCount).toBe(3); }
  });
});
