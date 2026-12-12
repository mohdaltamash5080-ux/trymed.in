import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createHmac } from 'crypto';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { adminAgent } from './helpers';
import { PaymentsService } from '../src/payments/payments.service';

describe('Online payments, refunds, invoices (demo gateway + signature checks)', () => {
  let app: INestApplication, db: DbService, pay: PaymentsService;
  const stamp = Date.now(); const email = `pay${stamp}@example.com`;
  let cust: any, pharm: any, jamia: string, medId: string, addressId: string;
  const inv = () => db.one<any>(`SELECT i.* FROM pharmacy_inventory i WHERE i.pharmacy_id=$1 AND i.medicine_id=$2`, [jamia, medId]);
  const order = (method = 'online') => cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 2 }], paymentMethod: method });
  const sign = (secret: string, d: string) => createHmac('sha256', secret).update(d).digest('hex');

  beforeAll(async () => {
    delete process.env.CASHFREE_APP_ID; delete process.env.CASHFREE_SECRET_KEY;
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService); pay = app.get(PaymentsService);
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    medId = (await db.one<any>(`SELECT id FROM medicines WHERE name='Paracetamol Tablets'`)).id;
    cust = request.agent(app.getHttpServer());
    await cust.post('/auth/register').send({ fullName: 'Pay Tester', email, password: 'longpassword1' }).expect(201);
    addressId = (await cust.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
    pharm = request.agent(app.getHttpServer()); await pharm.post('/auth/login').send({ email: 'demo-pharmacist@trymed.test', password: 'DemoPass#2026' }).expect(200);
  });
  afterAll(async () => {
    const ids = (await db.query(`SELECT id FROM users WHERE email=$1`, [email])).map((r) => r.id);
    await db.query(`DELETE FROM orders WHERE user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE stock_adjustments SET actor_user_id = NULL WHERE actor_user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE pharmacy_inventory SET reserved_quantity = 0`);
    delete process.env.CASHFREE_APP_ID; delete process.env.CASHFREE_SECRET_KEY;
    await app.close();
  });

  it('online order waits for payment, reserves stock, and is hidden from the pharmacy until paid', async () => {
    const before = await inv();
    const r = await order().expect(201);
    expect(r.body.payment.provider).toBe('demo');
    const id = r.body.id;
    expect((await cust.get(`/orders/${id}`)).body.status).toBe('awaiting_payment');
    expect((await inv()).reserved_quantity).toBe(before.reserved_quantity + 2);
    const q = await pharm.get('/partner/orders').expect(200);
    expect(q.body.find((o: any) => o.id === id)).toBeUndefined();
    await cust.get(`/orders/${id}/invoice`).expect(400);
    await cust.post('/payments/demo/complete').send({ orderId: id, outcome: 'success' }).expect(200);
    expect((await cust.get(`/orders/${id}`)).body).toMatchObject({ status: 'placed', paymentStatus: 'paid' });
    await cust.post('/payments/demo/complete').send({ orderId: id, outcome: 'success' }).expect(400); // nothing waiting: idempotent
    expect((await pharm.get('/partner/orders')).body.find((o: any) => o.id === id)).toBeDefined();
  });

  it('failed payment can be retried; unpaid orders expire and release stock', async () => {
    const before = await inv();
    const id = (await order().expect(201)).body.id;
    await cust.post('/payments/demo/complete').send({ orderId: id, outcome: 'failure' }).expect(200);
    expect((await cust.get(`/orders/${id}`)).body.status).toBe('awaiting_payment');
    const retry = await cust.post(`/payments/orders/${id}/retry`).expect(201);
    expect(retry.body.providerOrderId).toBeDefined();
    await db.query(`UPDATE orders SET payment_expires_at = now() - interval '1 minute' WHERE id=$1`, [id]);
    await pay.expireUnpaid();
    expect((await cust.get(`/orders/${id}`)).body.status).toBe('cancelled');
    expect((await inv()).reserved_quantity).toBe(before.reserved_quantity);
    await cust.post(`/payments/orders/${id}/retry`).expect(400);
  });

  it('paid order cancelled by customer or pharmacy creates exactly one refund, processed by an admin', async () => {
    const id = (await order().expect(201)).body.id;
    await cust.post('/payments/demo/complete').send({ orderId: id, outcome: 'success' }).expect(200);
    await pharm.post(`/partner/orders/${id}/action`).send({ action: 'reject', note: 'Out of stock' }).expect(201);
    expect((await cust.get(`/orders/${id}`)).body.status).toBe('refund_initiated');
    expect((await db.query(`SELECT 1 FROM refunds WHERE order_id=$1`, [id])).length).toBe(1);
    const admin = await adminAgent(app);
    const rf = (await db.one<any>(`SELECT id FROM refunds WHERE order_id=$1`, [id])).id;
    await cust.post(`/admin/refunds/${rf}/process`).expect(403);
    await admin.post(`/admin/refunds/${rf}/process`).expect(201);
    expect((await cust.get(`/orders/${id}`)).body).toMatchObject({ status: 'refunded', paymentStatus: 'refunded' });
  });

  it('accepted paid order produces an invoice without a fabricated tax breakup', async () => {
    const id = (await order().expect(201)).body.id;
    await cust.post('/payments/demo/complete').send({ orderId: id, outcome: 'success' }).expect(200);
    await pharm.post(`/partner/orders/${id}/action`).send({ action: 'accept' }).expect(201);
    const pdf = await cust.get(`/orders/${id}/invoice.pdf`).buffer(true).parse((r: any, cb: any) => { const c: Buffer[] = []; r.on("data", (x: Buffer) => c.push(x)); r.on("end", () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf'); expect(pdf.headers['content-disposition']).toContain('.pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    await request(app.getHttpServer()).get(`/orders/${id}/invoice.pdf`).expect(401);
    const inv1 = await cust.get(`/orders/${id}/invoice`).expect(200);
    expect(inv1.text).toContain('INV-'); expect(inv1.text).toContain('legal tax document');
    await request(app.getHttpServer()).get(`/orders/${id}/invoice`).expect(401);
  });

  it('confirms payment only from what Cashfree itself reports (fake server, no real calls)', async () => {
    process.env.CASHFREE_APP_ID = 'cf_app_x'; process.env.CASHFREE_SECRET_KEY = 'secret_x';
    const id = (await order('cod').expect(201)).body.id;
    await db.query(`UPDATE orders SET status='awaiting_payment', payment_status='pending', payment_method='online', payment_expires_at=now()+interval '10 minutes' WHERE id=$1`, [id]);
    const o = await db.one<any>(`SELECT total_paise FROM orders WHERE id=$1`, [id]);
    await db.query(`INSERT INTO payments (order_id, provider, provider_order_id, amount_paise) VALUES ($1,'cashfree','cf_T1',$2)`, [id, o.total_paise]);
    let reply: any[] = [];
    const spy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(reply), { status: 200 }));
    try {
      expect((await cust.post('/payments/verify').send({ orderId: id }).expect(200)).body.status).toBe('pending'); // nothing paid yet
      reply = [{ cf_payment_id: 1, payment_status: 'FAILED', payment_amount: o.total_paise / 100 }];
      expect((await cust.post('/payments/verify').send({ orderId: id }).expect(200)).body.status).toBe('failed');
      expect((await cust.get(`/orders/${id}`)).body.status).toBe('awaiting_payment');
      reply = [{ cf_payment_id: 2, payment_status: 'SUCCESS', payment_amount: 1 }]; // wrong amount is refused
      await cust.post('/payments/verify').send({ orderId: id }).expect(400);
      expect((await cust.get(`/orders/${id}`)).body.status).toBe('awaiting_payment');
      reply = [{ cf_payment_id: 3, payment_status: 'SUCCESS', payment_amount: o.total_paise / 100, payment_group: 'upi' }];
      expect((await cust.post('/payments/verify').send({ orderId: id }).expect(200)).body.status).toBe('paid');
      expect((await cust.get(`/orders/${id}`)).body).toMatchObject({ status: 'placed', paymentStatus: 'paid' });
      expect((await cust.post('/payments/verify').send({ orderId: id }).expect(200)).body.status).toBe('paid'); // idempotent
      expect((await db.query(`SELECT 1 FROM payments WHERE order_id=$1 AND status='paid'`, [id])).length).toBe(1);
    } finally { spy.mockRestore(); }
  });

  it('webhook needs a valid signature, applies payment once, refunds late payments', async () => {
    process.env.CASHFREE_APP_ID = 'cf_app_x'; process.env.CASHFREE_SECRET_KEY = 'secret_x';
    const id = (await order('cod').expect(201)).body.id;
    await db.query(`UPDATE orders SET status='cancelled', payment_status='failed', payment_method='online' WHERE id=$1`, [id]); // expired earlier
    const o = await db.one<any>(`SELECT total_paise FROM orders WHERE id=$1`, [id]);
    await db.query(`INSERT INTO payments (order_id, provider, provider_order_id, amount_paise, status) VALUES ($1,'cashfree','cf_W1',$2,'created')`, [id, o.total_paise]);
    const raw = JSON.stringify({ data: { order: { order_id: 'cf_W1' }, payment: { cf_payment_id: '9001', payment_status: 'SUCCESS', payment_amount: o.total_paise / 100, payment_group: 'upi' } }, type: 'PAYMENT_SUCCESS_WEBHOOK' });
    const ts = String(Date.now());
    const cfSig = (secret: string) => createHmac('sha256', secret).update(ts + raw).digest('base64');
    const send = (sig: string) => request(app.getHttpServer()).post('/payments/webhook').set('Content-Type', 'application/json').set('x-webhook-signature', sig).set('x-webhook-timestamp', ts).send(raw);
    await send('bad').expect(403);
    await send(cfSig('other_secret')).expect(403);
    await send(cfSig('secret_x')).expect(200);
    expect((await cust.get(`/orders/${id}`)).body.status).toBe('refund_initiated'); // late payment on a cancelled order
    const dup = await send(cfSig('secret_x')).expect(200);
    expect(dup.body.duplicate).toBe(true);
    expect((await db.query(`SELECT 1 FROM refunds WHERE order_id=$1`, [id])).length).toBe(1);
    await db.query(`DELETE FROM processed_webhooks WHERE event_id LIKE 'cf:%:9001:%'`);
  });

  it('rejects amount mismatch and demo endpoints are closed outside demo mode', async () => {
    process.env.CASHFREE_APP_ID = 'rzp_test_x'; process.env.CASHFREE_SECRET_KEY = 'secret_x';
    const id = (await order('cod').expect(201)).body.id;
    await db.query(`INSERT INTO payments (order_id, provider, provider_order_id, amount_paise) VALUES ($1,'cashfree','cf_M1',1)`, [id]);
    await expect(pay.markPaid(id, 'cf_M1', 'pay_M1', 'upi', 999)).rejects.toThrow();
    await cust.post('/payments/demo/complete').send({ orderId: id, outcome: 'success' }).expect(403);
  });
});
