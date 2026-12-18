import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { adminAgent } from './helpers';

// A real 1x1 PNG, and a real (tiny) JPEG header followed by filler bytes
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('Product photos', () => {
  let app: INestApplication, db: DbService, owner: any, cust: any, admin: any, invId: string, medId: string;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true }); configure(app); await app.init(); db = app.get(DbService);
    owner = request.agent(app.getHttpServer()); await owner.post('/auth/login').send({ email: 'demo-owner@trymed.test', password: 'DemoPass#2026' }).expect(200);
    cust = request.agent(app.getHttpServer()); admin = await adminAgent(app);
    const r = await db.one<any>(`SELECT i.id, i.medicine_id FROM pharmacy_inventory i JOIN pharmacy_staff s ON s.pharmacy_id=i.pharmacy_id JOIN users u ON u.id=s.user_id WHERE u.email='demo-owner@trymed.test' LIMIT 1`);
    invId = r.id; medId = r.medicine_id;
    await db.query(`DELETE FROM medicine_images WHERE medicine_id=$1`, [medId]);
    // Pharmacies may photograph only medicines they added themselves, so mark this one as the owner's own for the test.
    await db.query(`UPDATE medicines SET added_by_pharmacy_id=(SELECT pharmacy_id FROM pharmacy_inventory WHERE id=$2) WHERE id=$1`, [medId, invId]);
  });
  afterAll(async () => { await db.query(`DELETE FROM medicine_images WHERE medicine_id=$1`, [medId]); await db.query(`UPDATE medicines SET image_url=NULL, added_by_pharmacy_id=NULL WHERE id=$1`, [medId]); await app.close(); });

  it('accepts only real images under 200 KB, from pharmacy staff', async () => {
    await cust.post(`/partner/inventory/${invId}/photo`).attach('file', PNG, 'p.png').expect(401);
    await owner.post(`/partner/inventory/${invId}/photo`).attach('file', Buffer.from('<script>alert(1)</script>'.padEnd(50, ' ')), { filename: 'p.png', contentType: 'image/png' }).expect(400); // not an image, whatever it claims
    await owner.post(`/partner/inventory/${invId}/photo`).attach('file', Buffer.concat([PNG, Buffer.alloc(210 * 1024)]), 'big.png').expect(413);
    await owner.post(`/partner/inventory/${invId}/photo`).attach('file', PNG, 'p.png').expect(201);
  });

  it('stays private until approved, then becomes the product picture; a replacement needs review again', async () => {
    await request(app.getHttpServer()).get(`/medicines/${medId}/image`).expect(404);
    const pend = (await admin.get('/admin/photos').expect(200)).body.find((x: any) => x.medicineId === medId);
    expect(pend).toBeTruthy();
    await admin.get(`/admin/photos/${pend.id}/image`).expect(200).expect('Content-Type', /image\/png/);
    await cust.get(`/admin/photos/${pend.id}/image`).expect(401);
    await admin.post(`/admin/photos/${pend.id}/decision`).send({ decision: 'reject' }).expect(400); // a reason is needed
    await admin.post(`/admin/photos/${pend.id}/decision`).send({ decision: 'approve' }).expect(200);
    const img = await request(app.getHttpServer()).get(`/medicines/${medId}/image`).expect(200);
    expect(img.headers['content-type']).toMatch(/image\/png/); expect(img.headers['x-content-type-options']).toBe('nosniff');
    expect((await db.one<any>(`SELECT image_url FROM medicines WHERE id=$1`, [medId])).image_url).toContain(`/api/medicines/${medId}/image`);
    expect((await owner.get('/partner/photos').expect(200)).body.find((x: any) => x.inventoryId === invId).status).toBe('approved');
    await owner.post(`/partner/inventory/${invId}/photo`).attach('file', PNG, 'again.png').expect(201); // replaced
    await request(app.getHttpServer()).get(`/medicines/${medId}/image`).expect(404);
    expect((await db.one<any>(`SELECT image_url FROM medicines WHERE id=$1`, [medId])).image_url).toBeNull();
    const again = (await admin.get('/admin/photos')).body.find((x: any) => x.medicineId === medId);
    await admin.post(`/admin/photos/${again.id}/decision`).send({ decision: 'reject', note: 'Photo is blurry' }).expect(200);
    expect((await owner.get('/partner/photos')).body.find((x: any) => x.inventoryId === invId)).toMatchObject({ status: 'rejected', reason: 'Photo is blurry' });
    await admin.post(`/admin/photos/${again.id}/decision`).send({ decision: 'approve' }).expect(404); // already reviewed
  });
});
