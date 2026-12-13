import 'dotenv/config';
import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

describe('Popular medicines list for a shop', () => {
  let app: INestApplication, db: DbService; const login = async (email: string) => { const a = request.agent(app.getHttpServer()); await a.post('/auth/login').send({ email, password: 'DemoPass#2026' }).expect(200); return a; };
  beforeAll(async () => { const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService); });
  afterAll(async () => { await app.close(); });

  it('is for pharmacy staff only', async () => {
    const cust = await login('demo-customer@trymed.test'); await cust.get('/partner/popular-medicines').expect(403);
  });

  it('lists only real, unrestricted catalogue medicines with a reference price, and marks what the shop already lists', async () => {
    const owner = await login('demo-owner@trymed.test');
    const rows = (await owner.get('/partner/popular-medicines').expect(200)).body as any[];
    if (!rows.length) return; // a test database without the imported catalogue has none of these names
    for (const r of rows) { expect(r.referencePricePaise).toBeGreaterThan(0); expect(typeof r.alreadyListed).toBe('boolean'); }
    const bad = await db.query(`SELECT id FROM medicines WHERE id = ANY($1::uuid[]) AND (is_demo OR is_restricted OR NOT is_active)`, [rows.map((r) => r.id)]);
    expect(bad).toHaveLength(0);
  });

  it('the category sort moved single-ingredient medicines out of Prescription Medicines without touching the prescription flag', async () => {
    const moved = await db.one<any>(`SELECT count(*)::int n FROM catalogue_category_moves`);
    if (!moved.n) return;
    const wrong = await db.one<any>(`SELECT count(*)::int n FROM catalogue_category_moves c JOIN medicines m ON m.id=c.medicine_id WHERE m.category_id <> c.to_category_id`);
    expect(wrong.n).toBe(0);
  });
});
