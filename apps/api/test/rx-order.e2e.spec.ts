import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { OrdersService } from '../src/orders/orders.service';

const MOBILE = '+9198' + String(Date.now()).slice(-8);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')]);

describe('Order with a prescription: placed first, checked by the pharmacist after', () => {
  let app: INestApplication, db: DbService, cust: any, pharm: any, userId: string, addressId: string, jamia: string, medId: string;
  const email = `rxo${Date.now()}@example.com`;
  const upload = async () => (await cust.post('/prescriptions').field('pharmacyId', jamia).field('consent', 'true').field('patientName', 'Rx Tester').attach('files', PDF, { filename: 'rx.pdf', contentType: 'application/pdf' }).expect(201)).body.id as string;
  const order = (prescriptionId: string, extra: any = {}) => cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], prescriptionId, paymentMethod: 'cod', ...extra });
  const status = async (id: string) => (await cust.get(`/orders/${id}`).expect(200)).body;
  const reserved = async () => (await db.one<any>(`SELECT reserved_quantity r, quantity q FROM pharmacy_inventory WHERE pharmacy_id=$1 AND medicine_id=$2`, [jamia, medId]));

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init();
    db = app.get(DbService);
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    medId = (await db.one<any>(`SELECT id FROM medicines WHERE name='Amlodipine Tablets'`)).id;
    await db.query(`UPDATE pharmacies SET opens_at='00:00', closes_at='23:59' WHERE id=$1`, [jamia]);
    cust = request.agent(app.getHttpServer());
    await cust.post('/auth/register').send({ fullName: 'Rx Order Tester', email, password: 'longpassword1' }).expect(201);
    userId = (await db.one<any>(`SELECT id FROM users WHERE email=$1`, [email])).id;
    await db.query(`UPDATE users SET mobile=$2 WHERE id=$1`, [userId, MOBILE]);
    addressId = (await cust.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
    pharm = request.agent(app.getHttpServer());
    await pharm.post('/auth/login').send({ email: 'demo-pharmacist@trymed.test', password: 'DemoPass#2026' }).expect(200);
  });
  afterAll(async () => {
    await db.query(`DELETE FROM orders WHERE user_id=$1`, [userId]); await db.query(`DELETE FROM prescription_reviews WHERE reviewer_user_id=$1`, [userId]); await db.query(`DELETE FROM prescriptions WHERE user_id=$1`, [userId]); await db.query(`DELETE FROM users WHERE id=$1`, [userId]);
    await db.query(`UPDATE pharmacy_inventory SET reserved_quantity = 0`); await app.close();
  });

  it('refuses a prescription-only medicine without a prescription', async () => {
    const r = await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod' });
    expect(r.status).toBe(403);
  });

  it('places the order, holds it for review, and dispatches only after approval', async () => {
    const rx = await upload();
    const before = await reserved();
    const placed = (await order(rx).expect(201)).body;
    expect((await status(placed.id)).status).toBe('prescription_review');
    expect((await reserved()).r).toBe(before.r + 1);

    // The pharmacy cannot just accept or pack it: the prescription decides.
    const list = (await pharm.get('/partner/orders').expect(200)).body.find((o: any) => o.id === placed.id);
    expect(list.status).toBe('prescription_review'); expect(list.prescriptionId).toBe(rx);
    await pharm.post(`/partner/orders/${placed.id}/action`).send({ action: 'accept' }).expect(400);

    // The pharmacist sees the order and how to reach the customer while it waits.
    const view = (await pharm.get(`/partner/prescriptions/${rx}`).expect(200)).body;
    expect(view.order.orderNumber).toBe(placed.orderNumber); expect(view.order.customerMobile).toBe(MOBILE); expect(view.order.waiting).toBe(true);

    // A question for the customer keeps the order waiting; the pharmacist can still approve afterwards.
    await pharm.post(`/partner/prescriptions/${rx}/decision`).send({ action: 'clarify', note: 'Which strength did the doctor write?' }).expect(201);
    expect((await status(placed.id)).status).toBe('prescription_review');
    await pharm.post(`/partner/prescriptions/${rx}/decision`).send({ action: 'approve' }).expect(201);
    const after = await status(placed.id);
    expect(after.status).toBe('pharmacy_confirmed');
    const inv = await reserved(); expect(inv.r).toBe(before.r); expect(inv.q).toBe(before.q - 1);
    // After approval the customer no longer appears with contact details in the prescription view.
    const v2 = (await pharm.get(`/partner/prescriptions/${rx}`).expect(200)).body; expect(v2.order.customerMobile).toBeUndefined();
    await db.query(`UPDATE pharmacy_inventory SET quantity = quantity + 1 WHERE pharmacy_id=$1 AND medicine_id=$2`, [jamia, medId]);
  });

  it('cancels a cash order when the pharmacist rejects the prescription, and frees the stock', async () => {
    const rx = await upload(); const before = await reserved();
    const placed = (await order(rx).expect(201)).body;
    await pharm.post(`/partner/prescriptions/${rx}/decision`).send({ action: 'reject' }).expect(400); // a reason is required
    await pharm.post(`/partner/prescriptions/${rx}/decision`).send({ action: 'reject', note: 'Prescription is not readable' }).expect(201);
    const o = await status(placed.id);
    expect(o.status).toBe('cancelled'); expect(o.cancelReason).toMatch(/Prescription rejected: Prescription is not readable/);
    expect((await reserved()).r).toBe(before.r);
  });

  it('refunds an order that was already paid online when the prescription is rejected', async () => {
    const rx = await upload();
    const placed = (await order(rx).expect(201)).body;
    // Pretend the customer paid online (the gateway is not available in tests).
    await db.query(`UPDATE orders SET payment_method='online', payment_status='paid' WHERE id=$1`, [placed.id]);
    await db.query(`INSERT INTO payments (order_id, provider, provider_order_id, amount_paise, status, paid_at) VALUES ($1,'demo',$2,$3,'paid',now())`, [placed.id, `t-${Date.now()}`, placed.totalPaise]);
    await pharm.post(`/partner/prescriptions/${rx}/decision`).send({ action: 'reject', note: 'Doctor details missing' }).expect(201);
    expect((await status(placed.id)).status).toBe('refund_initiated');
    expect((await db.one<any>(`SELECT count(*)::int n FROM refunds WHERE order_id=$1`, [placed.id])).n).toBe(1);
  });

  it('refuses to reuse a prescription that already has an order, and cancels unchecked orders after the review time', async () => {
    const rx = await upload();
    const placed = (await order(rx).expect(201)).body;
    await order(rx).expect(400);
    await db.query(`UPDATE orders SET created_at = now() - interval '13 hours' WHERE id=$1`, [placed.id]);
    await app.get(OrdersService).expireUnreviewed();
    expect((await status(placed.id)).status).toBe('cancelled');
    expect((await reserved()).r).toBe(0);
  });

  it('lets a prescription order be booked for a later window, and tells the customer when a closed pharmacy opens', async () => {
    const rx = await upload();
    const view = (await cust.get(`/prescriptions/${rx}`).expect(200)).body;
    expect(view.pharmacyId).toBe(jamia); expect(view.pharmacyOpensAt).toBeNull();            // open round the clock in this test
    const before = (await db.one<any>(`SELECT special_days, weekly_hours FROM pharmacies WHERE id=$1`, [jamia]));
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    try {
      await db.query(`UPDATE pharmacies SET special_days=$2::jsonb WHERE id=$1`, [jamia, JSON.stringify([{ date: today, closed: true }])]);
      const closed = (await cust.get(`/prescriptions/${rx}`).expect(200)).body;
      expect(closed.pharmacyOpensAt).toMatch(/^\d{4}-\d\d-\d\dT/); expect(new Date(closed.pharmacyOpensAt).getTime()).toBeGreaterThan(Date.now());
      const days = (await cust.get(`/orders/slots?pharmacyId=${jamia}`).expect(200)).body.days as any[];
      const slot = days.flatMap((d) => d.slots)[0]; expect(slot).toBeTruthy();
      const placed = (await order(rx, { scheduledFor: slot.startsAt }).expect(201)).body;
      const o = await status(placed.id);
      expect(o.status).toBe('prescription_review'); expect(new Date(o.scheduledFor).toISOString()).toBe(slot.startsAt);
      await order(await upload(), { scheduledFor: new Date(Date.now() + 5 * 60_000).toISOString() }).expect(400);   // a window that is not on offer is still refused
    } finally { await db.query(`UPDATE pharmacies SET special_days=$2::jsonb WHERE id=$1`, [jamia, before.special_days === null ? null : JSON.stringify(before.special_days)]); }
  });
});
