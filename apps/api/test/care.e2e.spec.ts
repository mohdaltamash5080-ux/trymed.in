import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configure } from '../src/setup';
import { DbService } from '../src/db/db.service';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

describe('Prescriptions, callbacks, checkout and orders (requires seeded DB + demo accounts)', () => {
  let app: INestApplication, db: DbService;
  const http = () => app.getHttpServer();
  const stamp = Date.now();
  const emails = [`cust${stamp}@example.com`, `other${stamp}@example.com`, `rival${stamp}@example.com`];
  let cust: any, other: any, rival: any, pharm: any, owner: any;
  let jamia: string, okhla: string, addressId: string;
  const med = async (name: string) => (await db.one<any>(`SELECT id FROM medicines WHERE name=$1`, [name])).id as string;
  const inv = async (name: string, ph = jamia) => db.one<any>(`SELECT i.* FROM pharmacy_inventory i JOIN medicines m ON m.id=i.medicine_id WHERE m.name=$1 AND i.pharmacy_id=$2`, [name, ph]);
  const login = async (email: string, password = 'DemoPass#2026') => { const a = request.agent(http()); await a.post('/auth/login').send({ email, password }).expect(200); return a; };
  const signup = async (email: string) => { const a = request.agent(http()); await a.post('/auth/register').send({ fullName: 'Test Person', email, password: 'longpassword1' }).expect(201); return a; };

  beforeAll(async () => {
    process.env.OTP_DEMO_MODE = 'true';
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication(); configure(app); await app.init(); db = app.get(DbService);
    jamia = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Jamia Nagar'`)).id;
    okhla = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Okhla'`)).id;
    [cust, other, rival] = await Promise.all(emails.map(signup));
    pharm = await login('demo-pharmacist@trymed.test'); owner = await login('demo-owner@trymed.test');
    const a = await cust.post('/addresses').send({ label: 'home', line1: '5 Test Lane', pincode: '110025', lat: 28.5605, lng: 77.2905 }).expect(201);
    addressId = a.body.id;
    // `rival` is a pharmacist of a DIFFERENT pharmacy
    const rid = (await db.one<any>(`SELECT id FROM users WHERE email=$1`, [emails[2]])).id;
    await db.query(`INSERT INTO pharmacists (pharmacy_id, user_id, name, registration_number) VALUES ($1,$2,'Rival Pharmacist',$3)`, [okhla, rid, `RIVAL-${stamp}`]);
  });
  afterAll(async () => {
    const ids = (await db.query(`SELECT id FROM users WHERE email = ANY($1)`, [emails])).map((r) => r.id);
    await db.query(`DELETE FROM orders WHERE user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM pharmacists WHERE registration_number = $1`, [`RIVAL-${stamp}`]);
    await db.query(`DELETE FROM prescriptions WHERE user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE stock_adjustments SET actor_user_id = NULL WHERE actor_user_id = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [ids]);
    await db.query(`UPDATE pharmacy_inventory SET reserved_quantity = 0`);
    await app.close();
  });

  describe('prescription upload and access control', () => {
    let rxId: string, docId: string;
    it('requires consent, a real file and an eligible pharmacy', async () => {
      await cust.post('/prescriptions').field('pharmacyId', jamia).field('patientName', 'Self').attach('files', PNG, 'rx.png').expect(400); // no consent
      await cust.post('/prescriptions').field('consent', 'true').field('pharmacyId', jamia).field('patientName', 'Self').attach('files', Buffer.from('not an image'), 'rx.png').expect(400);
      const pending = (await db.one<any>(`SELECT id FROM pharmacies WHERE name='Demo Pharmacy - Pending Application'`)).id;
      await cust.post('/prescriptions').field('consent', 'true').field('pharmacyId', pending).field('patientName', 'Self').attach('files', PNG, 'rx.png').expect(400); // unverified pharmacy
    });
    it('uploads, records consent for exactly one pharmacy, and supports family profiles', async () => {
      const p = await cust.post('/patients').send({ name: 'Mother', relation: 'mother' }).expect(201);
      const r = await cust.post('/prescriptions').field('consent', 'true').field('pharmacyId', jamia).field('patientId', p.body.id).field('instructions', 'Please check strength').attach('files', PNG, 'rx.png').expect(201);
      rxId = r.body.id; expect(r.body.status).toBe('awaiting_review');
      const c = await db.one<any>(`SELECT pharmacy_id, granted FROM consent_records WHERE prescription_id=$1`, [rxId]);
      expect(c.pharmacy_id).toBe(jamia); expect(c.granted).toBe(true);
      const d = await cust.get(`/prescriptions/${rxId}`).expect(200);
      expect(d.body.patientName).toBe('Mother'); docId = d.body.documents[0].id;
    });
    it('hides the prescription from other customers, other pharmacies, and non-pharmacist staff', async () => {
      await other.get(`/prescriptions/${rxId}`).expect(404);
      await other.get(`/prescriptions/${rxId}/documents/${docId}/file`).expect(404);
      await rival.get(`/partner/prescriptions/${rxId}`).expect(404);             // pharmacist of another pharmacy
      await rival.get(`/prescriptions/${rxId}/documents/${docId}/file`).expect(404);
      await owner.get('/partner/prescriptions').expect(403);                       // owner who is not a registered pharmacist
      await request(http()).get(`/prescriptions/${rxId}`).expect(401);
    });
    it('lets the owner and the assigned pharmacist read the file, with no-store and an audit trail', async () => {
      const f1 = await cust.get(`/prescriptions/${rxId}/documents/${docId}/file`).expect(200);
      expect(f1.headers['cache-control']).toContain('no-store');
      await pharm.get(`/prescriptions/${rxId}/documents/${docId}/file`).expect(200);
      const n = await db.one<any>(`SELECT count(*)::int n FROM audit_logs WHERE action='prescription.document.view' AND entity_id=$1`, [docId]);
      expect(n.n).toBe(2);
    });
    it('hides customer contact details from the pharmacist view', async () => {
      const d = await pharm.get(`/partner/prescriptions/${rxId}`).expect(200);
      const txt = JSON.stringify(d.body); expect(txt).not.toContain('@example.com'); expect(txt).not.toMatch(/\+91\d{10}/);
    });

    describe('pharmacist review workflow and quotation', () => {
      it('enforces valid transitions and notes', async () => {
        await pharm.post(`/partner/prescriptions/${rxId}/decision`).send({ action: 'approve' }).expect(400);           // not under review yet
        await pharm.post(`/partner/prescriptions/${rxId}/decision`).send({ action: 'start_review' }).expect(201);
        await pharm.post(`/partner/prescriptions/${rxId}/decision`).send({ action: 'clarify' }).expect(400);          // note required
        await pharm.post(`/partner/prescriptions/${rxId}/decision`).send({ action: 'clarify', note: 'Image is blurry, please re-upload page 2' }).expect(201);
        let d = await cust.get(`/prescriptions/${rxId}`).expect(200);
        expect(d.body.status).toBe('clarification_required'); expect(d.body.messages.at(-1).senderKind).toBe('pharmacist');
        await cust.post(`/prescriptions/${rxId}/messages`).send({ body: 'Here is the note from my doctor' }).expect(201);
        d = await cust.get(`/prescriptions/${rxId}`).expect(200); expect(d.body.status).toBe('awaiting_review');
        await pharm.post(`/partner/prescriptions/${rxId}/decision`).send({ action: 'start_review' }).expect(201);
        await pharm.post(`/partner/prescriptions/${rxId}/decision`).send({ action: 'approve', validUntil: inDays(-1) }).expect(400);
        await pharm.post(`/partner/prescriptions/${rxId}/decision`).send({ action: 'approve', validUntil: inDays(400) }).expect(400);
        await pharm.post(`/partner/prescriptions/${rxId}/decision`).send({ action: 'approve', validUntil: inDays(30) }).expect(201);
      });
      it('does not let the customer approve their own prescription', async () => {
        await cust.post(`/partner/prescriptions/${rxId}/decision`).send({ action: 'approve' }).expect(403);
      });
      it('requires a described substitute, and customer approval of substitutions', async () => {
        const metformin = await med('Metformin Tablets'), amlo = await med('Amlodipine Tablets');
        await pharm.post(`/partner/prescriptions/${rxId}/quotation`).send({ items: [{ medicineId: metformin, quantity: 2, isSubstitute: true }] }).expect(400);
        await pharm.post(`/partner/prescriptions/${rxId}/quotation`).send({ items: [{ medicineId: metformin, quantity: 9999 }] }).expect(400);
        const q = await pharm.post(`/partner/prescriptions/${rxId}/quotation`).send({ items: [{ medicineId: metformin, quantity: 2 }, { medicineId: amlo, quantity: 1, isSubstitute: true, substituteNote: 'Brand unavailable, same salt' }] }).expect(201);
        const quoteId = q.body.id;
        await cust.post(`/quotations/${quoteId}/respond`).send({ accept: true }).expect(400);                          // silent substitution refused
        await other.post(`/quotations/${quoteId}/respond`).send({ accept: true, acceptSubstitutes: true }).expect(404);
        await cust.post(`/quotations/${quoteId}/respond`).send({ accept: true, acceptSubstitutes: true }).expect(201);
        // Prescription checkout
        const before = await inv('Metformin Tablets');
        const order = await cust.post('/orders').send({ addressId, quotationId: quoteId, paymentMethod: 'cod' }).expect(201);
        const after = await inv('Metformin Tablets');
        expect(after.reserved_quantity - before.reserved_quantity).toBe(2);
        const o = await cust.get(`/orders/${order.body.id}`).expect(200);
        expect(o.body.prescriptionId).toBe(rxId); expect(o.body.items.some((i: any) => i.requiresPrescription)).toBe(true);
        await cust.post(`/orders/${order.body.id}/cancel`).send({}).expect(201);
        expect((await inv('Metformin Tablets')).reserved_quantity).toBe(before.reserved_quantity);
        await cust.post('/orders').send({ addressId, quotationId: quoteId, paymentMethod: 'cod' }).expect(400);          // quotation already used
      });
    });
    it('rejected prescriptions cannot be quoted', async () => {
      const r = await cust.post('/prescriptions').field('consent', 'true').field('pharmacyId', jamia).field('patientName', 'Self').attach('files', PNG, 'rx.png').expect(201);
      await pharm.post(`/partner/prescriptions/${r.body.id}/decision`).send({ action: 'reject' }).expect(400);
      await pharm.post(`/partner/prescriptions/${r.body.id}/decision`).send({ action: 'reject', note: 'Not a valid prescription' }).expect(201);
      await pharm.post(`/partner/prescriptions/${r.body.id}/quotation`).send({ items: [{ medicineId: await med('Metformin Tablets'), quantity: 1 }] }).expect(400);
    });
  });

  describe('cart checkout and stock', () => {
    it('blocks prescription-only and restricted items from cart checkout', async () => {
      await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: await med('Metformin Tablets'), quantity: 1 }], paymentMethod: 'cod' }).expect(403);
      const para = await med('Paracetamol Tablets');
      await db.query(`UPDATE medicines SET is_restricted=true WHERE id=$1`, [para]);
      await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: para, quantity: 1 }], paymentMethod: 'cod' }).expect(403);
      await db.query(`UPDATE medicines SET is_restricted=false WHERE id=$1`, [para]);
    });
    it('ignores client-supplied prices and rejects unknown fields and online payment for now', async () => {
      const para = await med('Paracetamol Tablets');
      await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: para, quantity: 1, price: 1 }], paymentMethod: 'cod' }).expect(400);
      await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: para, quantity: 1 }], paymentMethod: 'upi' }).expect(400);
    });
    it('refuses addresses outside the pharmacy radius and quantities beyond stock', async () => {
      const far = await cust.post('/addresses').send({ label: 'other', line1: 'Far Away', pincode: '110001', lat: 28.63, lng: 77.22 }).expect(201);
      const para = await med('Paracetamol Tablets');
      await cust.post('/orders').send({ addressId: far.body.id, pharmacyId: jamia, items: [{ medicineId: para, quantity: 1 }], paymentMethod: 'cod' }).expect(400);
      const i = await inv('Paracetamol Tablets');
      await db.query(`UPDATE pharmacy_inventory SET quantity = 2 WHERE id=$1`, [i.id]);
      await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: para, quantity: 3 }], paymentMethod: 'cod' }).expect(400);
      await db.query(`UPDATE pharmacy_inventory SET quantity = $2 WHERE id=$1`, [i.id, i.quantity]);
    });
    it('previews fees, reserves on checkout, deducts on acceptance, and restores on cancel', async () => {
      const para = await med('Paracetamol Tablets'); const start = await inv('Paracetamol Tablets');
      const body = { addressId, pharmacyId: jamia, items: [{ medicineId: para, quantity: 2 }], paymentMethod: 'cod', idempotencyKey: `k${stamp}` };
      const pv = await cust.post('/orders/preview').send(body).expect(201);
      expect(pv.body.totalPaise).toBe(pv.body.itemsTotalPaise + pv.body.deliveryFeePaise + pv.body.platformFeePaise);
      expect((await inv('Paracetamol Tablets')).reserved_quantity).toBe(start.reserved_quantity); // preview reserves nothing
      const o = await cust.post('/orders').send(body).expect(201);
      const again = await cust.post('/orders').send(body).expect(201); expect(again.body.duplicate).toBe(true); expect(again.body.id).toBe(o.body.id);
      expect((await inv('Paracetamol Tablets')).reserved_quantity).toBe(start.reserved_quantity + 2);
      await other.get(`/orders/${o.body.id}`).expect(404);
      await other.post(`/orders/${o.body.id}/cancel`).send({}).expect(404);
      const queue = await pharm.get('/partner/orders').expect(200);
      const mine = queue.body.find((x: any) => x.id === o.body.id); expect(mine).toBeTruthy(); expect(JSON.stringify(mine)).not.toContain('Test Lane');
      await pharm.post(`/partner/orders/${o.body.id}/action`).send({ action: 'packing' }).expect(400);    // must accept first
      await pharm.post(`/partner/orders/${o.body.id}/action`).send({ action: 'accept' }).expect(201);
      await pharm.post(`/partner/orders/${o.body.id}/action`).send({ action: 'accept' }).expect(400);    // no double deduction
      const acc = await inv('Paracetamol Tablets');
      expect(acc.quantity).toBe(start.quantity - 2); expect(acc.reserved_quantity).toBe(start.reserved_quantity);
      await pharm.post(`/partner/orders/${o.body.id}/action`).send({ action: 'packing' }).expect(201);
      await pharm.post(`/partner/orders/${o.body.id}/action`).send({ action: 'ready' }).expect(201);
      const d = await cust.get(`/orders/${o.body.id}`).expect(200);
      expect(d.body.history.map((h: any) => h.status)).toEqual(['placed', 'pharmacy_confirmed', 'packing', 'ready_for_pickup']);
      // Cancelling stays possible until the delivery partner picks the order up, and is closed from then on.
      await db.query(`UPDATE orders SET status='picked_up' WHERE id=$1`, [o.body.id]);
      await cust.post(`/orders/${o.body.id}/cancel`).send({}).expect(400);
      await db.query(`UPDATE orders SET status='out_for_delivery' WHERE id=$1`, [o.body.id]);
      await cust.post(`/orders/${o.body.id}/cancel`).send({}).expect(400);
      // Accepted by a delivery partner but not yet picked up: the customer can still cancel, which frees the partner.
      const dp = (await db.query(`SELECT id FROM delivery_partners WHERE status='approved' LIMIT 1`))[0];
      if (dp) {
        await db.query(`UPDATE orders SET status='delivery_assigned' WHERE id=$1`, [o.body.id]);
        await db.query(`INSERT INTO delivery_assignments (order_id, partner_id, status) VALUES ($1,$2,'accepted')`, [o.body.id, dp.id]);
      } else await db.query(`UPDATE orders SET status='ready_for_pickup' WHERE id=$1`, [o.body.id]);
      await cust.post(`/orders/${o.body.id}/cancel`).send({}).expect(201);
      expect((await cust.get(`/orders/${o.body.id}`).expect(200)).body.status).toBe('cancelled');
      if (dp) expect((await db.query(`SELECT status FROM delivery_assignments WHERE order_id=$1`, [o.body.id]))[0].status).toBe('released');
      // restore stock for later tests
      await db.query(`UPDATE pharmacy_inventory SET quantity = $2 WHERE id=$1`, [start.id, start.quantity]);
    });
    it('cancelling a confirmed order restores deducted stock; rejection releases the reservation', async () => {
      const para = await med('Paracetamol Tablets'); const start = await inv('Paracetamol Tablets');
      const o1 = await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: para, quantity: 1 }], paymentMethod: 'cod' }).expect(201);
      await pharm.post(`/partner/orders/${o1.body.id}/action`).send({ action: 'accept' }).expect(201);
      await cust.post(`/orders/${o1.body.id}/cancel`).send({ reason: 'changed mind' }).expect(201);
      const a = await inv('Paracetamol Tablets'); expect(a.quantity).toBe(start.quantity); expect(a.reserved_quantity).toBe(start.reserved_quantity);
      const o2 = await cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: para, quantity: 1 }], paymentMethod: 'cod' }).expect(201);
      await pharm.post(`/partner/orders/${o2.body.id}/action`).send({ action: 'reject' }).expect(400);     // reason required
      await pharm.post(`/partner/orders/${o2.body.id}/action`).send({ action: 'reject', note: 'Out of stock on shelf' }).expect(201);
      const b = await inv('Paracetamol Tablets'); expect(b.reserved_quantity).toBe(start.reserved_quantity);
      expect((await cust.get(`/orders/${o2.body.id}`).expect(200)).body.status).toBe('cancelled');
    });
    it('concurrent checkouts can never oversell the last units', async () => {
      const para = await med('Paracetamol Tablets'); const i = await inv('Paracetamol Tablets');
      await db.query(`UPDATE pharmacy_inventory SET quantity = 3, reserved_quantity = 0 WHERE id=$1`, [i.id]);
      const res = await Promise.all([1, 2, 3, 4].map(() => cust.post('/orders').send({ addressId, pharmacyId: jamia, items: [{ medicineId: para, quantity: 2 }], paymentMethod: 'cod' })));
      expect(res.filter((r) => r.status === 201).length).toBe(1);
      expect((await inv('Paracetamol Tablets')).reserved_quantity).toBe(2);
      await db.query(`DELETE FROM orders WHERE user_id=(SELECT id FROM users WHERE email=$1)`, [emails[0]]);
      await db.query(`UPDATE pharmacy_inventory SET quantity=$2, reserved_quantity=0 WHERE id=$1`, [i.id, i.quantity]);
    });
  });

  describe('pharmacist callbacks', () => {
    it('creates a callback, keeps the number from non-pharmacists, and lets the pharmacist respond', async () => {
      await cust.post('/callbacks').send({ pharmacyId: jamia, concern: 'Can I take paracetamol with my other tablets?', phone: '12345' }).expect(400);
      const c = await cust.post('/callbacks').send({ pharmacyId: jamia, concern: 'Question about a non-prescription product', phone: '9876500000' }).expect(201);
      await owner.get('/partner/callbacks').expect(403);
      await cust.get('/partner/callbacks').expect(403);
      const q = await pharm.get('/partner/callbacks').expect(200);
      expect(q.body.find((x: any) => x.id === c.body.id).phone).toBe('+919876500000');
      await pharm.put(`/partner/callbacks/${c.body.id}`).send({ status: 'contacted', note: 'Called, advised to consult doctor' }).expect(200);
      const mine = await cust.get('/callbacks').expect(200); expect(mine.body[0].status).toBe('contacted');
    });
  });
});
