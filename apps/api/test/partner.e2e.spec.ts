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
    // An approved pharmacy only goes live after its owner accepts the partner agreement.
    const ag = await request(http()).get('/agreements/pharmacy').expect(200);
    await applicant.put('/partner/accepting').send({ accepting: true }).expect(403); // not accepted yet
    const me0 = await applicant.get('/partner/me').expect(200); expect(me0.body.pharmacy.agreementOk).toBe(false);
    await applicant.post('/agreements/pharmacy/accept').send({ version: ag.body.version, signedName: 'Test Owner', confirmed: true }).expect(201);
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
    await applicant.post('/partner/inventory').send({ medicineId: med.id, mrp: 30, price: 27, quantity: 25 }).expect(201);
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

    it('the pharmacy sets its own price and quantity; price can be changed later', async () => {
      const mine = `(SELECT pharmacy_id FROM pharmacy_staff s JOIN users u ON u.id=s.user_id WHERE u.email='demo-owner@trymed.test' LIMIT 1)`;
      const before = await db.one<any>(`SELECT quantity, selling_price_paise p, mrp_paise m FROM pharmacy_inventory WHERE medicine_id=$1 AND pharmacy_id=${mine}`, [medId]);
      await owner.post('/partner/inventory').send({ medicineId: medId, quantity: 7 }).expect(400); // price is required
      await owner.post('/partner/inventory').send({ medicineId: medId, price: 40, quantity: 7 }).expect(400); // MRP is required
      await owner.post('/partner/inventory').send({ medicineId: medId, mrp: 50, price: 0, quantity: 7 }).expect(400);
      const over = await owner.post('/partner/inventory').send({ medicineId: medId, mrp: 40, price: 44.5, quantity: 7 }).expect(400); // selling above MRP is refused
      expect(over.body.message).toMatch(/cannot be higher than the MRP/);
      await owner.post('/partner/inventory').send({ medicineId: medId, mrp: 50, price: 44.5, quantity: 7 }).expect(201);
      let row = (await owner.get('/partner/inventory?q=Ibuprofen').expect(200)).body[0];
      expect(row.sellingPricePaise).toBe(4450); expect(row.mrpPaise).toBe(5000); expect(row.quantity).toBe(7);
      await owner.patch(`/partner/inventory/${row.id}`).send({ price: 40 }).expect(200);
      await owner.patch(`/partner/inventory/${row.id}`).send({ price: 60 }).expect(400); // would exceed the stored MRP of 50
      await owner.patch(`/partner/inventory/${row.id}`).send({ mrp: 55, price: 60 }).expect(400);
      await owner.patch(`/partner/inventory/${row.id}`).send({ mrp: 45 }).expect(200); // lowering MRP to 45 is fine: price is 40
      row = (await owner.get('/partner/inventory?q=Ibuprofen').expect(200)).body[0];
      expect(row.sellingPricePaise).toBe(4000); expect(row.mrpPaise).toBe(4500);
      const cat = await owner.get('/partner/catalogue?q=Ibuprofen').expect(200);
      expect(cat.body[0].alreadyListed).toBe(true);
      await db.query(`UPDATE pharmacy_inventory SET quantity=$2, selling_price_paise=$3, mrp_paise=$4 WHERE id=$1`, [row.id, before.quantity, before.p, before.m]); // put the demo data back
    });

    it('lists any active catalogue product, even a brand-new one the admin only named', async () => {
      const m = await db.one<any>(`INSERT INTO medicines (name, strength, pack_size) VALUES ('Name Only Test Item','1 mg','Strip') RETURNING id`);
      const cat = await owner.get('/partner/catalogue?q=Name Only').expect(200);
      expect(cat.body.length).toBe(1);
      await db.query(`DELETE FROM medicines WHERE id=$1`, [m.id]);
    });

    it('imported dataset medicines are prescription-only, searchable, and carry a reference price', async () => {
      const cat = await owner.get('/partner/catalogue?q=Dolo 650').expect(200);
      if (cat.body.length === 0) return; // the dataset has not been imported into this database
      const d = cat.body.find((x: any) => /^Dolo 650/.test(x.name));
      expect(d.requiresPrescription).toBe(true); expect(d.referencePricePaise).toBeGreaterThan(0); expect(d.manufacturer).toBeTruthy();
      const bad = await db.one<any>(`SELECT count(*)::int n FROM medicines WHERE source='indian-medicine-dataset' AND NOT requires_prescription`);
      expect(bad.n).toBe(0);
    });

    it('prevents negative stock, records history, and keeps it visible in search', async () => {
      const list = await owner.get('/partner/inventory?q=Ibuprofen').expect(200);
      const id = list.body[0].id; const q = list.body[0].quantity;
      await owner.post(`/partner/inventory/${id}/adjust`).send({ delta: -(q + 1), reason: 'too many' }).expect(400);
      await owner.post(`/partner/inventory/${id}/adjust`).send({ delta: -1, reason: 'damaged unit' }).expect(201);
      const h = await owner.get(`/partner/inventory/${id}/history`).expect(200);
      expect(h.body[0].reason).toBe('damaged unit');
      await owner.post(`/partner/inventory/${id}/adjust`).send({ delta: 1, reason: 'restock correction' }).expect(201);
      const s = await request(http()).get('/medicines/search?q=Ibuprofen&lat=28.56&lng=77.29').expect(200);
      expect(s.body.find((m: any) => m.name === 'Ibuprofen Tablets')?.bestPharmacyName).toBeTruthy();
    });

    it('owner updates weekly timings, special days and the delivery radius', async () => {
      const mine = `(SELECT pharmacy_id FROM pharmacy_staff s JOIN users u ON u.id=s.user_id WHERE u.email='demo-owner@trymed.test' LIMIT 1)`;
      const week = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { open: true, from: '08:00', to: '20:00' }]));
      await owner.put('/partner/hours').send({ weekly: { mon: week.mon }, specialDays: [] }).expect(400);                                            // every day required
      await owner.put('/partner/hours').send({ weekly: { ...week, tue: { open: true, from: '25:00', to: '20:00' } }, specialDays: [] }).expect(400);  // bad time
      await owner.put('/partner/hours').send({ weekly: week, specialDays: [{ date: '2999-01-01', closed: true }, { date: '2999-01-01', closed: true }] }).expect(400); // duplicate date
      await owner.put('/partner/hours').send({ weekly: { ...week, sun: { open: false, from: '08:00', to: '20:00' } }, specialDays: [{ date: '2000-01-01', closed: true }, { date: '2999-01-02', closed: false, from: '10:00', to: '14:00' }] }).expect(200);
      const me = (await owner.get('/partner/me').expect(200)).body.pharmacy;
      expect(me.weeklyHours.sun.open).toBe(false);
      expect(me.specialDays).toEqual([{ date: '2999-01-02', closed: false, from: '10:00', to: '14:00' }]); // the past date was dropped
      await owner.put('/partner/delivery-radius').send({ radiusM: 100 }).expect(400);
      await owner.put('/partner/delivery-radius').send({ radiusM: 12000 }).expect(400);
      const before = (await db.one<any>(`SELECT delivery_radius_m r FROM pharmacies WHERE id=${mine}`)).r;
      await owner.put('/partner/delivery-radius').send({ radiusM: 2500 }).expect(200);
      expect((await owner.get('/partner/me').expect(200)).body.pharmacy.deliveryRadiusM).toBe(2500);
      await db.query(`UPDATE pharmacies SET delivery_radius_m=$1, weekly_hours=NULL, special_days='[]' WHERE id=${mine}`, [before]); // put the demo store back
    });

    it('a customer-role user cannot change store timings', async () => {
      const c = request.agent(http()); const em = `hrs${Date.now()}@example.com`;
      await c.post('/auth/register').send({ fullName: 'Hours Tester', email: em, password: 'longpassword1' }).expect(201);
      await c.put('/partner/hours').send({ weekly: {}, specialDays: [] }).expect(403);
      await db.query(`DELETE FROM users WHERE email=$1`, [em]);
    });

    it('staff of one pharmacy cannot touch another pharmacy\'s inventory', async () => {
      const other = await db.one<any>(`SELECT i.id FROM pharmacy_inventory i JOIN pharmacies p ON p.id=i.pharmacy_id WHERE p.name='Demo Pharmacy - Okhla' LIMIT 1`);
      await owner.post(`/partner/inventory/${other.id}/adjust`).send({ delta: 1, reason: 'sneaky' }).expect(404);
      await owner.patch(`/partner/inventory/${other.id}`).send({ price: 1 }).expect(404);
    });

    it('imports CSV, reporting unknown medicines instead of inventing them; exports CSV', async () => {
      const csv = 'name,strength,pack_size,mrp,price,quantity\nParacetamol Tablets,500 mg,Strip of 15 tablets,32,30,40\nMade Up Drug,10 mg,Strip,10,9,5\nCetirizine Tablets,10 mg,Strip of 10 tablets,40,35,-5\nParacetamol Tablets,500 mg,Strip of 15 tablets,20,30,5';
      const pm = (await db.one<any>(`SELECT i.id, i.quantity, i.selling_price_paise p, i.mrp_paise m FROM pharmacy_inventory i JOIN medicines m ON m.id=i.medicine_id WHERE m.name='Paracetamol Tablets' AND i.pharmacy_id=(SELECT pharmacy_id FROM pharmacy_staff s JOIN users u ON u.id=s.user_id WHERE u.email='demo-owner@trymed.test' LIMIT 1)`));
      const r = await owner.post('/partner/inventory-import').send({ csv }).expect(201);
      await db.query(`UPDATE pharmacy_inventory SET quantity=$2, selling_price_paise=$3, mrp_paise=$4 WHERE id=$1`, [pm.id, pm.quantity, pm.p, pm.m]);
      expect(r.body.imported).toBe(1);
      expect(r.body.errors.length).toBe(3); // unknown name, negative stock, price above MRP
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
