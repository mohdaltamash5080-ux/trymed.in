import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';

describe('Nearest store first, with the other stores listed', () => {
  let app: INestApplication; const at = 'lat=28.5605&lng=77.2905';
  beforeAll(async () => { const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication(); configure(app); await app.init(); });
  afterAll(async () => { await app.close(); });
  const get = (u: string) => request(app.getHttpServer()).get(u);

  it('search lists the stores for each medicine nearest first, with distance and price', async () => {
    const r = (await get(`/medicines/search?q=paracetamol&${at}`).expect(200)).body;
    expect(r.length).toBeGreaterThan(0);
    const multi = r.find((m: any) => m.stores.length > 1);
    expect(multi).toBeTruthy();
    for (const m of r) {
      const d = m.stores.map((s: any) => s.distanceM);
      expect([...d].sort((a: number, b: number) => a - b)).toEqual(d);
      for (const s of m.stores) { expect(typeof s.distanceM).toBe('number'); expect(s.pricePaise).toBeGreaterThan(0); expect(s.pharmacyName).toBeTruthy(); }
    }
  });
  it('keeps the cheapest store in the list even when it is far away', async () => {
    const db = (await import('../src/db/db.service')).DbService; const d = app.get(db);
    const near = (await get(`/medicines/search?q=Antacid Liquid&${at}`).expect(200)).body[0];
    const all = await d.query<any>(`SELECT i.pharmacy_id, i.selling_price_paise FROM pharmacy_inventory i WHERE i.medicine_id=$1 AND i.is_available`, [near.id]);
    const farId = (await d.query<any>(`SELECT p.id FROM pharmacies p JOIN pharmacy_inventory i ON i.pharmacy_id=p.id AND i.medicine_id=$1 WHERE p.accepting_orders ORDER BY ST_Distance(p.location, ST_SetSRID(ST_MakePoint(77.2905,28.5605),4326)::geography) DESC LIMIT 1`, [near.id]))[0].id;
    const old = all.find((r: any) => r.pharmacy_id === farId).selling_price_paise;
    await d.query(`UPDATE pharmacy_inventory SET selling_price_paise=100 WHERE medicine_id=$1 AND pharmacy_id=$2`, [near.id, farId]);
    try {
      const r = (await get(`/medicines/search?q=Antacid Liquid&${at}`).expect(200)).body[0];
      expect(r.stores.some((s: any) => s.pharmacyId === farId && s.pricePaise === 100)).toBe(true);
      const dist = r.stores.map((s: any) => s.distanceM); expect([...dist].sort((a: number, b: number) => a - b)).toEqual(dist);
    } finally { await d.query(`UPDATE pharmacy_inventory SET selling_price_paise=$3 WHERE medicine_id=$1 AND pharmacy_id=$2`, [near.id, farId, old]); }
  });
  it('without a location there is no distance, so nothing is called nearest', async () => {
    const r = (await get('/medicines/search?q=paracetamol').expect(200)).body;
    for (const m of r) for (const s of m.stores) expect(s.distanceM).toBeNull();
  });
  it('medicine page offers come nearest first and carry the distance', async () => {
    const list = (await get(`/medicines/search?q=paracetamol&${at}`).expect(200)).body;
    const id = list.find((m: any) => m.stores.length > 1).id;
    const d = (await get(`/medicines/${id}?${at}`).expect(200)).body;
    const dist = d.offers.map((o: any) => o.distanceM);
    expect([...dist].sort((a: number, b: number) => a - b)).toEqual(dist);
  });
  it('consolidate returns only stores that can supply the whole basket, nearest first, with line prices', async () => {
    const list = (await get(`/medicines/search?q=paracetamol&${at}`).expect(200)).body.filter((m: any) => m.stores.length > 1).slice(0, 2);
    const items = list.map((m: any) => `${m.id}:1`).join(',');
    const r = (await get(`/medicines/consolidate?items=${items}&${at}`).expect(200)).body;
    expect(r.length).toBeGreaterThan(0);
    const d = r.map((s: any) => s.distanceM); expect([...d].sort((a: number, b: number) => a - b)).toEqual(d);
    for (const s of r) { expect(s.lines).toHaveLength(list.length); expect(s.totalPaise).toBe(s.lines.reduce((n: number, l: any) => n + l.pricePaise * l.qty, 0)); }
    const none = (await get(`/medicines/consolidate?items=${list[0].id}:99&${at}`).expect(200)).body;   // more than any store holds
    expect(none).toEqual([]);
  });
  it('consolidate refuses bad input', async () => {
    await get(`/medicines/consolidate?items=nope&${at}`).expect(400);
    await get('/medicines/consolidate?items=00000000-0000-4000-8000-000000000000:1').expect(400);   // no location
  });
});
