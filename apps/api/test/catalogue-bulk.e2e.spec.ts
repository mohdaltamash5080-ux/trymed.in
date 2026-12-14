import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { adminAgent } from './helpers';

describe('Bulk change of the prescription flag', () => {
  let app: INestApplication, db: DbService, ver: any, sup: any, fin: any; const stamp = Date.now(); const maker = `BulkMaker${stamp}`; const ids: string[] = [];
  const NOTE = 'Checked against the manufacturer label by our pharmacist';
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    ver = await adminAgent(app, 'demo-verifier@trymed.test'); sup = await adminAgent(app); fin = await adminAgent(app, 'demo-finance@trymed.test');
    const cat = (await db.one<any>(`SELECT id FROM medicine_categories LIMIT 1`)).id;
    for (const [n, rx, restricted] of [['Alpha', true, false], ['Beta', true, false], ['Gamma', true, true], ['Delta', false, false]] as const) {
      ids.push((await db.one<any>(`INSERT INTO medicines (category_id, name, manufacturer, strength, pack_size, requires_prescription, is_restricted) VALUES ($1,$2,$3,'5 mg','Strip',$4,$5) RETURNING id`, [cat, `${n} Bulk ${stamp}`, maker, rx, restricted])).id);
    }
  });
  afterAll(async () => {
    await db.query(`DELETE FROM catalogue_bulk_changes WHERE medicine_ids && $1::uuid[]`, [ids]); await db.query(`DELETE FROM medicines WHERE id = ANY($1::uuid[])`, [ids]); await app.close();
  });
  const rx = async (i: number) => (await db.one<any>(`SELECT requires_prescription r FROM medicines WHERE id=$1`, [ids[i]])).r;

  it('is closed to finance and refuses a change that could cover the whole catalogue', async () => {
    await fin.post('/admin/catalogue/bulk/preview').send({ manufacturer: maker, requiresPrescription: false }).expect(403);
    await ver.post('/admin/catalogue/bulk/preview').send({ requiresPrescription: false }).expect(400);
  });

  it('previews only active, unrestricted medicines that would actually change', async () => {
    const p = (await ver.post('/admin/catalogue/bulk/preview').send({ manufacturer: maker, requiresPrescription: false }).expect(200)).body;
    expect(p.count).toBe(2); expect(p.sample.map((s: any) => s.name).sort()).toEqual([`Alpha Bulk ${stamp}`, `Beta Bulk ${stamp}`]); expect(p.needsSuperAdmin).toBe(true);
  });

  it('can target one exact composition and form, so combination products are never included', async () => {
    const p = (await ver.post('/admin/catalogue/bulk/preview').send({ composition: 'Paracetamol (500mg)', form: 'tablet', requiresPrescription: false }).expect(200)).body;
    const direct = (await db.one<any>(`SELECT count(*)::int n FROM medicines WHERE is_active AND NOT is_restricted AND requires_prescription AND lower(composition)='paracetamol (500mg)' AND lower(pack_size) LIKE '%tablet%'`)).n;
    expect(p.count).toBe(direct); expect(p.count).toBeGreaterThan(0);
  });
  it('only a super admin can make medicines over-the-counter, with a reason and a matching count', async () => {
    const base = { manufacturer: maker, requiresPrescription: false, expectedCount: 2, note: NOTE, confirm: 'CHANGE' };
    await ver.post('/admin/catalogue/bulk/apply').send(base).expect(400);
    await sup.post('/admin/catalogue/bulk/apply').send({ ...base, note: 'short' }).expect(400);
    await sup.post('/admin/catalogue/bulk/apply').send({ ...base, expectedCount: 3 }).expect(409);
    expect(await rx(0)).toBe(true);
    const r = (await sup.post('/admin/catalogue/bulk/apply').send(base).expect(200)).body;
    expect(r.changed).toBe(2); expect(await rx(0)).toBe(false); expect(await rx(1)).toBe(false);
    expect(await rx(2)).toBe(true);   // restricted: never touched
    expect((await db.one<any>(`SELECT action FROM audit_logs WHERE entity='catalogue_bulk_change' AND entity_id=$1`, [String(r.id)])).action).toBe('catalogue.bulk_otc');
    expect((await sup.get('/admin/catalogue/bulk/history').expect(200)).body[0]).toMatchObject({ id: r.id, count: 2, requiresPrescription: false });
    // undo: puts them back, leaves anything changed since alone, cannot be repeated
    await db.query(`UPDATE medicines SET requires_prescription=true WHERE id=$1`, [ids[1]]);   // changed again by someone else
    await ver.post(`/admin/catalogue/bulk/${r.id}/undo`).expect(200);                          // going back to prescription-only is a tightening: a verifier may do it
    expect(await rx(0)).toBe(true); expect(await rx(1)).toBe(true);
    await sup.post(`/admin/catalogue/bulk/${r.id}/undo`).expect(409);
  });

  it('lets a verifier make medicines prescription-only, and undoing that needs a super admin', async () => {
    const r = (await ver.post('/admin/catalogue/bulk/apply').send({ manufacturer: maker, requiresPrescription: true, expectedCount: 1, note: NOTE, confirm: 'CHANGE' }).expect(200)).body;
    expect(r.changed).toBe(1); expect(await rx(3)).toBe(true);
    await ver.post(`/admin/catalogue/bulk/${r.id}/undo`).expect(400);
    const u = (await sup.post(`/admin/catalogue/bulk/${r.id}/undo`).expect(200)).body; expect(u.restored).toBe(1); expect(await rx(3)).toBe(false);
  });
});
