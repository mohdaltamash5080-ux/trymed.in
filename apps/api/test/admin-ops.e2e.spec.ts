import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { adminAgent } from './helpers';

describe('Admin analytics, settings, settlements and support', () => {
  let app: INestApplication, db: DbService;
  const stamp = Date.now(); const emails = [`sc${stamp}@example.com`, `so${stamp}@example.com`];
  let cust: any, other: any, admin: any, owner: any, jamia: string, medId: string, addressId: string;
  const settlementIds: string[] = [];
  const http = () => app.getHttpServer();
  const signup = async (email: string) => { const a = request.agent(http()); await a.post('/auth/register').send({ fullName: 'Test Person', email, password: 'longpassword1' }).expect(201); return a; };
  const login = async (email: string) => { const a = request.agent(http()); await a.post('/auth/login').send({ email, password: 'DemoPass#2026' }).expect(200); return a; };
  let originalSettings: any;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    medId = (await db.one<any>(`SELECT id FROM medicines WHERE name='Paracetamol Tablets'`)).id;
    [cust, other] = await Promise.all(emails.map(signup)); admin = await adminAgent(app); owner = await login('demo-owner@trymed.test');
    addressId = (await cust.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
    originalSettings = await db.query(`SELECT key, value FROM platform_settings`);
  });
  afterAll(async () => {
    const ids = (await db.query(`SELECT id FROM users WHERE email = ANY($1)`, [emails])).map((r) => r.id);
    await db.query(`DELETE FROM orders WHERE user_id = ANY($1::uuid[])`, [ids]);
    if (settlementIds.length) { await db.query(`UPDATE orders SET settlement_id=NULL WHERE settlement_id = ANY($1::uuid[])`, [settlementIds]); await db.query(`DELETE FROM settlements WHERE id = ANY($1::uuid[])`, [settlementIds]); }
    await db.query(`DELETE FROM cod_deposits WHERE reference LIKE 'UTR-COD-TEST%'`);
    await db.query(`DELETE FROM support_tickets WHERE user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM platform_settings`);
    for (const r of originalSettings) await db.query(`INSERT INTO platform_settings (key, value) VALUES ($1,$2::jsonb)`, [r.key, JSON.stringify(r.value)]);
    await db.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE pharmacy_inventory SET reserved_quantity = 0`);
    await app.close();
  });

  it('keeps admin endpoints away from customers and pharmacy staff', async () => {
    for (const path of ['/admin/analytics', '/admin/settings', '/admin/settlements', '/admin/support/tickets']) { await cust.get(path).expect(403); await owner.get(path).expect(403); }
    await request(http()).get('/admin/analytics').expect(401);
  });

  it('returns real analytics with the expected shape', async () => {
    const a = (await admin.get('/admin/analytics?days=7').expect(200)).body;
    expect(a.byDay).toHaveLength(7); expect(a.totals.orders).toBeGreaterThanOrEqual(0); expect(a.operations).toHaveProperty('openTickets');
    const before = a.totals.orders;
    await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod' }).expect(201);
    expect((await admin.get('/admin/analytics?days=7').expect(200)).body.totals.orders).toBe(before + 1);
  });

  it('validates settings and applies new fees to checkout previews', async () => {
    await admin.put('/admin/settings').send({ platformFeePaise: -1 }).expect(400);
    await admin.put('/admin/settings').send({ commissionBps: 9000 }).expect(400);
    await admin.put('/admin/settings').send({ platformFeePaise: 700 }).expect(200);
    const p = await cust.post('/orders/preview').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod' }).expect(201);
    expect(p.body.platformFeePaise).toBe(700);
    expect(p.body).toMatchObject({ demandLevel: 'normal', etaExtraMinutes: 0 });
    // busy-time settings must be consistent, and an order whose confirmed delivery fee no longer matches is refused, not charged differently
    await admin.put('/admin/settings').send({ busyAtRatio10: 50, veryBusyAtRatio10: 40 }).expect(400);
    await admin.put('/admin/settings').send({ busyFeePaise: 100 }).expect(400);
    await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod', expectedDeliveryFeePaise: p.body.deliveryFeePaise + 1000 }).expect(409);
    expect((await db.one<any>(`SELECT 1 AS x FROM audit_logs WHERE action='settings.update' ORDER BY id DESC LIMIT 1`))).toBeTruthy();
  });

  it('settles delivered orders once, only with a configured commission', async () => {
    const id = (await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 2 }], paymentMethod: 'cod' }).expect(201)).body.id;
    await db.query(`UPDATE orders SET status='delivered', delivered_at=now() WHERE id=$1`, [id]);
    await db.query(`DELETE FROM platform_settings WHERE key='commissionBps'`);
    const until = new Date().toISOString().slice(0, 10);
    await admin.post('/admin/settlements').send({ pharmacyId: jamia, until }).expect(400); // no commission configured
    await admin.put('/admin/settings').send({ commissionBps: 1000 }).expect(200);
    const u = (await admin.get(`/admin/settlements/unsettled?until=${until}`).expect(200)).body;
    expect(u.commissionBps).toBe(1000); expect(u.rows.find((r: any) => r.pharmacyId === jamia).orderCount).toBeGreaterThanOrEqual(1);
    const s = (await admin.post('/admin/settlements').send({ pharmacyId: jamia, until }).expect(201)).body; settlementIds.push(s.id);
    expect(s.commissionPaise).toBe(Math.round(s.grossPaise * 0.1)); expect(s.netPaise).toBe(s.grossPaise - s.commissionPaise);
    await admin.post('/admin/settlements').send({ pharmacyId: jamia, until }).expect(400); // nothing left: no double settlement
    expect((await owner.get('/partner/settlements').expect(200)).body.find((x: any) => x.id === s.id).status).toBe('pending');
    await cust.get('/partner/settlements').expect(403);
    await admin.post(`/admin/settlements/${s.id}/paid`).send({ reference: 'UTR-TEST-1' }).expect(200);
    await admin.post(`/admin/settlements/${s.id}/paid`).send({ reference: 'UTR-TEST-2' }).expect(404);
  });

  it('uses a pharmacy-specific commission rate when set, and the platform rate otherwise', async () => {
    const id = (await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod' }).expect(201)).body.id;
    await db.query(`UPDATE orders SET status='delivered', delivered_at=now() WHERE id=$1`, [id]);
    const until = new Date().toISOString().slice(0, 10);
    await cust.put(`/admin/settlements/rates/${jamia}`).send({ commissionBps: 500 }).expect(403);
    await admin.put(`/admin/settlements/rates/${jamia}`).send({ commissionBps: 6000 }).expect(400); // above the 50% limit
    await admin.put(`/admin/settlements/rates/${jamia}`).send({ commissionBps: 500 }).expect(200);
    const u = (await admin.get(`/admin/settlements/unsettled?until=${until}`).expect(200)).body.rows.find((r: any) => r.pharmacyId === jamia);
    expect(u.commissionBps).toBe(500); expect(u.usesOverride).toBe(true);
    const s = (await admin.post('/admin/settlements').send({ pharmacyId: jamia, until }).expect(201)).body; settlementIds.push(s.id);
    expect(s.commissionPaise).toBe(Math.round(s.grossPaise * 0.05));
    expect((await db.one<any>(`SELECT commission_bps AS b FROM settlements WHERE id=$1`, [s.id])).b).toBe(500);
    await admin.put(`/admin/settlements/rates/${jamia}`).send({ commissionBps: null }).expect(200);
    expect((await db.one<any>(`SELECT commission_bps AS b FROM pharmacies WHERE id=$1`, [jamia])).b).toBeNull();
  });

  it('reconciles cash collected on COD orders against deposits recorded by finance', async () => {
    const partner = await db.one<any>(`SELECT id, user_id FROM delivery_partners WHERE is_demo ORDER BY created_at LIMIT 1`);
    const before = (await admin.get('/admin/cod').expect(200)).body.find((r: any) => r.partnerId === partner.id);
    const base = before ? before.outstandingPaise : 0;
    const o = (await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod' }).expect(201)).body;
    await db.query(`UPDATE orders SET status='delivered', delivered_at=now() WHERE id=$1`, [o.id]);
    await db.query(`INSERT INTO delivery_assignments (order_id, partner_id, status, delivered_at) VALUES ($1,$2,'delivered',now())`, [o.id, partner.id]);
    const total = (await db.one<any>(`SELECT total_paise AS t FROM orders WHERE id=$1`, [o.id])).t;
    const after = (await admin.get('/admin/cod').expect(200)).body.find((r: any) => r.partnerId === partner.id);
    expect(after.outstandingPaise).toBe(base + total);
    await cust.get('/admin/cod').expect(403);
    await admin.post('/admin/cod/deposits').send({ partnerId: partner.id, amountPaise: base + total + 1, reference: 'UTR-COD-TEST-X' }).expect(400); // more than outstanding
    await admin.post('/admin/cod/deposits').send({ partnerId: partner.id, amountPaise: total, reference: 'UTR-COD-TEST-1' }).expect(201);
    expect((await admin.get('/admin/cod').expect(200)).body.find((r: any) => r.partnerId === partner.id).outstandingPaise).toBe(base);
    expect((await admin.get('/admin/cod/deposits').expect(200)).body.some((d: any) => d.reference === 'UTR-COD-TEST-1')).toBe(true);
    const mine = await login('demo-delivery@trymed.test'); const c = (await mine.get('/delivery/cash').expect(200)).body;
    expect(c.outstandingPaise).toBe(c.collectedPaise - c.depositedPaise);
  });

  it('offers a reorder with today\'s availability, only to the order owner', async () => {
    const id = (await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 2 }], paymentMethod: 'cod' }).expect(201)).body.id;
    const r = (await cust.get(`/orders/${id}/reorder`).expect(200)).body;
    expect(r.pharmacyId).toBe(jamia); expect(r.items[0]).toMatchObject({ medicineId: medId, status: 'ok', quantity: 2 }); expect(r.items[0].pricePaise).toBeGreaterThan(0);
    await other.get(`/orders/${id}/reorder`).expect(404);
    await db.query(`UPDATE pharmacy_inventory SET is_available=false WHERE pharmacy_id=$1 AND medicine_id=$2`, [jamia, medId]);
    try { expect((await cust.get(`/orders/${id}/reorder`).expect(200)).body.items[0]).toMatchObject({ status: 'unavailable', quantity: 0, pricePaise: null }); }
    finally { await db.query(`UPDATE pharmacy_inventory SET is_available=true WHERE pharmacy_id=$1 AND medicine_id=$2`, [jamia, medId]); }
  });

  it('supports tickets: private to the owner, staff replies, status flow', async () => {
    const t = (await cust.post('/support/tickets').send({ category: 'other', subject: 'Need help', body: 'Hello there' }).expect(201)).body;
    await cust.post('/support/tickets').send({ category: 'order', subject: 'Bad order', body: 'x', orderId: '00000000-0000-4000-8000-000000000000' }).expect(400);
    await other.get(`/support/tickets/${t.id}`).expect(404);
    await other.post(`/support/tickets/${t.id}/reply`).send({ body: 'hi' }).expect(404);
    expect((await admin.get('/admin/support/tickets?status=open').expect(200)).body.some((x: any) => x.id === t.id)).toBe(true);
    await admin.post(`/admin/support/tickets/${t.id}/reply`).send({ body: 'We are looking into it' }).expect(201);
    let d = (await cust.get(`/support/tickets/${t.id}`).expect(200)).body; expect(d.status).toBe('in_progress'); expect(d.messages.map((m: any) => m.fromStaff)).toEqual([false, true]);
    await admin.post(`/admin/support/tickets/${t.id}/status`).send({ status: 'resolved' }).expect(200);
    await cust.post(`/support/tickets/${t.id}/reply`).send({ body: 'Still broken' }).expect(201);
    expect((await cust.get(`/support/tickets/${t.id}`)).body.status).toBe('open'); // customer reply reopens
    await admin.post(`/admin/support/tickets/${t.id}/status`).send({ status: 'closed' }).expect(200);
    await cust.post(`/support/tickets/${t.id}/reply`).send({ body: 'More' }).expect(400);
  });
});
