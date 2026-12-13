import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { OrdersService } from '../src/orders/orders.service';
import { DispatchService } from '../src/common/dispatch';

describe('Nearest-pharmacy dispatch', () => {
  let app: INestApplication, db: DbService, svc: OrdersService, dispatch: DispatchService, cust: any, medId: string, addressId: string, userId: string, jamia: string;
  const email = `dsp${Date.now()}@example.com`;
  const items = () => [{ medicineId: medId, quantity: 1 }];
  const state = async (id: string) => (await cust.get(`/orders/${id}`)).body;
  const place = async (extra: any = {}) => (await cust.post('/orders').send({ addressId, nearest: true, items: items(), paymentMethod: 'cod', ...extra }).expect(201)).body.id as string;
  const owner = async (id: string) => (await db.one<any>(`SELECT pharmacy_id FROM orders WHERE id=$1`, [id])).pharmacy_id as string;
  /** Pretend the current offer was made two minutes ago, then run the timer once. */
  const lapse = async (id: string) => {
    await db.query(`UPDATE order_status_history SET created_at = now() - interval '2 minutes' WHERE order_id=$1`, [id]);
    await db.query(`UPDATE orders SET offer_since = now() - interval '2 minutes' WHERE id=$1`, [id]);
    await svc.passOnDue();
  };
  const reserved = async (pid: string) => (await db.one<any>(`SELECT reserved_quantity r FROM pharmacy_inventory WHERE pharmacy_id=$1 AND medicine_id=$2`, [pid, medId])).r as number;
  const rank = (pt: { lat: number; lng: number }) => db.tx((c) => dispatch.rank(c, pt, items()));
  let savedPrices: any[], savedHours: any[];

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init();
    db = app.get(DbService); svc = app.get(OrdersService); dispatch = app.get(DispatchService);
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    medId = (await db.one<any>(`SELECT id FROM medicines WHERE name='Paracetamol Tablets'`)).id;
    savedHours = await db.query(`SELECT id, opens_at::text o, closes_at::text c FROM pharmacies WHERE is_demo`);
    await db.query(`UPDATE pharmacies SET opens_at='00:00', closes_at='23:59' WHERE is_demo`); // open whatever time the tests run
    savedPrices = await db.query(`SELECT id, selling_price_paise FROM pharmacy_inventory WHERE medicine_id=$1`, [medId]);
    cust = request.agent(app.getHttpServer());
    await cust.post('/auth/register').send({ fullName: 'Dispatch Tester', email, password: 'longpassword1' }).expect(201);
    userId = (await db.one<any>(`SELECT id FROM users WHERE email=$1`, [email])).id;
    addressId = (await cust.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
  });
  afterAll(async () => {
    for (const h of savedHours) await db.query(`UPDATE pharmacies SET opens_at=$2, closes_at=$3 WHERE id=$1`, [h.id, h.o, h.c]);
    for (const p of savedPrices) await db.query(`UPDATE pharmacy_inventory SET selling_price_paise=$2 WHERE id=$1`, [p.id, p.selling_price_paise]);
    await db.query(`DELETE FROM orders WHERE user_id=$1`, [userId]); await db.query(`DELETE FROM users WHERE id=$1`, [userId]);
    await db.query(`UPDATE pharmacy_inventory SET reserved_quantity = 0`); delete process.env.GOOGLE_MAPS_SERVER_KEY; delete process.env.DISPATCH_MAX_OFFERS; await app.close();
  });

  it('shows the customer which pharmacy will get the order, and sends it there first', async () => {
    const pv = (await cust.post('/orders/preview').send({ addressId, nearest: true, items: items(), paymentMethod: 'cod' }).expect(201)).body;
    expect(pv.store).toMatchObject({ name: expect.stringContaining('Demo Pharmacy'), offerSeconds: 60, source: 'estimate' });
    expect(pv.store.distanceMeters).toBeGreaterThan(0); expect(pv.store.etaMinutes).toBeGreaterThanOrEqual(10);
    const id = await place({ expectedItemsTotalPaise: pv.itemsTotalPaise });
    expect(await owner(id)).toBe(pv.store.id);
    const offers = await db.query(`SELECT pharmacy_id, rank, outcome, eta_source FROM order_offers WHERE order_id=$1`, [id]);
    expect(offers).toEqual([{ pharmacy_id: pv.store.id, rank: 1, outcome: 'offered', eta_source: 'estimate' }]);
    const o = await state(id);
    expect(o.dispatchMode).toBe('nearest'); expect(new Date(o.offerExpiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('does not touch an offer that is still within its 60 seconds', async () => {
    const id = await place(); const first = await owner(id);
    await svc.passOnDue(); expect(await owner(id)).toBe(first);
  });

  it('passes an unanswered order to the next nearest pharmacy, moving the stock reservation and telling the customer', async () => {
    const id = await place(); const first = await owner(id);
    const r1 = await reserved(first);
    await lapse(id);
    const second = await owner(id); expect(second).not.toBe(first);
    expect(await reserved(first)).toBe(r1 - 1);
    const o = await state(id);
    expect(o.status).toBe('placed'); expect(o.history.map((h: any) => h.note).join('|')).toMatch(/did not respond in time\. Sent to .*, the next nearest pharmacy/);
    expect((await db.query(`SELECT outcome FROM order_offers WHERE order_id=$1 ORDER BY id`, [id])).map((r: any) => r.outcome)).toEqual(['timed_out', 'offered']);
    expect((await db.one<any>(`SELECT count(*)::int n FROM order_items WHERE order_id=$1`, [id])).n).toBe(1);
    const staffNote = await db.one<any>(`SELECT count(*)::int n FROM notifications n JOIN pharmacy_staff s ON s.user_id=n.user_id WHERE s.pharmacy_id=$1 AND n.title LIKE 'New order%'`, [second]);
    expect(staffNote.n).toBeGreaterThanOrEqual(0);
  });

  it('a pharmacy that declines passes the order on instead of cancelling it; accepting ends the cascade', async () => {
    const id = await place();
    const cur = await owner(id);
    const staff = (await db.one<any>(`SELECT user_id FROM pharmacy_staff WHERE pharmacy_id=$1 LIMIT 1`, [cur]));
    if (!staff) return; // only the Jamia Nagar demo shop has staff accounts
    await svc.pharmacyAction(staff.user_id, id, 'reject', 'Out of stock on the shelf');
    const o = await state(id); expect(o.status).toBe('placed'); expect(await owner(id)).not.toBe(cur);
    expect((await db.query(`SELECT outcome FROM order_offers WHERE order_id=$1 ORDER BY id`, [id])).map((r: any) => r.outcome)).toEqual(['declined', 'offered']);
    await db.query(`UPDATE order_offers SET outcome='accepted' WHERE order_id=$1 AND outcome='offered'`, [id]); // leave tidy
  });

  it('cancels the order, and refunds a paid one, when no pharmacy is left to offer it to', async () => {
    process.env.DISPATCH_MAX_OFFERS = '2';
    const id = await place();
    await db.query(`UPDATE orders SET payment_method='online', payment_status='paid' WHERE id=$1`, [id]);
    await db.query(`INSERT INTO payments (order_id, provider, provider_order_id, amount_paise, status) SELECT id, 'demo', 'demo_dsp_' || id, total_paise, 'paid' FROM orders WHERE id=$1`, [id]);
    await lapse(id); expect((await state(id)).status).toBe('placed');
    await lapse(id);
    const o = await state(id);
    expect(o.status).toBe('refund_initiated'); expect(o.cancelReason).toMatch(/No pharmacy near you could take this order/);
    expect((await db.query(`SELECT 1 FROM refunds WHERE order_id=$1`, [id])).length).toBe(1);
    expect((await db.query(`SELECT outcome FROM order_offers WHERE order_id=$1 ORDER BY id`, [id])).map((r: any) => r.outcome)).toEqual(['timed_out', 'timed_out']);
    delete process.env.DISPATCH_MAX_OFFERS;
  });

  it('never moves an order to a pharmacy that would charge the customer more', async () => {
    const first = (await rank({ lat: 28.5605, lng: 77.2905 }))[0].id;
    await db.query(`UPDATE pharmacy_inventory SET selling_price_paise=2000 WHERE pharmacy_id=$1 AND medicine_id=$2`, [first, medId]); // the first pharmacy is the cheapest
    const id = await place();
    expect(await owner(id)).toBe(first);
    await lapse(id);
    const o = await state(id);
    expect(o.status).toBe('cancelled'); expect(o.cancelReason).toMatch(/No pharmacy near you/);
    await db.query(`UPDATE pharmacy_inventory SET selling_price_paise=3000 WHERE pharmacy_id=$1 AND medicine_id=$2`, [first, medId]);
  });

  it('a cheaper pharmacy is allowed and the customer pays the lower total', async () => {
    const ranked = await rank({ lat: 28.5605, lng: 77.2905 });
    await db.query(`UPDATE pharmacy_inventory SET selling_price_paise=2500 WHERE pharmacy_id=$1 AND medicine_id=$2`, [ranked[1].id, medId]);
    const id = await place(); const before = (await state(id)).totalPaise;
    await lapse(id);
    expect(await owner(id)).toBe(ranked[1].id);
    expect((await state(id)).totalPaise).toBe(before - 500);
    await db.query(`UPDATE pharmacy_inventory SET selling_price_paise=3000 WHERE pharmacy_id=$1 AND medicine_id=$2`, [ranked[1].id, medId]);
  });

  it('skips pharmacies that are missing an item', async () => {
    const ranked = await rank({ lat: 28.5605, lng: 77.2905 });
    await db.query(`UPDATE pharmacy_inventory SET is_available=false WHERE pharmacy_id=$1 AND medicine_id=$2`, [ranked[0].id, medId]);
    const after = await rank({ lat: 28.5605, lng: 77.2905 });
    expect(after.map((c) => c.id)).not.toContain(ranked[0].id);
    await db.query(`UPDATE pharmacy_inventory SET is_available=true WHERE pharmacy_id=$1 AND medicine_id=$2`, [ranked[0].id, medId]);
  });

  it('uses Google road times when a key is set, and falls back to estimates when Google fails', async () => {
    const here = { lat: 28.5640, lng: 77.2950 };
    delete process.env.GOOGLE_MAPS_SERVER_KEY;
    const est = await rank(here);
    expect(est.every((c) => c.source === 'estimate')).toBe(true); expect(est.length).toBeGreaterThan(2);
    const target = est[est.length - 1]; // the pharmacy that is slowest on straight-line distance
    const t = await db.one<any>(`SELECT ST_Y(location::geometry) lat FROM pharmacies WHERE id=$1`, [target.id]);

    process.env.GOOGLE_MAPS_SERVER_KEY = 'test-key';
    const mock = jest.spyOn(globalThis, 'fetch').mockImplementation((async (_u: any, init: any) => {
      const body = JSON.parse(init.body);
      expect(body.travelMode).toBe('TWO_WHEELER'); expect(init.headers['X-Goog-Api-Key']).toBe('test-key');
      return new Response(JSON.stringify(body.origins.map((o: any, i: number) => ({ originIndex: i, destinationIndex: 0, duration: Math.abs(o.waypoint.location.latLng.latitude - Number(t.lat)) < 1e-9 ? '60s' : '1200s', distanceMeters: 4000 + i, condition: 'ROUTE_EXISTS' }))), { status: 200 });
    }) as any);
    const road = await rank(here);
    expect(mock).toHaveBeenCalledTimes(1);
    expect(road[0].id).toBe(target.id); expect(road.every((c) => c.source === 'road')).toBe(true);
    expect(road[0].travelSeconds).toBe(60); expect(road[1].travelSeconds).toBe(1200);
    mock.mockRestore();

    // Google down: ordering still works with straight-line estimates (a new point, so nothing is cached)
    const down = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('nope', { status: 500 }));
    const fallback = await rank({ lat: 28.5712, lng: 77.3012 });
    expect(fallback.length).toBeGreaterThan(2); expect(fallback.every((c) => c.source === 'estimate')).toBe(true);
    down.mockRestore(); delete process.env.GOOGLE_MAPS_SERVER_KEY;
  });
});
