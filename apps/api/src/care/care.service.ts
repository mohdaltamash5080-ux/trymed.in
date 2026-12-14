import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { sniffMime, StorageService, UploadedFileInfo } from '../common/storage';
import { OrdersService } from '../orders/orders.service';
import { nextOpening } from '../common/eligibility';
import { CallbackDto, PatientDto, PrescriptionDecisionDto, QuotationDto } from './dto';

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const OPEN_STATES = ['awaiting_review', 'under_review', 'clarification_required'];

@Injectable()
export class CareService {
  constructor(private readonly db: DbService, private readonly storage: StorageService, private readonly orders: OrdersService) {}

  /** Only a registered pharmacist (a row in `pharmacists`) of an approved pharmacy may review prescriptions or handle callbacks. */
  async pharmacist(userId: string): Promise<{ pharmacyId: string }> {
    const r = await this.db.one<any>(
      `SELECT p.id FROM pharmacists x JOIN pharmacies p ON p.id = x.pharmacy_id WHERE x.user_id = $1 AND p.verification_status = 'approved' LIMIT 1`, [userId]);
    if (!r) throw new ForbiddenException('Only a registered pharmacist of an approved pharmacy can do this');
    return { pharmacyId: r.id };
  }

  private expireStale() {
    return this.db.query(`UPDATE prescriptions SET status='expired', updated_at=now() WHERE status='approved' AND valid_until < CURRENT_DATE`);
  }

  // ---------- patients ----------
  patients(userId: string) { return this.db.query(`SELECT id, name, relation FROM patient_profiles WHERE user_id=$1 ORDER BY created_at`, [userId]); }
  async addPatient(userId: string, d: PatientDto) {
    const n = await this.db.one<any>(`SELECT count(*)::int n FROM patient_profiles WHERE user_id=$1`, [userId]);
    if (n.n >= 10) throw new BadRequestException('You can save up to 10 family profiles');
    return this.db.one(`INSERT INTO patient_profiles (user_id, name, relation) VALUES ($1,$2,$3) RETURNING id, name, relation`, [userId, d.name.trim(), d.relation?.trim() || 'family']);
  }
  async removePatient(userId: string, id: string) {
    const r = await this.db.query(`DELETE FROM patient_profiles WHERE id=$1 AND user_id=$2 RETURNING id`, [id, userId]);
    if (!r.length) throw new NotFoundException();
    return { ok: true };
  }

  // ---------- customer: prescriptions ----------
  async createPrescription(userId: string, b: any, files: UploadedFileInfo[]) {
    if (b.consent !== 'true') throw new BadRequestException('You must consent to share this prescription with the selected pharmacy');
    if (!files?.length) throw new BadRequestException('Upload at least one prescription image or PDF');
    if (files.length > 5) throw new BadRequestException('Upload at most 5 files');
    const types = files.map((f) => sniffMime(f.buffer));
    if (types.some((t) => !t)) throw new BadRequestException('Only PDF, JPG or PNG files are accepted');
    if (!/^[0-9a-f-]{36}$/i.test(b.pharmacyId ?? '')) throw new BadRequestException('Select a pharmacy');

    const ph = await this.db.one<any>(`SELECT id, name FROM pharmacies WHERE id=$1 AND verification_status='approved' AND accepting_orders AND pharmacist_available`, [b.pharmacyId]);
    if (!ph) throw new BadRequestException('This pharmacy cannot review prescriptions right now. Choose another pharmacy.');

    let patientName = (b.patientName ?? '').trim(); let patientId: string | null = null;
    if (b.patientId) {
      const p = await this.db.one<any>(`SELECT id, name FROM patient_profiles WHERE id=$1 AND user_id=$2`, [b.patientId, userId]);
      if (!p) throw new BadRequestException('Unknown patient profile');
      patientId = p.id; patientName = p.name;
    }
    if (!patientName) throw new BadRequestException('Enter the patient name');
    let addressId: string | null = null;
    if (b.addressId) {
      const a = await this.db.one(`SELECT 1 FROM addresses WHERE id=$1 AND user_id=$2`, [b.addressId, userId]);
      if (!a) throw new BadRequestException('Unknown address'); addressId = b.addressId;
    }
    const keys = await Promise.all(files.map((f, i) => this.storage.save(f.buffer, types[i]!.ext)));

    return this.db.tx(async (c) => {
      const p = (await c.query(
        `INSERT INTO prescriptions (user_id, patient_id, patient_name, pharmacy_id, address_id, instructions) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [userId, patientId, patientName.slice(0, 100), ph.id, addressId, (b.instructions ?? '').slice(0, 500) || null])).rows[0];
      for (const [i, f] of files.entries()) {
        await c.query(`INSERT INTO prescription_documents (prescription_id, storage_key, original_name, mime, size_bytes) VALUES ($1,$2,$3,$4,$5)`,
          [p.id, keys[i], f.originalname.slice(0, 120), types[i]!.mime, f.size]);
      }
      await c.query(`INSERT INTO consent_records (user_id, purpose, granted, prescription_id, pharmacy_id) VALUES ($1,'prescription_share',true,$2,$3)`, [userId, p.id, ph.id]);
      await c.query(`INSERT INTO conversations (prescription_id) VALUES ($1)`, [p.id]);
      await c.query(`INSERT INTO prescription_reviews (prescription_id, reviewer_user_id, action) VALUES ($1,$2,'uploaded')`, [p.id, userId]);
      await c.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'prescription.upload','prescription',$2)`, [userId, p.id]);
      return { id: p.id, status: 'awaiting_review', pharmacyName: ph.name };
    });
  }

  async listMine(userId: string) {
    await this.expireStale();
    return this.db.query(
      `SELECT p.id, p.patient_name AS "patientName", p.status, p.created_at AS "createdAt", p.valid_until::text AS "validUntil", ph.name AS "pharmacyName",
              (SELECT count(*)::int FROM prescription_documents d WHERE d.prescription_id=p.id) AS "documentCount"
         FROM prescriptions p JOIN pharmacies ph ON ph.id=p.pharmacy_id WHERE p.user_id=$1 ORDER BY p.created_at DESC LIMIT 50`, [userId]);
  }

  private async load(id: string) {
    await this.expireStale();
    return this.db.one<any>(
      `SELECT p.*, ph.name AS pharmacy_name, ph.opens_at, ph.closes_at, ph.weekly_hours, ph.special_days FROM prescriptions p JOIN pharmacies ph ON ph.id=p.pharmacy_id WHERE p.id=$1`, [id]);
  }

  private async view(p: any, forCustomer: boolean) {
    const [documents, messages, quotes] = await Promise.all([
      this.db.query(`SELECT id, original_name AS "originalName", mime FROM prescription_documents WHERE prescription_id=$1 ORDER BY created_at`, [p.id]),
      this.db.query(`SELECT m.id, m.sender_kind AS "senderKind", m.body, m.created_at AS "createdAt" FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.prescription_id=$1 ORDER BY m.id`, [p.id]),
      this.db.query(`SELECT id, status, valid_until AS "validUntil", substitutes_accepted AS "substitutesAccepted" FROM quotations WHERE prescription_id=$1 ORDER BY created_at DESC LIMIT 1`, [p.id]),
    ]);
    let quotation: any = null;
    if (quotes[0]) {
      if (quotes[0].status === 'sent' && new Date(quotes[0].validUntil) < new Date()) {
        await this.db.query(`UPDATE quotations SET status='expired' WHERE id=$1`, [quotes[0].id]); quotes[0].status = 'expired';
      }
      const items = await this.db.query(
        `SELECT q.id, m.name, m.strength, m.pack_size AS "packSize", q.quantity, q.unit_price_paise AS "unitPricePaise", q.mrp_paise AS "mrpPaise", q.is_substitute AS "isSubstitute", q.substitute_note AS "substituteNote"
           FROM quotation_items q JOIN medicines m ON m.id=q.medicine_id WHERE q.quotation_id=$1`, [quotes[0].id]);
      quotation = { ...quotes[0], items, totalPaise: items.reduce((n: number, i: any) => n + i.unitPricePaise * i.quantity, 0) };
    }
    return {
      id: p.id, patientName: p.patient_name, status: p.status, instructions: p.instructions, reviewNote: p.review_note, validUntil: p.valid_until?.toISOString?.().slice(0, 10) ?? p.valid_until,
      pharmacyName: p.pharmacy_name, pharmacyId: p.pharmacy_id, createdAt: p.created_at, documents, messages, quotation,
      // Set while the pharmacy is closed and the prescription is still waiting: when the pharmacist will be able to look at it.
      pharmacyOpensAt: forCustomer && ['awaiting_review', 'under_review'].includes(p.status) && p.opens_at ? nextOpening(p) : null,
    };
  }

  async detailMine(userId: string, id: string) {
    const p = await this.load(id);
    if (!p || p.user_id !== userId) throw new NotFoundException(); // never reveal that another customer's record exists
    return this.view(p, true);
  }

  async customerMessage(userId: string, id: string, body: string) {
    const p = await this.load(id);
    if (!p || p.user_id !== userId) throw new NotFoundException();
    if (!OPEN_STATES.includes(p.status)) throw new BadRequestException('This prescription is closed for messages');
    await this.db.tx(async (c) => {
      await c.query(`INSERT INTO messages (conversation_id, sender_user_id, sender_kind, body) SELECT id,$2,'customer',$3 FROM conversations WHERE prescription_id=$1`, [id, userId, body.trim()]);
      if (p.status === 'clarification_required') await c.query(`UPDATE prescriptions SET status='awaiting_review', updated_at=now() WHERE id=$1`, [id]);
    });
    return { ok: true };
  }

  /** Streams a prescription file to its owner or to the pharmacist of the pharmacy it was shared with. Every access is audit-logged. */
  async fileFor(userId: string, id: string, docId: string) {
    const p = await this.load(id);
    if (!p) throw new NotFoundException();
    let allowed = p.user_id === userId;
    if (!allowed) { const ph = await this.db.one<any>(`SELECT 1 FROM pharmacists x WHERE x.user_id=$1 AND x.pharmacy_id=$2`, [userId, p.pharmacy_id]); allowed = !!ph; }
    if (!allowed) throw new NotFoundException();
    const doc = await this.db.one<any>(`SELECT * FROM prescription_documents WHERE id=$1 AND prescription_id=$2`, [docId, id]);
    if (!doc) throw new NotFoundException();
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'prescription.document.view','prescription_document',$2)`, [userId, docId]);
    return { buf: await this.storage.read(doc.storage_key), mime: doc.mime };
  }

  // ---------- customer: quotations ----------
  async respondQuote(userId: string, quoteId: string, accept: boolean, acceptSubstitutes: boolean) {
    const q = await this.db.one<any>(
      `SELECT q.*, p.user_id FROM quotations q JOIN prescriptions p ON p.id=q.prescription_id WHERE q.id=$1`, [quoteId]);
    if (!q || q.user_id !== userId) throw new NotFoundException();
    if (q.status !== 'sent') throw new BadRequestException(`This quotation is ${q.status}`);
    if (new Date(q.valid_until) < new Date()) { await this.db.query(`UPDATE quotations SET status='expired' WHERE id=$1`, [quoteId]); throw new BadRequestException('This quotation has expired. Ask the pharmacist for a new one.'); }
    if (!accept) { await this.db.query(`UPDATE quotations SET status='rejected' WHERE id=$1`, [quoteId]); return { status: 'rejected' }; }
    const subs = await this.db.one<any>(`SELECT count(*)::int n FROM quotation_items WHERE quotation_id=$1 AND is_substitute`, [quoteId]);
    if (subs.n > 0 && !acceptSubstitutes) throw new BadRequestException('This quotation includes substituted medicines. You must explicitly approve the substitutions to continue.');
    await this.db.query(`UPDATE quotations SET status='accepted', substitutes_accepted=$2 WHERE id=$1`, [quoteId, subs.n > 0]);
    return { status: 'accepted' };
  }

  // ---------- customer: callbacks ----------
  async createCallback(userId: string, d: CallbackDto) {
    const ph = await this.db.one(`SELECT 1 FROM pharmacies WHERE id=$1 AND verification_status='approved' AND accepting_orders AND pharmacist_available`, [d.pharmacyId]);
    if (!ph) throw new BadRequestException('This pharmacy has no pharmacist available right now');
    const open = await this.db.one<any>(`SELECT count(*)::int n FROM callback_requests WHERE user_id=$1 AND status='requested'`, [userId]);
    if (open.n >= 3) throw new ConflictException('You already have open callback requests. Please wait for the pharmacist to respond.');
    return this.db.one(`INSERT INTO callback_requests (user_id, pharmacy_id, concern, phone) VALUES ($1,$2,$3,$4) RETURNING id, status`, [userId, d.pharmacyId, d.concern.trim(), `+91${d.phone}`]);
  }
  myCallbacks(userId: string) {
    return this.db.query(`SELECT c.id, c.concern, c.status, c.note, c.created_at AS "createdAt", p.name AS "pharmacyName" FROM callback_requests c JOIN pharmacies p ON p.id=c.pharmacy_id WHERE c.user_id=$1 ORDER BY c.created_at DESC LIMIT 20`, [userId]);
  }

  // ---------- pharmacist ----------
  async queue(userId: string, status?: string) {
    const { pharmacyId } = await this.pharmacist(userId); await this.expireStale();
    return this.db.query(
      `SELECT p.id, p.patient_name AS "patientName", p.status, p.created_at AS "createdAt", (SELECT count(*)::int FROM prescription_documents d WHERE d.prescription_id=p.id) AS "documentCount"
         FROM prescriptions p WHERE p.pharmacy_id=$1 AND ($2::text IS NULL OR p.status::text=$2) ORDER BY (p.status IN ('awaiting_review','under_review')) DESC, p.created_at DESC LIMIT 100`, [pharmacyId, status ?? null]);
  }

  async detailForPharmacist(userId: string, id: string) {
    const { pharmacyId } = await this.pharmacist(userId);
    const p = await this.load(id);
    if (!p || p.pharmacy_id !== pharmacyId) throw new NotFoundException();
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'prescription.view','prescription',$2)`, [userId, id]);
    const v: any = await this.view(p, false);
    // A prescription that came with an order: show the order and, while it waits for this check, the customer's name and number so the pharmacist can call with a question.
    const o = await this.db.one<any>(`SELECT o.id, o.order_number AS "orderNumber", o.status, o.payment_method AS "paymentMethod", o.payment_status AS "paymentStatus", o.total_paise AS "totalPaise", u.full_name AS "customerName", u.mobile AS "customerMobile"
        FROM orders o JOIN users u ON u.id=o.user_id WHERE o.prescription_id=$1 AND o.pharmacy_id=$2 ORDER BY o.created_at DESC LIMIT 1`, [id, pharmacyId]);
    if (o) {
      const items = await this.db.query(`SELECT name, quantity, requires_prescription AS "requiresPrescription" FROM order_items WHERE order_id=$1`, [o.id]);
      const waiting = o.status === 'prescription_review';
      v.order = { orderNumber: o.orderNumber, status: o.status, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, totalPaise: o.totalPaise, items, waiting,
        customerName: waiting ? o.customerName : undefined, customerMobile: waiting ? o.customerMobile : undefined };
      if (waiting) await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'prescription.customer_contact_viewed','prescription',$2)`, [userId, id]);
    }
    return v;
  }

  async decide(userId: string, id: string, d: PrescriptionDecisionDto) {
    const { pharmacyId } = await this.pharmacist(userId);
    const p = await this.load(id);
    if (!p || p.pharmacy_id !== pharmacyId) throw new NotFoundException();
    const note = d.note?.trim();
    // A prescription that an order is waiting for can be decided straight away or after a question to the customer; others follow the full review steps.
    const waiting = !!(await this.db.one(`SELECT 1 FROM orders WHERE prescription_id=$1 AND status='prescription_review'`, [id]));
    const rules: Record<string, { from: string[]; to: string; needsNote: boolean }> = {
      start_review: { from: ['awaiting_review'], to: 'under_review', needsNote: false },
      clarify: { from: ['awaiting_review', 'under_review'], to: 'clarification_required', needsNote: true },
      approve: { from: waiting ? ['awaiting_review', 'under_review', 'clarification_required'] : ['under_review'], to: 'approved', needsNote: false },
      reject: { from: waiting ? ['awaiting_review', 'under_review', 'clarification_required'] : ['awaiting_review', 'under_review'], to: 'rejected', needsNote: true },
    };
    const r = rules[d.action];
    if (!r.from.includes(p.status)) throw new BadRequestException(`Cannot ${d.action.replace('_', ' ')} a prescription that is "${p.status.replace(/_/g, ' ')}"`);
    if (r.needsNote && !note) throw new BadRequestException('A note is required for this action');
    let validUntil: string | null = null;
    if (d.action === 'approve') {
      validUntil = d.validUntil ?? plusDays(30);
      if (validUntil < today() || validUntil > plusDays(180)) throw new BadRequestException('Validity must be between today and 180 days from now');
    }
    let orderOut: Awaited<ReturnType<OrdersService['onPrescriptionDecision']>> = { refundId: null };
    const res = await this.db.tx(async (c) => {
      await c.query(`UPDATE prescriptions SET status=$2::text::prescription_status, reviewed_by=$3, review_note=COALESCE($4, review_note), valid_until=COALESCE($5::date, valid_until), updated_at=now() WHERE id=$1`, [id, r.to, userId, note ?? null, validUntil]);
      await c.query(`INSERT INTO prescription_reviews (prescription_id, reviewer_user_id, action, note) VALUES ($1,$2,$3,$4)`, [id, userId, d.action, note ?? null]);
      if (d.action === 'clarify') await c.query(`INSERT INTO messages (conversation_id, sender_user_id, sender_kind, body) SELECT id,$2,'pharmacist',$3 FROM conversations WHERE prescription_id=$1`, [id, userId, note]);
      await c.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,$2,'prescription',$3)`, [userId, `prescription.${d.action}`, id]);
      // An order waiting for this prescription is decided together with it: approve dispatches it, reject cancels it and refunds any payment.
      if (['approve', 'reject', 'clarify'].includes(d.action)) orderOut = await this.orders.onPrescriptionDecision(c, id, d.action as any, note ?? null, userId);
      return { id, status: r.to };
    });
    await this.orders.notifyPrescriptionDecision(orderOut, d.action);
    return res;
  }

  async pharmacistMessage(userId: string, id: string, body: string) {
    const { pharmacyId } = await this.pharmacist(userId);
    const p = await this.load(id);
    if (!p || p.pharmacy_id !== pharmacyId) throw new NotFoundException();
    if (!OPEN_STATES.includes(p.status) && p.status !== 'approved') throw new BadRequestException('This prescription is closed for messages');
    await this.db.query(`INSERT INTO messages (conversation_id, sender_user_id, sender_kind, body) SELECT id,$2,'pharmacist',$3 FROM conversations WHERE prescription_id=$1`, [id, userId, body.trim()]);
    return { ok: true };
  }

  /** The pharmacist prices lines from their own inventory. Substitutions are flagged and need the customer's explicit approval. */
  async createQuotation(userId: string, id: string, d: QuotationDto) {
    const { pharmacyId } = await this.pharmacist(userId);
    const p = await this.load(id);
    if (!p || p.pharmacy_id !== pharmacyId) throw new NotFoundException();
    if (p.status !== 'approved') throw new BadRequestException('A quotation can be created only for an approved prescription');
    const seen = new Set<string>();
    return this.db.tx(async (c) => {
      const lines: any[] = [];
      for (const it of d.items) {
        if (seen.has(it.medicineId)) throw new BadRequestException('Each medicine can appear only once');
        seen.add(it.medicineId);
        if (it.isSubstitute && !it.substituteNote?.trim()) throw new BadRequestException('Describe the substitution so the customer can review it');
        const r = (await c.query(
          `SELECT i.id, i.selling_price_paise, i.mrp_paise, i.quantity, i.reserved_quantity, i.is_available, m.name, m.is_restricted
             FROM pharmacy_inventory i JOIN medicines m ON m.id=i.medicine_id WHERE i.pharmacy_id=$1 AND i.medicine_id=$2 AND m.is_active`, [pharmacyId, it.medicineId])).rows[0];
        if (!r || !r.is_available) throw new BadRequestException('A selected medicine is not in your inventory');
        if (r.is_restricted) throw new BadRequestException(`${r.name} is a restricted product and cannot be supplied through delivery`);
        if (r.quantity - r.reserved_quantity < it.quantity) throw new BadRequestException(`Only ${r.quantity - r.reserved_quantity} unit(s) of ${r.name} are in stock`);
        lines.push({ inv: r.id, med: it.medicineId, qty: it.quantity, price: r.selling_price_paise, mrp: r.mrp_paise, sub: !!it.isSubstitute, note: it.substituteNote?.trim() ?? null });
      }
      await c.query(`UPDATE quotations SET status='expired' WHERE prescription_id=$1 AND status IN ('sent','accepted')`, [id]);
      const q = (await c.query(`INSERT INTO quotations (prescription_id, pharmacy_id, created_by, valid_until) VALUES ($1,$2,$3, now() + interval '2 hours') RETURNING id`, [id, pharmacyId, userId])).rows[0];
      for (const l of lines) await c.query(`INSERT INTO quotation_items (quotation_id, inventory_id, medicine_id, quantity, unit_price_paise, mrp_paise, is_substitute, substitute_note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [q.id, l.inv, l.med, l.qty, l.price, l.mrp, l.sub, l.note]);
      await c.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'quotation.create','quotation',$2)`, [userId, q.id]);
      return { id: q.id };
    });
  }

  // ---------- pharmacist: callbacks ----------
  async callbackQueue(userId: string) {
    const { pharmacyId } = await this.pharmacist(userId);
    return this.db.query(`SELECT c.id, c.concern, c.phone, c.status, c.note, c.created_at AS "createdAt", split_part(u.full_name,' ',1) AS "firstName"
        FROM callback_requests c JOIN users u ON u.id=c.user_id WHERE c.pharmacy_id=$1 ORDER BY (c.status='requested') DESC, c.created_at DESC LIMIT 100`, [pharmacyId]);
  }
  async callbackUpdate(userId: string, id: string, status: string, note?: string) {
    const { pharmacyId } = await this.pharmacist(userId);
    const r = await this.db.query(`UPDATE callback_requests SET status=$3::text::callback_status, note=COALESCE($4,note), handled_by=$5, updated_at=now() WHERE id=$1 AND pharmacy_id=$2 RETURNING id`, [id, pharmacyId, status, note?.trim() ?? null, userId]);
    if (!r.length) throw new NotFoundException();
    return { ok: true };
  }
}
