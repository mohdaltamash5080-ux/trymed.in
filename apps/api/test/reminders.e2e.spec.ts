import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { RemindersService } from '../src/notifications/reminders.service';

describe('Reminders for things that wait too long', () => {
  let app: INestApplication, db: DbService, svc: RemindersService, userId: string, jamia: string, ownerId: string, adminId: string, rx: string, cb: string, quote: string;
  const stamp = Date.now(); const email = `rem${stamp}@example.com`; const t0 = new Date();
  const count = (uid: string, title: string) => db.one<any>(`SELECT count(*)::int n FROM notifications WHERE user_id=$1 AND title=$2 AND created_at > now() - interval '10 minutes'`, [uid, title]).then((r) => r.n);
  beforeAll(async () => {
    process.env.REMINDERS_RESPECT_HOURS = 'false'; // these tests run at any hour; the closed-shop rule has its own test below
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService); svc = app.get(RemindersService);
    await request(app.getHttpServer()).post('/auth/register').send({ fullName: 'Rem Tester', email, password: 'longpassword1' }).expect(201);
    userId = (await db.one<any>(`SELECT id FROM users WHERE email=$1`, [email])).id;
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    ownerId = (await db.one<any>(`SELECT id FROM users WHERE email='demo-owner@trymed.test'`)).id;
    adminId = (await db.one<any>(`SELECT id FROM users WHERE email='demo-admin@trymed.test'`)).id;
    await db.query(`UPDATE reminders_sent SET kind=kind WHERE false`);
    rx = (await db.one<any>(`INSERT INTO prescriptions (user_id, patient_name, pharmacy_id, status, created_at) VALUES ($1,'Self',$2,'awaiting_review', now() - interval '40 minutes') RETURNING id`, [userId, jamia])).id;
    cb = (await db.one<any>(`INSERT INTO callback_requests (user_id, pharmacy_id, concern, phone, status, created_at) VALUES ($1,$2,'Need a call','+919876543210','requested', now() - interval '5 hours') RETURNING id`, [userId, jamia])).id;
    quote = (await db.one<any>(`INSERT INTO quotations (prescription_id, pharmacy_id, created_by, status, valid_until) VALUES ($1,$2,$3,'sent', now() + interval '90 minutes') RETURNING id`, [rx, jamia, ownerId])).id;
    await db.query(`DELETE FROM notifications WHERE title IN ('Prescription waiting for review','Prescription still waiting','Callback request waiting','Callback request not answered','Prescription order not reviewed','Your pharmacy quotation expires soon') AND created_at > now() - interval '1 hour'`);
  });
  afterAll(async () => {
    await db.query(`DELETE FROM reminders_sent WHERE entity_id = ANY($1::uuid[])`, [[rx, cb, quote]]);
    await db.query(`DELETE FROM notifications WHERE title IN ('Prescription waiting for review','Prescription still waiting','Callback request waiting','Callback request not answered','Prescription order not reviewed','Your pharmacy quotation expires soon') AND created_at > now() - interval '1 hour'`);
    await db.query(`DELETE FROM quotations WHERE id=$1`, [quote]); await db.query(`DELETE FROM callback_requests WHERE id=$1`, [cb]); await db.query(`DELETE FROM prescriptions WHERE id=$1`, [rx]);
    await db.query(`DELETE FROM customer_profiles WHERE user_id=$1`, [userId]); await db.query(`DELETE FROM refresh_sessions WHERE user_id=$1`, [userId]); await db.query(`DELETE FROM users WHERE id=$1`, [userId]); await app.close();
  });

  it('reminds the pharmacy team, the admin team and the customer once each, with generic wording', async () => {
    const r = await svc.run(t0);
    expect(r.prescriptions).toBeGreaterThanOrEqual(1); expect(r.callbacks).toBeGreaterThanOrEqual(2); expect(r.quotations).toBeGreaterThanOrEqual(1);
    expect(await count(ownerId, 'Prescription waiting for review')).toBe(1);                 // 40 min waited: first step (30 min) only
    expect(await count(ownerId, 'Prescription still waiting')).toBe(0);
    expect(await count(ownerId, 'Callback request waiting')).toBe(1);
    expect(await count(adminId, 'Callback request not answered')).toBe(1);                    // 5 hours: escalated
    expect(await count(userId, 'Your pharmacy quotation expires soon')).toBe(1);
    const all = await db.query(`SELECT body FROM notifications WHERE user_id = ANY($1::uuid[]) AND kind='reminder' AND created_at > now() - interval '10 minutes'`, [[ownerId, adminId, userId]]);
    expect(JSON.stringify(all)).not.toMatch(/Rem Tester|Self|Paracetamol/i);
  });

  it('never sends the same step twice, and moves to the next step later', async () => {
    await svc.run(t0); expect(await count(ownerId, 'Prescription waiting for review')).toBe(1);
    await svc.run(new Date(Date.now() + 100 * 60_000));    // 140 minutes after upload: the second step (120 min)
    expect(await count(ownerId, 'Prescription still waiting')).toBe(1);
    expect(await count(adminId, 'Prescription order not reviewed')).toBe(0);                // no order is waiting behind it, so no admin escalation
  });

  it('sends nothing while the pharmacy is closed, and counts the wait from when it opens', async () => {
    await db.query(`DELETE FROM reminders_sent WHERE entity_id=$1`, [rx]); await db.query(`DELETE FROM notifications WHERE title LIKE 'Prescription%' AND user_id=$1`, [ownerId]);
    const before = (await db.one<any>(`SELECT special_days FROM pharmacies WHERE id=$1`, [jamia])).special_days;
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    process.env.REMINDERS_RESPECT_HOURS = 'true';
    try {
      await db.query(`UPDATE pharmacies SET special_days=$2::jsonb WHERE id=$1`, [jamia, JSON.stringify([{ date: today, closed: true }])]);
      await svc.run(t0); expect(await count(ownerId, 'Prescription waiting for review')).toBe(0);
    } finally { process.env.REMINDERS_RESPECT_HOURS = 'false'; await db.query(`UPDATE pharmacies SET special_days=$2::jsonb WHERE id=$1`, [jamia, before === null ? null : JSON.stringify(before)]); }
  });

  it('stops once the prescription is reviewed', async () => {
    await db.query(`DELETE FROM reminders_sent WHERE entity_id=$1`, [rx]); await db.query(`DELETE FROM notifications WHERE title LIKE 'Prescription%' AND user_id=$1`, [ownerId]);
    await db.query(`UPDATE prescriptions SET status='approved' WHERE id=$1`, [rx]);
    await svc.run(new Date(Date.now() + 200 * 60_000)); expect(await count(ownerId, 'Prescription waiting for review')).toBe(0);
  });
});
