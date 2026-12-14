import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

describe('Same-composition alternatives', () => {
  let app: INestApplication, db: DbService, pharmacy: string; const added: string[] = [];
  const put = async (medicineId: string, price = 1500) => { await db.query(`INSERT INTO pharmacy_inventory (pharmacy_id, medicine_id, mrp_paise, selling_price_paise, quantity) VALUES ($1,$2,$3,$3,10) ON CONFLICT DO NOTHING`, [pharmacy, medicineId, price]); added.push(medicineId); };
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    pharmacy = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
  });
  afterAll(async () => { await db.query(`DELETE FROM pharmacy_inventory WHERE pharmacy_id=$1 AND medicine_id = ANY($2::uuid[])`, [pharmacy, added]); await app.close(); });

  it('suggests only products with identical ingredients, strength and form that are in stock nearby', async () => {
    const rows = await db.query<any>(`SELECT id, name, med_sub_key(composition,pack_size,name) k FROM medicines WHERE NOT is_demo AND is_active AND composition ILIKE 'Paracetamol (500mg)' AND pack_size ILIKE '%tablet%' AND med_sub_key(composition,pack_size,name) LIKE '%|plain' LIMIT 2`);
    expect(rows.length).toBe(2);
    const other650 = (await db.one<any>(`SELECT id FROM medicines WHERE NOT is_demo AND is_active AND composition ILIKE 'Paracetamol (650mg)' AND pack_size ILIKE '%tablet%' LIMIT 1`)).id;
    const [a, b] = rows; await put(b.id, 900); await put(other650, 500);
    const r = await request(app.getHttpServer()).get(`/medicines/${a.id}?lat=28.5605&lng=77.2905`).expect(200);
    const ids = r.body.alternatives.map((x: any) => x.id);
    expect(ids).toContain(b.id);          // same composition and form, in stock
    expect(ids).not.toContain(other650);  // different strength is never suggested, even if cheaper
    expect(ids).not.toContain(a.id);      // not itself
    expect(r.body.alternatives[0].minPricePaise).toBeGreaterThan(0);
    const far = await request(app.getHttpServer()).get(`/medicines/${a.id}?lat=19.07&lng=72.87`).expect(200);
    expect(far.body.alternatives).toEqual([]); // nothing delivers there
  });
  it('gives no alternatives when there is no composition on record', async () => {
    const m = await db.one<any>(`SELECT id FROM medicines WHERE is_demo AND (composition IS NULL OR composition='') LIMIT 1`);
    const r = await request(app.getHttpServer()).get(`/medicines/${m.id}?lat=28.5605&lng=77.2905`).expect(200);
    expect(r.body.alternatives).toEqual([]);
  });
});
