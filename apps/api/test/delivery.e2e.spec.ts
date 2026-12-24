import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { adminAgent } from './helpers';
import { decrypt } from '../src/common/crypto';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

describe('Delivery partners, assignment, OTP, tracking, privacy', () => {
  let app: INestApplication, db: DbService;
  const stamp = Date.now(); const emails = ['cust', 'p1', 'p2', 'p3'].map((n) => `${n}${stamp}@example.com`);
  let cust: any, p1: any, p2: any, p3: any, pharm: any, admin: any, jamia: string, medId: string, addressId: string;
  const http = () => app.getHttpServer();
  const signup = async (email: string) => { const a = request.agent(http()); await a.post('/auth/register').send({ fullName: 'Test Person', email, password: 'longpassword1' }).expect(201); return a; };
  const apply = async (a: any, email: string, docs = true) => {
    const r = await a.post('/delivery/register').send({ fullName: 'Rider Test', vehicleType: 'bike', servicePincode: '110025' }).expect(201);
    if (docs) for (const k of ['identity', 'driving_licence']) await a.post('/delivery/documents').field('kind', k).attach('file', PNG, 'd.png').expect(201);
    return r.body.id as string;
  };
  const approve = (id: string) => admin.post(`/admin/delivery-partners/${id}/decision`).send({ decision: 'approved' });
  const online = (a: any, lat = 28.5602, lng = 77.2902) => a.post('/delivery/online').send({ online: true, lat, lng });
  const readyOrder = async (method = 'cod') => {
    const id = (await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: method }).expect(201)).body.id;
    if (method === 'online') await cust.post('/payments/demo/complete').send({ orderId: id, outcome: 'success' }).expect(200);
    for (const action of ['accept', 'packing', 'ready']) await pharm.post(`/partner/orders/${id}/action`).send({ action }).expect(201);
    return id as string;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    medId = (await db.one<any>(`SELECT id FROM medicines WHERE name='Paracetamol Tablets'`)).id;
    [cust, p1, p2, p3] = await Promise.all(emails.map(signup));
    addressId = (await cust.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
    pharm = request.agent(http()); await pharm.post('/auth/login').send({ email: 'demo-pharmacist@trymed.test', password: 'DemoPass#2026' }).expect(200);
    admin = await adminAgent(app);
  });
  afterAll(async () => {
    const ids = (await db.query(`SELECT id FROM users WHERE email = ANY($1)`, [emails])).map((r) => r.id);
    await db.query(`DELETE FROM orders WHERE user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM delivery_partners WHERE user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE stock_adjustments SET actor_user_id = NULL WHERE actor_user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE pharmacy_inventory SET reserved_quantity = 0`);
    await app.close();
  });

  it('partners must be approved (with documents) before they can go online; only admins decide', async () => {
    const noDocs = await apply(p3, emails[3], false);
    await online(p3).expect(403);
    await p3.get('/admin/delivery-partners').expect(403);
    await approve(noDocs).expect(400); // identity + licence required
    const id1 = await apply(p1, emails[1]); const id2 = await apply(p2, emails[2]);
    await approve(id1).expect(200); await approve(id2).expect(200);
    await online(p1).expect(403); // approved but the agreement is not accepted yet
    const ag = await request(http()).get('/agreements/delivery').expect(200);
    await p1.post('/agreements/delivery/accept').send({ version: 'old', signedName: 'Test Rider', confirmed: true }).expect(400);
    await p1.post('/agreements/delivery/accept').send({ version: ag.body.version, signedName: 'ab', confirmed: true }).expect(400);
    await p1.post('/agreements/delivery/accept').send({ version: ag.body.version, signedName: 'Test Rider', confirmed: false }).expect(400);
    for (const a of [p1, p2]) await a.post('/agreements/delivery/accept').send({ version: ag.body.version, signedName: 'Test Rider', confirmed: true }).expect(201);
    await online(p1).expect(200); await online(p2).expect(200);
  });

  it('shows jobs without medicine names or customer details; offline or far partners see nothing', async () => {
    const id = await readyOrder();
    const jobs = (await p1.get('/delivery/jobs').expect(200)).body;
    const j = jobs.find((x: any) => x.orderId === id);
    expect(j).toBeDefined();
    expect(JSON.stringify(j)).not.toMatch(/Paracetamol|Test Person|Test Lane|prescription/i);
    await p1.post('/delivery/location').send({ lat: 28.70, lng: 77.10 }).expect(200); // far away
    expect((await p1.get('/delivery/jobs').expect(200)).body.find((x: any) => x.orderId === id)).toBeUndefined();
    await p1.post('/delivery/location').send({ lat: 28.5602, lng: 77.2902 }).expect(200);
    await p1.post('/delivery/accept/x').expect(404);
  });

  it('only one partner can win a job, even when two accept at once', async () => {
    const id = await readyOrder();
    const [a, b] = await Promise.all([p1.post(`/delivery/jobs/${id}/accept`), p2.post(`/delivery/jobs/${id}/accept`)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect((await db.query(`SELECT 1 FROM delivery_assignments WHERE order_id=$1 AND status='accepted'`, [id])).length).toBe(1);
    const winner = a.status === 201 ? p1 : p2;
    await winner.post('/delivery/current/release').expect(200);                    // back to the pool
    expect((await cust.get(`/orders/${id}`)).body.status).toBe('ready_for_pickup');
    const again = await p2.post(`/delivery/jobs/${id}/accept`); expect(again.status).toBe(201);
    await p2.post('/delivery/current/release').expect(200);
    await p1.post(`/delivery/jobs/${id}/accept`).expect(201);
    await p1.post('/delivery/current/release').expect(200);
    await pharm.post(`/partner/orders/${id}/action`).send({ action: 'accept' }).expect(400);
  });

  it('full delivery: tracking, OTP limits, privacy of the code, cash collected', async () => {
    const id = await readyOrder();
    const stillReady = (await db.one<any>(`SELECT status FROM orders WHERE id=$1`, [id])).status; expect(stillReady).toBe('ready_for_pickup');
    await p1.post(`/delivery/jobs/${id}/accept`).expect(201);
    await p2.get('/delivery/current').expect(200).then((r: any) => expect(r.body.orderId).toBeUndefined());
    const t0 = (await cust.get(`/orders/${id}/tracking`).expect(200)).body;
    expect(t0.etaMinutes).toBeNull(); // no location yet: no invented ETA
    const code = t0.deliveryCode; expect(code).toMatch(/^[0-9]{4}$/);
    await p1.get('/delivery/current').expect(200).then((r: any) => { expect(JSON.stringify(r.body)).not.toMatch(/Paracetamol/); expect(JSON.stringify(r.body)).not.toContain(code + '"x'); });
    await p1.post('/delivery/location').send({ lat: 28.5603, lng: 77.2903 }).expect(200);
    expect((await cust.get(`/orders/${id}/tracking`)).body.etaMinutes).toBeGreaterThan(0);
    // Contact: numbers are shared only for this delivery. The partner's number is visible to the customer once assigned,
    // the customer's number to the partner only after pickup.
    const tail = String(stamp).slice(-8);
    await db.query(`UPDATE users SET mobile=$2 WHERE email=$1`, [emails[0], `+9196${tail}`.slice(0, 13)]);
    await db.query(`UPDATE users SET mobile=$2 WHERE email=$1`, [emails[1], `+9197${tail}`.slice(0, 13)]);
    const tc = (await cust.get(`/orders/${id}/tracking`)).body.partner; expect(tc.phone).toBe(`+9197${tail}`.slice(0, 13)); expect(tc.canChat).toBe(true);
    expect((await p1.get('/delivery/current')).body.customerPhone).toBeNull();
    await cust.post(`/orders/${id}/chat`).send({ body: 'Gate 2, blue door' }).expect(200);
    await p1.post('/delivery/current/chat').send({ body: 'On my way' }).expect(200);
    const thread = (await p1.get('/delivery/current/chat').expect(200)).body; expect(thread.map((m: any) => m.body)).toEqual(['Gate 2, blue door', 'On my way']); expect(thread[1].mine).toBe(true);
    const alerts = await db.query<any>(`SELECT n.link, n.body, n.title FROM notifications n JOIN users u ON u.id=n.user_id WHERE n.kind='chat' AND u.email = ANY($1)`, [[emails[0], emails[1]]]);
    expect(alerts.map((x: any) => x.link).sort()).toEqual(['/delivery', `/orders/${id}`].sort()); // one alert each way
    expect(JSON.stringify(alerts)).not.toContain('Gate 2'); // message text is not in the alert
    await p2.get(`/orders/${id}/chat`).expect(404); await p2.post(`/orders/${id}/chat`).send({ body: 'hi' }).expect(404); // not their order
    await p2.get('/delivery/current/chat').expect(404); // not their delivery
    await cust.post(`/orders/${id}/chat`).send({ body: '   ' }).expect(400);
    await p1.post('/delivery/current/step').send({ action: 'start' }).expect(400); // must pick up first
    await p1.post('/delivery/current/step').send({ action: 'pickup' }).expect(200);
    expect((await p1.get('/delivery/current')).body.customerPhone).toBe(`+9196${tail}`.slice(0, 13));
    await p1.post('/delivery/current/step').send({ action: 'start' }).expect(200);
    await p1.post('/delivery/current/release').expect(400); // too late once picked up
    const wrong = code === '0000' ? '1111' : '0000';
    await p1.post('/delivery/current/deliver').send({ otp: wrong }).expect(400);
    expect((await db.one<any>(`SELECT delivery_otp_attempts FROM orders WHERE id=$1`, [id])).delivery_otp_attempts).toBe(1);
    await other(p2, id);
    await p1.post('/delivery/current/deliver').send({ otp: code }).expect(200);
    expect((await cust.get(`/orders/${id}`)).body).toMatchObject({ status: 'delivered', paymentStatus: 'cod_collected' });
    expect((await cust.get(`/orders/${id}/tracking`)).body.deliveryCode).toBeNull();
    expect((await cust.get(`/orders/${id}/tracking`)).body.partner.phone).toBeNull(); // no number after delivery
    await cust.get(`/orders/${id}/chat`).expect(404);
    expect((await p1.get('/delivery/earnings').expect(200)).body.today.trips).toBeGreaterThanOrEqual(1);
  });
  async function other(p: any, id: string) { await p.get(`/orders/${id}/tracking`).expect(404); } // another user cannot track it

  it('locks the code after 5 wrong attempts; failed deliveries are recorded', async () => {
    const id = await readyOrder();
    await p1.post(`/delivery/jobs/${id}/accept`).expect(201);
    await p1.post('/delivery/current/step').send({ action: 'pickup' }).expect(200);
    await p1.post('/delivery/current/step').send({ action: 'start' }).expect(200);
    const code = decrypt((await db.one<any>(`SELECT delivery_otp_enc FROM orders WHERE id=$1`, [id])).delivery_otp_enc);
    const wrong = code === '0000' ? '1111' : '0000';
    for (let i = 0; i < 5; i++) await p1.post('/delivery/current/deliver').send({ otp: wrong }).expect(400);
    await p1.post('/delivery/current/deliver').send({ otp: code }).expect(403); // locked even for the right code
    await p1.post('/delivery/current/fail').send({ reason: 'Customer unreachable' }).expect(200);
    expect((await cust.get(`/orders/${id}`)).body.status).toBe('delivery_failed');
    await p1.post('/delivery/online').send({ online: true, lat: 28.5602, lng: 77.2902 }).expect(200);
  });

  it('blocks cold-chain medicines at checkout', async () => {
    await db.query(`UPDATE medicines SET requires_cold_chain=true WHERE id=$1`, [medId]);
    try { await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod' }).expect(400); }
    finally { await db.query(`UPDATE medicines SET requires_cold_chain=false WHERE id=$1`, [medId]); }
  });
});
