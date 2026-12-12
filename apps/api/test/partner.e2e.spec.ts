import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';
import { adminAgent } from './helpers';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const PDF = Buffer.from('%PDF-1.4 test');
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

describe('Partner platform (requires seeded database + demo accounts)', () => {
  let app: INestApplication, db: DbService;
  const http = () => app.getHttpServer();
  const stamp = Date.now();
  const login = async (email: string, password = 'DemoPass#2026') => {
    const a = request.agent(http()); await a.post('/auth/login').send({ email, password }).expect(200); return a;
  };
  const registration = (n: string) => ({
    pharmacyName: `Test Pharmacy ${n}`, ownerName: 'Test Owner', contactNumber: '9876543210', contactEmail: 'owner@example.com',
    addressLine: '1 Fictional Road', locality: 'Okhla', pincode: '110020', lat: 28.5555, lng: 77.2755,
    drugLicenceNumber: `TEST-LIC-${n}`, drugLicenceValidUntil: '2030-12-31', pharmacistName: 'Test Pharmacist',
    pharmacistRegistrationNumber: `TEST-REG-${n}`, bankAccountNumber: '123456789012', bankIfsc: 'HDFC0001234',
    opensAt: '09:00', closesAt: '21:00', deliveryRadiusM: 3000,
  });
  let applicant: ReturnType<typeof request.agent>; let pharmacyId: string; const email = `applicant${stamp}@example.com`;

  beforeAll(async () => {
    process.env.OTP_DEMO_MODE = 'true';
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication(); configure(app); await app.init(); db = app.get(DbService);
    applicant = request.agent(http());
    await applicant.post('/auth/register').send({ fullName: 'Applicant', email, password: 'longpassword1' }).expect(201);
  });
  afterAll(async () => {
    await db.query(`DELETE FROM pharmacies WHERE name LIKE 'Test Pharmacy %'`);
    await db.query(`DELETE FROM users WHERE email=$1`, [email]);
    await app.close();
  });

  it('rejects registration with an expired licence or bad IFSC', async () => {
    await applicant.post('/partner/register').send({ ...registration('x1'), drugLicenceValidUntil: yesterday }).expect(400);
    await applicant.post('/partner/register').send({ ...registration('x2'), bankIfsc: 'bad' }).expect(400);
  });

  it('registers a pharmacy as "submitted", encrypts the bank account, and keeps it out of customer search', async () => {
    const r = await applicant.post('/partner/register').send(registration(String(stamp))).expect(201);
    pharmacyId = r.body.id; expect(r.body.status).toBe('submitted');
    const row = await db.one<any>(`SELECT bank_account_enc FROM pharmacies WHERE id=$1`, [pharmacyId]);
    expect(row.bank_account_enc).not.toContain('123456789012');
    const near = await request(http()).get('/pharmacies/nearby?lat=28.5555&lng=77.2755').expect(200);
    expect(near.body.pharmacies.map((p: any) => p.id)).not.toContain(pharmacyId);
    await applicant.post('/partner/register').send(registration('again')).expect(409);
  });

  it('accepts real PDF/PNG documents, rejects disguised files', async () => {
    await applicant.post('/partner/documents').field('kind', 'drug_licence').attach('file', PDF, 'licence.pdf').expect(201);
    await applicant.post('/partner/documents').field('kind', 'pharmacist_registration').attach('file', PNG, 'reg.png').expect(201);
    await applicant.post('/partner/documents').field('kind', 'gst').attach('file', Buffer.from('<script>alert(1)</script>'), 'evil.pdf').expect(400);
  });

  it('blocks non-admins from verification and from documents', async () => {
    await applicant.get('/admin/pharmacies').expect(403);
    const cust = await login('demo-customer@trymed.test');
    await cust.post(`/admin/pharmacies/${pharmacyId}/decision`).send({ decision: 'approve' }).expect(403);
    const owner = await login('demo-owner@trymed.test');
    await owner.get('/admin/pharmacies').expect(403);
    await request(http()).get('/admin/pharmacies').expect(401);
  });

  it('enforces the verification workflow and approval prerequisites', async () => {
    const admin = await adminAgent(app);
    await admin.post(`/admin/pharmacies/${pharmacyId}/decision`).send({ decision: 'approve' }).expect(400); // not under review yet
    await admin.post(`/admin/pharmacies/${pharmacyId}/decision`).send({ decision: 'reject' }).expect(400);  // note required
    await admin.post(`/admin/pharmacies/${pharmacyId}/decision`).send({ decision: 'start_review' }).expect(201);
    const d = await admin.get(`/admin/pharmacies/${pharmacyId}`).expect(200);
    expect(JSON.stringify(d.body)).not.toContain('123456789012');
    expect(d.body.documents.length).toBe(2);
    const docId = d.body.documents[0].id;
    const f = await admin.get(`/admin/documents/${docId}/file`).expect(200);
    expect(f.headers['cache-control']).toContain('no-store');
    await admin.post(`/admin/pharmacies/${pharmacyId}/decision`).send({ decision: 'approve' }).expect(201);
    const audit = await db.one(`SELECT 1 FROM audit_logs WHERE action='pharmacy.approve' AND entity_id=$1`, [pharmacyId]);
    expect(audit).toBeTruthy();
  });

  it('approval without required documents is refused', async () => {
    const other = request.agent(http()); const e2 = `noDocs${stamp}@example.com`;
    await other.post('/auth/register').send({ fullName: 'No Docs', email: e2, password: 'longpassword1' }).expect(201);
    const r = await other.post('/partner/register').send({ ...registration(`nd${stamp}`), pharmacistRegistrationNumber: `TEST-REG-nd${stamp}` }).expect(201);
    const admin = await adminAgent(app);
    await admin.post(`/admin/pharmacies/${r.body.id}/decision`).send({ decision: 'start_review' }).expect(201);
    const res = await admin.post(`/admin/pharmacies/${r.body.id}/decision`).send({ decision: 'approve' }).expect(400);
    expect(res.body.message).toMatch(/Missing documents/);
    await db.query(`DELETE FROM pharmacies WHERE id=$1`, [r.body.id]);
    await db.query(`DELETE FROM users WHERE email=$1`, [e2]);
  });

  it('approved pharmacy with stock appears to customers; suspension removes it', async () => {
    const med = await db.one<any>(`SELECT id FROM medicines WHERE name='Paracetamol Tablets'`);
    await applicant.post('/partner/inventory').send({ medicineId: med.id, mrp: 30, sellingPrice: 27, quantity: 25, batchNumber: 'B1', expiryDate: '2030-01-01' }).expect(201);
    let near = await request(http()).get('/pharmacies/nearby?lat=28.5555&lng=77.2755').expect(200);
    expect(near.body.pharmacies.map((p: any) => p.id)).toContain(pharmacyId);
    const admin = await adminAgent(app);
    await admin.post(`/admin/pharmacies/${pharmacyId}/decision`).send({ decision: 'suspend', note: 'test' }).expect(201);
    near = await request(http()).get('/pharmacies/nearby?lat=28.5555&lng=77.2755').expect(200);
    expect(near.body.pharmacies.map((p: any) => p.id)).not.toContain(pharmacyId);
  });

  describe('inventory rules (demo owner)', () => {
    let owner: ReturnType<typeof request.agent>; let medId: string;
    beforeAll(async () => { owner = await login('demo-owner@trymed.test'); medId = (await db.one<any>(`SELECT id FROM medicines WHERE name='Ibuprofen Tablets'`)).id; });

    it('rejects expired batches and price above MRP', async () => {
      await owner.post('/partner/inventory').send({ medicineId: medId, mrp: 42, sellingPrice: 38, quantity: 5, batchNumber: 'OLD', expiryDate: yesterday }).expect(400);
      await owner.post('/partner/inventory').send({ medicineId: medId, mrp: 42, sellingPrice: 50, quantity: 5 }).expect(400);
    });

    it('prevents negative stock, records history, and hides expired-only items from search', async () => {
      const list = await owner.get('/partner/inventory?q=Ibuprofen').expect(200);
      const id = list.body[0].id; const q = list.body[0].quantity;
      await owner.post(`/partner/inventory/${id}/adjust`).send({ delta: -(q + 1), reason: 'too many' }).expect(400);
      await owner.post(`/partner/inventory/${id}/adjust`).send({ delta: -1, reason: 'damaged unit' }).expect(201);
      const h = await owner.get(`/partner/inventory/${id}/history`).expect(200);
      expect(h.body[0].reason).toBe('damaged unit');
      await owner.post(`/partner/inventory/${id}/adjust`).send({ delta: 1, reason: 'restock correction' }).expect(201);
      await db.query(`INSERT INTO medicine_batches (inventory_id, batch_number, expiry_date, quantity) VALUES ($1,'EXP1', CURRENT_DATE - 1, 10)`, [id]);
      await db.query(`DELETE FROM medicine_batches WHERE inventory_id=$1 AND batch_number<>'EXP1'`, [id]);
      const s = await request(http()).get('/medicines/search?q=Ibuprofen&lat=28.56&lng=77.29').expect(200);
      expect(s.body.find((m: any) => m.name === 'Ibuprofen Tablets')?.bestPharmacyName).not.toBe('Demo Pharmacy - Jamia Nagar');
      await db.query(`DELETE FROM medicine_batches WHERE inventory_id=$1`, [id]);
    });

    it('staff of one pharmacy cannot touch another pharmacy\'s inventory', async () => {
      const other = await db.one<any>(`SELECT i.id FROM pharmacy_inventory i JOIN pharmacies p ON p.id=i.pharmacy_id WHERE p.name='Demo Pharmacy - Okhla' LIMIT 1`);
      await owner.post(`/partner/inventory/${other.id}/adjust`).send({ delta: 1, reason: 'sneaky' }).expect(404);
      await owner.patch(`/partner/inventory/${other.id}`).send({ sellingPrice: 1 }).expect(404);
    });

    it('imports CSV, reporting unknown medicines instead of inventing them; exports CSV', async () => {
      const csv = 'name,strength,pack_size,mrp,selling_price,quantity,batch_number,expiry_date\nParacetamol Tablets,500 mg,Strip of 15 tablets,30,28,40,,\nMade Up Drug,10 mg,Strip,10,9,5,,\nCetirizine Tablets,10 mg,Strip of 10 tablets,35,40,5,,';
      const r = await owner.post('/partner/inventory-import').send({ csv }).expect(201);
      expect(r.body.imported).toBe(1);
      expect(r.body.errors.length).toBe(2);
      const ex = await owner.get('/partner/inventory-export.csv').expect(200);
      expect(ex.text).toContain('Paracetamol Tablets');
    });

    it('customers cannot use partner endpoints', async () => {
      const cust = await login('demo-customer@trymed.test');
      await cust.get('/partner/inventory').expect(403);
      await cust.put('/partner/accepting').send({ accepting: true }).expect(403);
    });
  });
});
