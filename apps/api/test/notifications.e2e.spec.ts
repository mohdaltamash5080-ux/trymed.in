import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { NotificationsService } from '../src/notifications/notifications.service';
import { adminAgent } from './helpers';

describe('Notifications', () => {
  let app: INestApplication, db: DbService, svc: NotificationsService; const stamp = Date.now(); const emails = [`n1${stamp}@example.com`, `n2${stamp}@example.com`];
  let a: any, b: any, pharm: any, jamia: string, medId: string, addressId: string, userA: string;
  const TOKEN = `ExponentPushToken[test${stamp}]`;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService); svc = app.get(NotificationsService);
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id; medId = (await db.one<any>(`SELECT id FROM medicines WHERE name='Paracetamol Tablets'`)).id;
    [a, b] = await Promise.all(emails.map(async (e) => { const x = request.agent(app.getHttpServer()); await x.post('/auth/register').send({ fullName: 'Note Tester', email: e, password: 'longpassword1' }).expect(201); return x; }));
    userA = (await a.get('/auth/me')).body.id;
    addressId = (await a.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201)).body.id;
    pharm = request.agent(app.getHttpServer()); await pharm.post('/auth/login').send({ email: 'demo-pharmacist@trymed.test', password: 'DemoPass#2026' }).expect(200);
  });
  afterAll(async () => {
    const ids = (await db.query(`SELECT id FROM users WHERE email = ANY($1)`, [emails])).map((r) => r.id);
    await db.query(`DELETE FROM orders WHERE user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM notifications WHERE title='New order to review' AND created_at > now() - interval '10 minutes'`);
    await db.query(`UPDATE stock_adjustments SET actor_user_id=NULL WHERE actor_user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [ids]); await db.query(`UPDATE pharmacy_inventory SET reserved_quantity=0`); await app.close();
  });

  it('notifies the customer and the pharmacy team on order events, with generic wording', async () => {
    const id = (await a.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: medId, quantity: 1 }], paymentMethod: 'cod' }).expect(201)).body.id;
    await pharm.post(`/partner/orders/${id}/action`).send({ action: 'accept' }).expect(201);
    const n = (await a.get('/notifications').expect(200)).body;
    expect(n.items.map((x: any) => x.title)).toEqual(expect.arrayContaining(['Order placed', 'Pharmacy confirmed your order']));
    expect(n.unread).toBe(n.items.length); expect(JSON.stringify(n.items)).not.toMatch(/Paracetamol/i);
    expect((await pharm.get('/notifications')).body.items.some((x: any) => x.title === 'New order to review')).toBe(true);
    expect((await b.get('/notifications')).body.items).toHaveLength(0); // nobody else sees it
  });

  it('marks read, validates push tokens', async () => {
    await a.post('/notifications/push-token').send({ token: 'not-a-token', platform: 'ios' }).expect(400);
    await a.post('/notifications/push-token').send({ token: TOKEN, platform: 'android' }).expect(200);
    const first = (await a.get('/notifications')).body.items[0];
    await a.post('/notifications/read').send({ ids: [first.id] }).expect(200);
    expect((await a.get('/notifications/unread')).body.unread).toBe((await a.get('/notifications')).body.items.length - 1);
    await b.post('/notifications/read').send({}).expect(200); // cannot touch another user's rows
    expect((await a.get('/notifications/unread')).body.unread).toBeGreaterThan(0);
    await a.post('/notifications/read').send({}).expect(200);
    expect((await a.get('/notifications/unread')).body.unread).toBe(0);
  });

  it('pushes via the outbox once, honours the push preference, drops dead tokens', async () => {
    await db.query(`UPDATE notifications SET pushed_at=now() WHERE pushed_at IS NULL`);
    await svc.notify(userA, 'test', 'Hello', 'World', '/orders');
    const sent: any[] = []; await svc.flush(async (m) => { sent.push(...m); return m.map(() => ({ status: 'ok' })); });
    expect(sent).toHaveLength(1); expect(sent[0]).toMatchObject({ to: TOKEN, title: 'Hello', data: { link: '/orders' } });
    await svc.flush(async (m) => { sent.push(...m); return []; }); expect(sent).toHaveLength(1); // already pushed
    await db.query(`INSERT INTO customer_profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [userA]);
    await db.query(`UPDATE customer_profiles SET notification_prefs = jsonb_set(notification_prefs,'{push}','false') WHERE user_id=$1`, [userA]);
    await svc.notify(userA, 'test', 'Quiet', 'Muted'); await svc.flush(async (m) => { sent.push(...m); return []; }); expect(sent).toHaveLength(1);
    await db.query(`UPDATE customer_profiles SET notification_prefs = jsonb_set(notification_prefs,'{push}','true') WHERE user_id=$1`, [userA]);
    await svc.notify(userA, 'test', 'Again', 'x'); await svc.flush(async (m) => m.map(() => ({ status: 'error', details: { error: 'DeviceNotRegistered' } })));
    await new Promise((r) => setTimeout(r, 200));
    expect((await db.query(`SELECT 1 FROM push_tokens WHERE token=$1`, [TOKEN])).length).toBe(0);
    await svc.saveToken(userA, TOKEN, 'android');
    await svc.notify(userA, 'test', 'Retry', 'x'); await expect(svc.flush(async () => { throw new Error('down'); })).resolves.toBeUndefined();
    expect((await db.query(`SELECT 1 FROM notifications WHERE title='Retry' AND pushed_at IS NULL`)).length).toBe(1); // stays queued when the push service is down
  });

  it('tells a customer when support replies', async () => {
    const t = (await a.post('/support/tickets').send({ category: 'other', subject: 'Hello support', body: 'Hi' }).expect(201)).body;
    const admin = await adminAgent(app, 'demo-support@trymed.test');
    await admin.post(`/admin/support/tickets/${t.id}/reply`).send({ body: 'Replying' }).expect(201);
    expect((await a.get('/notifications')).body.items.some((x: any) => x.title === 'New reply from TRYMED support')).toBe(true);
    await db.query(`DELETE FROM support_tickets WHERE id=$1`, [t.id]);
  });
  it('sends to the browser too: subscribe, send once, honour the preference, drop dead subscriptions', async () => {
    const key = (await a.get('/notifications/web-push/key').expect(200)).body.publicKey; expect(key).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    await a.post('/notifications/web-push/subscribe').send({ endpoint: 'http://insecure.example/x', p256dh: 'k', auth: 'a' }).expect(400);
    const endpoint = `https://push.example.test/${stamp}`;
    await a.post('/notifications/web-push/subscribe').send({ endpoint, p256dh: 'pk', auth: 'au' }).expect(200);
    expect((await a.post('/notifications/web-push/status').send({ endpoint })).body.subscribed).toBe(true);
    expect((await b.post('/notifications/web-push/status').send({ endpoint })).body.subscribed).toBe(false);
    await db.query(`DELETE FROM push_tokens WHERE user_id=$1`, [userA]); await db.query(`UPDATE notifications SET pushed_at=now() WHERE pushed_at IS NULL`);
    await svc.notify(userA, 'test', 'Web hello', 'Body', '/orders/1');
    const got: any[] = []; const web = async (sub: any, payload: string) => { got.push({ sub, payload: JSON.parse(payload) }); };
    await svc.flush(async () => [], web);
    expect(got).toHaveLength(1); expect(got[0].sub.endpoint).toBe(endpoint); expect(got[0].payload).toMatchObject({ title: 'Web hello', body: 'Body', link: '/orders/1' });
    await svc.flush(async () => [], web); expect(got).toHaveLength(1); // already sent
    await db.query(`UPDATE customer_profiles SET notification_prefs = jsonb_set(notification_prefs,'{push}','false') WHERE user_id=$1`, [userA]);
    await svc.notify(userA, 'test', 'Muted web', 'x'); await svc.flush(async () => [], web); expect(got).toHaveLength(1);
    await db.query(`UPDATE customer_profiles SET notification_prefs = jsonb_set(notification_prefs,'{push}','true') WHERE user_id=$1`, [userA]);
    await svc.notify(userA, 'test', 'Dead', 'x'); await svc.flush(async () => [], async () => { throw Object.assign(new Error('gone'), { statusCode: 410 }); });
    expect((await a.post('/notifications/web-push/status').send({ endpoint })).body.subscribed).toBe(false);
    await a.post('/notifications/web-push/subscribe').send({ endpoint, p256dh: 'pk', auth: 'au' }).expect(200);
    await a.post('/notifications/web-push/unsubscribe').send({ endpoint }).expect(200);
    expect((await a.post('/notifications/web-push/status').send({ endpoint })).body.subscribed).toBe(false);
  });
});
