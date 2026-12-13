import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { DbService } from '../src/db/db.service';
import { PartnerService } from '../src/partner/partner.service';

describe('Partner catalogue search', () => {
  let app: INestApplication, svc: PartnerService, staff: string;
  const find = async (q: string) => { const t0 = Date.now(); const r = await svc.catalogue(staff, q); return { r, ms: Date.now() - t0 }; };
  beforeAll(async () => {
    const m = await Test.createTestingModule({ imports: [AppModule] }).compile(); app = m.createNestApplication(); await app.init();
    svc = app.get(PartnerService);
    staff = (await app.get(DbService).one<any>(`SELECT s.user_id FROM pharmacy_staff s JOIN pharmacies p ON p.id=s.pharmacy_id WHERE p.name='Demo Pharmacy - Jamia Nagar' LIMIT 1`)).user_id;
  });
  afterAll(async () => { await app.close(); });

  it('finds a medicine by words in any order and any field, best match first', async () => {
    const { r } = await find('paracetamol 500');
    expect(r.length).toBeGreaterThan(5);
    for (const m of r) expect(`${m.name} ${m.genericName} ${m.strength}`.toLowerCase()).toMatch(/paracetamol/);
    expect(r.slice(0, 10).some((m: any) => /500/.test(`${m.name} ${m.strength}`))).toBe(true);
    const { r: byIngredient } = await find('500 Paracetamol');
    expect(byIngredient.map((m: any) => m.id)).toEqual(r.map((m: any) => m.id));
  });
  it('puts an exact or starting name first', async () => {
    const { r } = await find('dolo 650');
    expect(r[0].name).toMatch(/^Dolo 650/i);
    const { r: pre } = await find('Dolo');
    expect(pre[0].name.toLowerCase().startsWith('dolo')).toBe(true);
  });
  it('is fast, ignores wildcard characters and returns nothing for an empty search', async () => {
    for (const q of ['paracetamol 500', 'azithromycin', 'amox clav', 'tab']) expect((await find(q)).ms).toBeLessThan(500);
    expect((await find('   ')).r).toEqual([]);
    expect((await find('%_%')).r).toEqual([]);
    await expect(find("x'; drop table medicines;--")).resolves.toBeDefined();
  });
});

describe('Account deletion safeguard', () => {
  it('refuses to delete a non-customer account', async () => {
    const m = await Test.createTestingModule({ imports: [AppModule] }).compile(); const app = m.createNestApplication(); await app.init();
    const { AuthService } = await import('../src/auth/auth.service');
    const adm = await app.get(DbService).one<any>(`SELECT id FROM users WHERE role='admin' AND deleted_at IS NULL LIMIT 1`);
    if (adm) await expect(app.get(AuthService).deleteAccount(adm.id)).rejects.toThrow(/cannot be deleted/);
    await app.close();
  });
});
