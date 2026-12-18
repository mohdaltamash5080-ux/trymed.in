import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { adminAgent } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('Catalogue photos belong to admins; pharmacies add their own medicines', () => {
  let app: INestApplication, db: DbService, owner: any, admin: any, cust: any, catInv: string, catMed: string, cat: string; const ids: string[] = [];
  const NAME = 'Zz Test Medicine ' + Date.now();
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    owner = request.agent(app.getHttpServer()); await owner.post('/auth/login').send({ email: 'demo-owner@trymed.test', password: 'DemoPass#2026' }).expect(200);
    admin = await adminAgent(app); cust = request.agent(app.getHttpServer());
    const r = await db.one<any>(`SELECT i.id, i.medicine_id FROM pharmacy_inventory i JOIN pharmacy_staff s ON s.pharmacy_id=i.pharmacy_id JOIN users u ON u.id=s.user_id WHERE u.email='demo-owner@trymed.test' LIMIT 1`);
    catInv = r.id; catMed = r.medicine_id; await db.query(`DELETE FROM medicine_images WHERE medicine_id=$1`, [catMed]);
    cat = (await db.one<any>(`SELECT slug FROM medicine_categories LIMIT 1`)).slug;
  });
  afterAll(async () => {
    await db.query(`DELETE FROM medicine_images WHERE medicine_id = ANY($1::uuid[])`, [[catMed, ...ids]]);
    await db.query(`UPDATE medicines SET image_url=NULL WHERE id=$1`, [catMed]);
    await db.query(`DELETE FROM pharmacy_inventory WHERE medicine_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM medicines WHERE id = ANY($1::uuid[])`, [ids]); await app.close();
  });

  it('refuses a pharmacy photo for a catalogue medicine, and lets an admin set it (live at once)', async () => {
    await owner.post(`/partner/inventory/${catInv}/photo`).attach('file', PNG, 'p.png').expect(403);
    await cust.post(`/admin/catalogue/${catMed}/photo`).attach('file', PNG, 'p.png').expect(401);
    await owner.post(`/admin/catalogue/${catMed}/photo`).attach('file', PNG, 'p.png').expect(403);
    await admin.post(`/admin/catalogue/${catMed}/photo`).attach('file', Buffer.from('<script>x</script>'.padEnd(50, ' ')), { filename: 'p.png', contentType: 'image/png' }).expect(400);
    await admin.post(`/admin/catalogue/${catMed}/photo`).attach('file', PNG, 'p.png').expect(201);
    await request(app.getHttpServer()).get(`/medicines/${catMed}/image`).expect(200).expect('Content-Type', /image\/png/);
    await admin.post(`/admin/catalogue/${catMed}/photo`).attach('file', PNG, 'again.png').expect(201); // replace keeps one row
    expect((await db.one<any>(`SELECT count(*)::int n FROM medicine_images WHERE medicine_id=$1 AND pharmacy_id IS NULL`, [catMed])).n).toBe(1);
  });

  it('a requested medicine is hidden and prescription-only until an admin approves it', async () => {
    await cust.post('/partner/medicines').send({ name: NAME, packSize: 'strip of 10', categorySlug: cat }).expect(401);
    const r = await owner.post('/partner/medicines').send({ name: NAME, packSize: 'strip of 10', categorySlug: cat, brand: 'Zz' }).expect(201);
    ids.push(r.body.id);
    await owner.post('/partner/medicines').send({ name: NAME, packSize: 'strip of 10', categorySlug: cat, brand: 'Zz' }).expect(409); // duplicate
    const m = await db.one<any>(`SELECT is_active, requires_prescription, listing_status FROM medicines WHERE id=$1`, [r.body.id]);
    expect(m).toMatchObject({ is_active: false, requires_prescription: true, listing_status: 'pending' });
    await request(app.getHttpServer()).get(`/medicines/${r.body.id}`).expect(404);   // customers cannot see it
    await owner.post('/partner/inventory').send({ medicineId: r.body.id, mrp: 10, price: 9, quantity: 1 }).expect(404); // cannot stock it yet
    await admin.post(`/admin/catalogue/${r.body.id}/active`).send({ active: true }).expect(404); // the restore button cannot bypass review
    expect((await owner.get('/partner/medicines').expect(200)).body.find((x: any) => x.id === r.body.id).status).toBe('pending');
    expect((await admin.get(`/admin/catalogue?q=${encodeURIComponent(NAME)}`).expect(200)).body[0]).toMatchObject({ listingStatus: 'pending', addedBy: expect.any(String) });
    await owner.post(`/admin/catalogue/${r.body.id}/review`).send({ decision: 'approve' }).expect(403);
    await admin.post(`/admin/catalogue/${r.body.id}/review`).send({ decision: 'reject' }).expect(400); // reason needed
    await admin.post(`/admin/catalogue/${r.body.id}/review`).send({ decision: 'approve' }).expect(200);
    await admin.post(`/admin/catalogue/${r.body.id}/review`).send({ decision: 'approve' }).expect(404); // already reviewed
    await request(app.getHttpServer()).get(`/medicines/${r.body.id}`).expect(200);
    const inv = await owner.post('/partner/inventory').send({ medicineId: r.body.id, mrp: 10, price: 9, quantity: 5 }).expect(201);
    // now it is the pharmacy's own medicine, so it may add a photo, which still needs admin approval
    await owner.post(`/partner/inventory/${inv.body.id}/photo`).attach('file', PNG, 'own.png').expect(201);
    await request(app.getHttpServer()).get(`/medicines/${r.body.id}/image`).expect(404);
    expect((await owner.get('/partner/inventory').expect(200)).body.find((x: any) => x.id === inv.body.id).canPhoto).toBe(true);
  });

  it('a rejected medicine stays hidden and shows the reason', async () => {
    const r = await owner.post('/partner/medicines').send({ name: NAME + ' B', packSize: 'bottle', categorySlug: cat }).expect(201); ids.push(r.body.id);
    await admin.post(`/admin/catalogue/${r.body.id}/review`).send({ decision: 'reject', note: 'Duplicate of an existing product' }).expect(200);
    expect((await owner.get('/partner/medicines')).body.find((x: any) => x.id === r.body.id)).toMatchObject({ status: 'rejected', note: 'Duplicate of an existing product' });
    await request(app.getHttpServer()).get(`/medicines/${r.body.id}`).expect(404);
    await admin.post(`/admin/catalogue/${r.body.id}/active`).send({ active: true }).expect(404);
  });
});
