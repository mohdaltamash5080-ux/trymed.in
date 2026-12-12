import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { adminAgent } from './helpers';

describe('Admin roles', () => {
  let app: INestApplication, db: DbService; let sup: any, ver: any, fin: any, sp: any;
  const newEmail = `staff${Date.now()}@example.com`;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    sup = await adminAgent(app); ver = await adminAgent(app, 'demo-verifier@trymed.test'); fin = await adminAgent(app, 'demo-finance@trymed.test'); sp = await adminAgent(app, 'demo-support@trymed.test');
  });
  afterAll(async () => { await db.query(`DELETE FROM users WHERE email=$1`, [newEmail]); await app.close(); });

  const matrix: [string, 'ver' | 'fin' | 'sp', number][] = [
    ['/admin/analytics', 'ver', 200], ['/admin/analytics', 'fin', 200], ['/admin/analytics', 'sp', 200],
    ['/admin/pharmacies', 'ver', 200], ['/admin/pharmacies', 'fin', 403], ['/admin/pharmacies', 'sp', 403],
    ['/admin/delivery-partners', 'ver', 200], ['/admin/delivery-partners', 'fin', 403], ['/admin/delivery-partners', 'sp', 403],
    ['/admin/refunds', 'fin', 200], ['/admin/refunds', 'ver', 403], ['/admin/refunds', 'sp', 403],
    ['/admin/settlements', 'fin', 200], ['/admin/settlements', 'sp', 403], ['/admin/settlements', 'ver', 403],
    ['/admin/settings', 'fin', 200], ['/admin/settings', 'sp', 403], ['/admin/settings', 'ver', 403],
    ['/admin/orders', 'sp', 200], ['/admin/orders', 'fin', 200], ['/admin/orders', 'ver', 403],
    ['/admin/support/tickets', 'sp', 200], ['/admin/support/tickets', 'fin', 403], ['/admin/support/tickets', 'ver', 403],
    ['/admin/staff', 'sp', 403], ['/admin/staff', 'fin', 403], ['/admin/staff', 'ver', 403],
  ];
  it.each(matrix)('GET %s as %s -> %i', async (path, who, status) => { const a = { ver, fin, sp }[who]; await a.get(path).expect(status); });

  it('super admin can use every area', async () => {
    for (const p of ['/admin/analytics', '/admin/pharmacies', '/admin/delivery-partners', '/admin/refunds', '/admin/settlements', '/admin/settings', '/admin/orders', '/admin/support/tickets', '/admin/staff']) await sup.get(p).expect(200);
  });

  it('only super admin edits settings; finance can read but not write', async () => {
    const r = await fin.put('/admin/settings').send({ platformFeePaise: 200 }).expect(403); expect(r.body.code).toBe('insufficient_admin_role');
  });

  it('manages staff safely: create, change role, reset MFA, deactivate; never on yourself', async () => {
    const id = (await sup.post('/admin/staff').send({ fullName: 'New Support', email: newEmail, password: 'a-long-initial-pass', adminRole: 'support' }).expect(201)).body.id;
    await sup.post('/admin/staff').send({ fullName: 'Dup', email: newEmail, password: 'a-long-initial-pass', adminRole: 'support' }).expect(409);
    await sup.post('/admin/staff').send({ fullName: 'Weak', email: 'weak@example.com', password: 'short', adminRole: 'support' }).expect(400);
    const fresh = request.agent(app.getHttpServer()); await fresh.post('/auth/login').send({ email: newEmail, password: 'a-long-initial-pass' }).expect(200);
    expect((await fresh.get('/auth/me')).body).toMatchObject({ adminRole: 'support', mfa: 'enroll' });
    await fresh.get('/admin/support/tickets').expect(403); // role is useless until MFA is enrolled
    await sup.put(`/admin/staff/${id}/role`).send({ adminRole: 'finance' }).expect(200);
    await fresh.post('/auth/refresh').expect(401); // sessions revoked: the old role cannot be refreshed
    const again = request.agent(app.getHttpServer()); await again.post('/auth/login').send({ email: newEmail, password: 'a-long-initial-pass' }).expect(200);
    expect((await again.get('/auth/me')).body.adminRole).toBe('finance');
    await db.query(`INSERT INTO admin_mfa (user_id, secret_enc, enabled_at) VALUES ($1,'x',now())`, [id]);
    await sup.post(`/admin/staff/${id}/reset-mfa`).expect(200);
    expect((await db.query(`SELECT 1 FROM admin_mfa WHERE user_id=$1`, [id])).length).toBe(0);
    await sup.post(`/admin/staff/${id}/deactivate`).expect(200);
    await request(app.getHttpServer()).post('/auth/login').send({ email: newEmail, password: 'a-long-initial-pass' }).expect(401);
    expect((await db.query(`SELECT 1 FROM audit_logs WHERE entity='admin_user' AND entity_id=$1`, [id])).length).toBeGreaterThanOrEqual(4);
  });

  it('refuses self-service on your own account and unknown roles', async () => {
    const me = (await sup.get('/auth/me').expect(200)).body.id;
    await sup.put(`/admin/staff/${me}/role`).send({ adminRole: 'support' }).expect(400);
    await sup.post(`/admin/staff/${me}/deactivate`).expect(400);
    await sup.post(`/admin/staff/${me}/reset-mfa`).expect(400);
    await sup.put(`/admin/staff/${me}/role`).send({ adminRole: 'root' }).expect(400);
    await fin.post(`/admin/staff/${me}/reset-mfa`).expect(403);
  });
});
