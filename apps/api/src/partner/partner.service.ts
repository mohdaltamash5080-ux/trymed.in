import { agreementOkSql } from '../agreements/agreements';
import { searchTokens, tokenConditions } from '../common/search';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import { PoolClient } from 'pg';
import { DbService } from '../db/db.service';
import { encrypt } from '../common/crypto';
import { sniffMime, StorageService, UploadedFileInfo } from '../common/storage';
import { DAYS, SpecialDay, istDay } from '../common/eligibility';
import { AddInventoryDto, AdjustStockDto, HoursDto, RegisterPharmacyDto, SubmitMedicineDto, UpdateInventoryDto } from './dto';

export type StaffRole = 'owner' | 'pharmacist' | 'staff';
export interface Membership { pharmacyId: string; staffRole: StaffRole; status: string }

const todayIso = () => new Date().toISOString().slice(0, 10);
const DOC_KINDS = ['drug_licence', 'pharmacist_registration', 'business_registration', 'gst', 'store_photo', 'other'];

/** Everyday medicines (lower case) offered as a starting list. Only names that exist in the imported catalogue. */
const POPULAR_NAMES = ['dolo 650 tablet', 'dolo 500 tablet', 'calpol 500mg tablet', 'crocin advance tablet', 'crocin 1000mg tablet', 'combiflam tablet',
  'cetzine tablet', 'okacet tablet', 'benadryl syrup', 'vicks action 500 advanced tablet', 'cheston cold tablet', 'grilinctus syrup', 'ascoril ls syrup',
  'pan 40 tablet', 'rantac 150 tablet', 'cyclopam tablet', 'glycomet 500 sr tablet', 'telma 40 tablet', 'amlodac 5 tablet', 'ecosprin 75 tablet', 'betadine 5% ointment'];

@Injectable()
export class PartnerService {
  constructor(private readonly db: DbService, private readonly storage: StorageService) {}

  /** Authorisation is by pharmacy membership, not by a (possibly stale) role claim. */
  async membership(userId: string, allowed: StaffRole[] = ['owner', 'pharmacist', 'staff']): Promise<Membership> {
    const m = await this.db.one<any>(
      `SELECT s.pharmacy_id, s.staff_role, p.verification_status FROM pharmacy_staff s JOIN pharmacies p ON p.id = s.pharmacy_id WHERE s.user_id = $1 LIMIT 1`, [userId]);
    if (!m || !allowed.includes(m.staff_role)) throw new ForbiddenException('You do not have access to this pharmacy');
    return { pharmacyId: m.pharmacy_id, staffRole: m.staff_role, status: m.verification_status };
  }

  async register(userId: string, d: RegisterPharmacyDto) {
    const existing = await this.db.one(`SELECT 1 FROM pharmacy_staff WHERE user_id=$1`, [userId]);
    if (existing) throw new ConflictException('You already have a pharmacy application');
    if (d.drugLicenceValidUntil <= todayIso()) throw new BadRequestException('Drug licence has expired');
    if (d.opensAt === d.closesAt) throw new BadRequestException('Opening and closing time cannot be the same');
    const bankEnc = encrypt(d.bankAccountNumber);

    return this.db.tx(async (c) => {
      const dupe = await c.query(`SELECT 1 FROM pharmacists WHERE registration_number=$1`, [d.pharmacistRegistrationNumber]);
      if (dupe.rowCount) throw new ConflictException('This pharmacist registration number is already registered');
      const ph = await c.query(
        `INSERT INTO pharmacies (name, owner_user_id, owner_name, contact_number, contact_email, address_line, locality, pincode, location,
            delivery_radius_m, opens_at, closes_at, gstin, bank_account_enc, bank_ifsc, delivery_mode, verification_status, accepting_orders)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,ST_SetSRID(ST_MakePoint($10,$9),4326)::geography,$11,$12,$13,$14,$15,$16,$17,'submitted',false)
         RETURNING id`,
        [d.pharmacyName, userId, d.ownerName, `+91${d.contactNumber}`, d.contactEmail.toLowerCase(), d.addressLine, d.locality ?? null, d.pincode,
         d.lat, d.lng, d.deliveryRadiusM, d.opensAt, d.closesAt, d.gstin ?? null, bankEnc, d.bankIfsc, d.deliveryMode ?? 'trymed']);
      const id = ph.rows[0].id;
      await c.query(`INSERT INTO pharmacy_licences (pharmacy_id, licence_number, valid_until) VALUES ($1,$2,$3)`, [id, d.drugLicenceNumber, d.drugLicenceValidUntil]);
      await c.query(`INSERT INTO pharmacists (pharmacy_id, user_id, name, registration_number) VALUES ($1,$2,$3,$4)`, [id, userId, d.pharmacistName, d.pharmacistRegistrationNumber]);
      await c.query(`INSERT INTO pharmacy_staff (pharmacy_id, user_id, staff_role) VALUES ($1,$2,'owner')`, [id, userId]);
      await c.query(`UPDATE users SET role='pharmacy_owner' WHERE id=$1 AND role='customer'`, [userId]);
      await c.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'pharmacy.register','pharmacy',$2)`, [userId, id]);
      return { id, status: 'submitted' };
    });
  }

  async uploadDocument(userId: string, kind: string, file?: UploadedFileInfo) {
    const m = await this.membership(userId, ['owner']);
    if (!DOC_KINDS.includes(kind)) throw new BadRequestException('Unknown document type');
    if (!file) throw new BadRequestException('No file uploaded');
    const type = sniffMime(file.buffer);
    if (!type) throw new BadRequestException('Only PDF, JPG or PNG files are accepted');
    if (['suspended', 'rejected'].includes(m.status)) throw new ForbiddenException('Documents cannot be changed for this application');
    const key = await this.storage.save(file.buffer, type.ext);
    const row = await this.db.one(
      `INSERT INTO pharmacy_documents (pharmacy_id, kind, storage_key, original_name, mime, size_bytes, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, kind, original_name AS "originalName", created_at AS "createdAt"`,
      [m.pharmacyId, kind, key, file.originalname.slice(0, 120), type.mime, file.size, userId]);
    // Documents resubmitted after a request move the application back into review.
    await this.db.query(`UPDATE pharmacies SET verification_status='under_verification' WHERE id=$1 AND verification_status='additional_documents_required'`, [m.pharmacyId]);
    return row;
  }

  async me(userId: string) {
    const m = await this.membership(userId);
    const ph = await this.db.one(
      `SELECT id, name, locality, pincode, verification_status AS "status", review_note AS "reviewNote", accepting_orders AS "acceptingOrders",
              opens_at::text AS "opensAt", closes_at::text AS "closesAt", delivery_radius_m AS "deliveryRadiusM", delivery_mode AS "deliveryMode", is_demo AS "isDemo", ${agreementOkSql('pharmacies')} AS "agreementOk", agreement_signed_at AS "agreementSignedAt", agreement_signed_name AS "agreementSignedName", agreement_grandfathered AS "agreementGrandfathered",
              weekly_hours AS "weeklyHours", special_days AS "specialDays"
         FROM pharmacies WHERE id=$1`, [m.pharmacyId]);
    const rows = await this.db.query(`SELECT id, kind, original_name AS "originalName", created_at AS "createdAt", storage_key FROM pharmacy_documents WHERE pharmacy_id=$1 ORDER BY created_at`, [m.pharmacyId]);
    const lost = await this.storage.missing(rows.map((r: any) => r.storage_key));
    const documents = rows.map(({ storage_key, ...d }: any) => ({ ...d, missing: lost.has(storage_key) })); // a missing file must be uploaded again
    return { pharmacy: ph, staffRole: m.staffRole, documents };
  }

  async overview(userId: string) {
    const m = await this.membership(userId);
    const s = await this.db.one<any>(
      `SELECT count(*) FILTER (WHERE is_available AND quantity > 0)::int AS available,
              count(*) FILTER (WHERE quantity > 0 AND quantity <= 10)::int AS low_stock,
              count(*) FILTER (WHERE quantity = 0)::int AS out_of_stock
         FROM pharmacy_inventory WHERE pharmacy_id=$1`, [m.pharmacyId]);
    return { availableProducts: s.available, lowStock: s.low_stock, outOfStock: s.out_of_stock };
  }

  /**
   * Finds medicines to stock. Every word typed must appear somewhere in the name, ingredient, strength, brand or maker, so "paracetamol 500" finds
   * Paracetamol 500mg whichever way the data is written. Best matches first: exact name, name starting with what was typed, name containing every
   * word, then closest spelling and shortest name.
   */
  async catalogue(userId: string, q = '') {
    const { pharmacyId } = await this.membership(userId);
    const tokens = searchTokens(q);
    if (!tokens.length) return [];
    const term = tokens.join(' ');
    const c = tokenConditions(tokens, 3);
    const inName = tokens.map((_, i) => `lower(m.name) LIKE $${3 + i}`).join(' AND ');
    // Only the best candidates from three angles are ranked, so a broad word like "tab" (100,000 matches) stays as fast as a precise one.
    return this.db.query(
      `WITH starts AS (SELECT m.id FROM medicines m WHERE m.is_active AND lower(m.name) LIKE $1 || '%' AND ${c.sql} LIMIT 100),
            inname AS (SELECT m.id FROM medicines m WHERE m.is_active AND ${inName} LIMIT 200),
            anyfield AS (SELECT m.id FROM medicines m WHERE m.is_active AND ${c.sql} LIMIT 150)
       SELECT m.id, m.name, m.brand, m.generic_name AS "genericName", m.manufacturer, m.strength, m.pack_size AS "packSize", m.requires_prescription AS "requiresPrescription", m.requires_cold_chain AS "requiresColdChain", m.reference_price_paise AS "referencePricePaise",
              EXISTS (SELECT 1 FROM pharmacy_inventory i WHERE i.medicine_id=m.id AND i.pharmacy_id=$2) AS "alreadyListed"
         FROM medicines m JOIN (SELECT id FROM starts UNION SELECT id FROM inname UNION SELECT id FROM anyfield) x ON x.id = m.id
        ORDER BY (lower(m.name) = $1) DESC, (lower(m.name) LIKE $1 || '%') DESC, (${inName}) DESC, similarity(lower(m.name), $1) DESC, length(m.name), m.name
        LIMIT 30`, [term, pharmacyId, ...c.params]);
  }

  /** Common everyday medicines that exist in the catalogue, so a new shop can list its real stock in one pass. Prices are the catalogue's reference MRP; the shop confirms them. */
  async popular(userId: string) {
    const { pharmacyId } = await this.membership(userId);
    return this.db.query(
      `SELECT * FROM (
         SELECT m.id, m.name, m.strength, m.pack_size AS "packSize", m.requires_prescription AS "requiresPrescription", m.reference_price_paise AS "referencePricePaise",
                c.name AS category, c.id AS "categoryId", array_position($1::text[], lower(m.name)) AS ord,
                row_number() OVER (PARTITION BY lower(m.name) ORDER BY m.reference_price_paise NULLS LAST) AS rn,
                EXISTS (SELECT 1 FROM pharmacy_inventory i WHERE i.medicine_id=m.id AND i.pharmacy_id=$2) AS "alreadyListed"
           FROM medicines m LEFT JOIN medicine_categories c ON c.id=m.category_id
          WHERE m.is_active AND NOT m.is_demo AND NOT m.is_restricted AND lower(m.name) = ANY($1::text[]) AND m.reference_price_paise IS NOT NULL) t
        WHERE rn <= 2 ORDER BY "categoryId" NULLS LAST, ord, "packSize"`, [POPULAR_NAMES, pharmacyId]);
  }

  inventory(pharmacyId: string, q = '') {
    return this.db.query(
      `SELECT i.id, m.id AS "medicineId", m.name, m.strength, m.pack_size AS "packSize", m.requires_prescription AS "requiresPrescription",
              i.mrp_paise AS "mrpPaise", i.selling_price_paise AS "sellingPricePaise", i.quantity, i.reserved_quantity AS "reserved", i.is_available AS "isAvailable",
              (m.added_by_pharmacy_id = i.pharmacy_id) AS "canPhoto"
         FROM pharmacy_inventory i JOIN medicines m ON m.id=i.medicine_id
        WHERE i.pharmacy_id=$1 AND ($2='' OR m.name ILIKE '%'||$2||'%') ORDER BY m.name LIMIT 200`, [pharmacyId, q.trim().slice(0, 60)]);
  }

  private async setStock(c: PoolClient, inventoryId: string, newQty: number, reason: string, actor: string) {
    const cur = await c.query(`SELECT quantity, reserved_quantity FROM pharmacy_inventory WHERE id=$1 FOR UPDATE`, [inventoryId]);
    const { quantity, reserved_quantity } = cur.rows[0];
    if (newQty < reserved_quantity) throw new BadRequestException(`Stock cannot go below ${reserved_quantity} units reserved for open orders`);
    if (newQty === quantity) return;
    await c.query(`UPDATE pharmacy_inventory SET quantity=$2 WHERE id=$1`, [inventoryId, newQty]);
    await c.query(`INSERT INTO stock_adjustments (inventory_id, delta, quantity_after, reason, actor_user_id) VALUES ($1,$2,$3,$4,$5)`, [inventoryId, newQty - quantity, newQty, reason, actor]);
  }

  /** The pharmacy sets its own price (one price: what the customer pays) and says how many it has. */
  private async upsertItem(c: PoolClient, pharmacyId: string, d: AddInventoryDto, actor: string) {
    const med = await c.query(`SELECT 1 FROM medicines WHERE id=$1 AND is_active`, [d.medicineId]);
    if (!med.rowCount) throw new NotFoundException('Medicine is not in the catalogue');
    const price = Math.round(d.price * 100), mrp = Math.round(d.mrp * 100);
    if (price > mrp) throw new BadRequestException('Your selling price cannot be higher than the MRP printed on the pack');
    const inv = await c.query(
      `INSERT INTO pharmacy_inventory (pharmacy_id, medicine_id, mrp_paise, selling_price_paise, quantity)
       VALUES ($1,$2,$3,$4,0) ON CONFLICT (pharmacy_id, medicine_id) DO UPDATE SET mrp_paise=EXCLUDED.mrp_paise, selling_price_paise=EXCLUDED.selling_price_paise
       RETURNING id`, [pharmacyId, d.medicineId, mrp, price]);
    const id = inv.rows[0].id;
    await this.setStock(c, id, d.quantity, 'Inventory entry', actor);
    return id as string;
  }

  /** A pharmacy proposes a medicine that is missing. Hidden and prescription-only until an admin reviews it. */
  async submitMedicine(userId: string, d: SubmitMedicineDto) {
    const m = await this.membership(userId, ['owner', 'pharmacist']);
    const cat = await this.db.one<any>(`SELECT id FROM medicine_categories WHERE slug=$1`, [d.categorySlug]);
    if (!cat) throw new BadRequestException('Choose a category');
    const t = (v?: string) => (v?.trim() ? v.trim() : null);
    try {
      const r = await this.db.one<any>(
        `INSERT INTO medicines (category_id, name, brand, generic_name, manufacturer, composition, strength, pack_size, requires_prescription, is_restricted, is_active, added_by_pharmacy_id, listing_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true,false,false,$9,'pending') RETURNING id`,
        [cat.id, d.name.trim(), t(d.brand), t(d.genericName), t(d.manufacturer), t(d.composition), t(d.strength), d.packSize.trim(), m.pharmacyId]);
      await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'medicine.submit','medicine',$2)`, [userId, r.id]);
      return { id: r.id, status: 'pending' };
    } catch (e: any) { if (e.code === '23505') throw new ConflictException('A medicine with the same name, brand, strength and pack size is already in the catalogue or waiting for approval. Search for it and add it to your products.'); throw e; }
  }

  async mySubmissions(userId: string) {
    const m = await this.membership(userId);
    return this.db.query(`SELECT id, name, brand, strength, pack_size AS "packSize", listing_status AS "status", listing_note AS "note", created_at AS "createdAt"
      FROM medicines WHERE added_by_pharmacy_id=$1 ORDER BY created_at DESC LIMIT 100`, [m.pharmacyId]);
  }

  async addItem(userId: string, d: AddInventoryDto) {
    const m = await this.membership(userId, ['owner', 'pharmacist']);
    const id = await this.db.tx((c) => this.upsertItem(c, m.pharmacyId, d, userId));
    return { id };
  }

  async updateItem(userId: string, id: string, d: UpdateInventoryDto) {
    const m = await this.membership(userId, ['owner', 'pharmacist']);
    const price = d.price !== undefined ? Math.round(d.price * 100) : null, mrp = d.mrp !== undefined ? Math.round(d.mrp * 100) : null;
    const cur = await this.db.one<any>(`SELECT mrp_paise, selling_price_paise FROM pharmacy_inventory WHERE id=$1 AND pharmacy_id=$2`, [id, m.pharmacyId]);
    if (!cur) throw new NotFoundException();
    if ((price ?? cur.selling_price_paise) > (mrp ?? cur.mrp_paise)) throw new BadRequestException('Your selling price cannot be higher than the MRP printed on the pack');
    await this.db.one(
      `UPDATE pharmacy_inventory SET is_available=COALESCE($3,is_available), mrp_paise=COALESCE($5,mrp_paise), selling_price_paise=COALESCE($4,selling_price_paise)
        WHERE id=$1 AND pharmacy_id=$2 RETURNING id`, [id, m.pharmacyId, d.isAvailable ?? null, price, mrp]);
    return { ok: true };
  }

  async adjust(userId: string, id: string, d: AdjustStockDto) {
    const m = await this.membership(userId); // all staff may correct stock
    if (d.delta === 0) throw new BadRequestException('Adjustment cannot be zero');
    return this.db.tx(async (c) => {
      const cur = await c.query(`SELECT quantity FROM pharmacy_inventory WHERE id=$1 AND pharmacy_id=$2 FOR UPDATE`, [id, m.pharmacyId]);
      if (!cur.rowCount) throw new NotFoundException();
      const next = cur.rows[0].quantity + d.delta;
      if (next < 0) throw new BadRequestException('Stock cannot be negative');
      await this.setStock(c, id, next, d.reason, userId);
      return { quantity: next };
    });
  }

  async history(userId: string, id: string) {
    const m = await this.membership(userId);
    return this.db.query(
      `SELECT a.delta, a.quantity_after AS "quantityAfter", a.reason, a.created_at AS "createdAt"
         FROM stock_adjustments a JOIN pharmacy_inventory i ON i.id=a.inventory_id WHERE a.inventory_id=$1 AND i.pharmacy_id=$2 ORDER BY a.created_at DESC LIMIT 50`, [id, m.pharmacyId]);
  }

  /** Weekly timetable plus one-off days (a holiday, or different hours on a date). Past dates are dropped. */
  async setHours(userId: string, d: HoursDto) {
    const m = await this.membership(userId, ['owner', 'pharmacist']);
    const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
    const weekly: Record<string, { open: boolean; from: string; to: string }> = {};
    for (const day of DAYS) {
      const w = d.weekly?.[day];
      if (!w || typeof w.open !== 'boolean') throw new BadRequestException('Give the timing for every day of the week');
      if (w.open && (!HHMM.test(w.from) || !HHMM.test(w.to) || w.from === w.to)) throw new BadRequestException(`Enter valid opening and closing times for ${day.toUpperCase()}`);
      weekly[day] = { open: w.open, from: HHMM.test(w.from) ? w.from : '09:00', to: HHMM.test(w.to) ? w.to : '21:00' };
    }
    if (d.specialDays.length > 60) throw new BadRequestException('You can add at most 60 special days');
    const today = istDay().date; const seen = new Set<string>(); const special: SpecialDay[] = [];
    for (const x of d.specialDays) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date ?? '') || Number.isNaN(Date.parse(x.date))) throw new BadRequestException('Enter a valid date for each special day');
      if (x.date < today) continue;
      if (seen.has(x.date)) throw new BadRequestException(`${x.date} is listed twice`);
      seen.add(x.date);
      if (x.closed) special.push({ date: x.date, closed: true });
      else {
        if (!HHMM.test(x.from ?? '') || !HHMM.test(x.to ?? '') || x.from === x.to) throw new BadRequestException(`Enter valid times for ${x.date}`);
        special.push({ date: x.date, closed: false, from: x.from, to: x.to });
      }
    }
    special.sort((a, b) => a.date.localeCompare(b.date));
    await this.db.query(`UPDATE pharmacies SET weekly_hours=$2::jsonb, special_days=$3::jsonb WHERE id=$1`, [m.pharmacyId, JSON.stringify(weekly), JSON.stringify(special)]);
    return { ok: true };
  }

  /** Who delivers. Owner only; it applies to new orders, and an order already placed keeps the mode it was placed with. */
  async setDeliveryMode(userId: string, mode: 'trymed' | 'store') {
    const m = await this.membership(userId, ['owner']);
    await this.db.query(`UPDATE pharmacies SET delivery_mode=$2 WHERE id=$1`, [m.pharmacyId, mode]);
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'pharmacy.delivery_mode','pharmacy',$2)`, [userId, m.pharmacyId]);
    return { deliveryMode: mode };
  }

  async setRadius(userId: string, radiusM: number) {
    const m = await this.membership(userId, ['owner', 'pharmacist']);
    await this.db.query(`UPDATE pharmacies SET delivery_radius_m=$2 WHERE id=$1`, [m.pharmacyId, radiusM]);
    return { deliveryRadiusM: radiusM };
  }

  async setAccepting(userId: string, accepting: boolean) {
    const m = await this.membership(userId, ['owner', 'pharmacist']);
    if (accepting && m.status !== 'approved') throw new ForbiddenException('Only approved pharmacies can accept orders');
    if (accepting && !(await this.db.one(`SELECT 1 FROM pharmacies p WHERE p.id=$1 AND ${agreementOkSql('p')}`, [m.pharmacyId]))) throw new ForbiddenException('Accept the partner agreement first');
    await this.db.query(`UPDATE pharmacies SET accepting_orders=$2 WHERE id=$1`, [m.pharmacyId, accepting]);
    return { acceptingOrders: accepting };
  }

  async exportCsv(userId: string) {
    const m = await this.membership(userId);
    const rows = await this.db.query(
      `SELECT m.name, COALESCE(m.strength,'') strength, COALESCE(m.pack_size,'') pack_size, i.mrp_paise/100.0 mrp, i.selling_price_paise/100.0 price, i.quantity
         FROM pharmacy_inventory i JOIN medicines m ON m.id=i.medicine_id WHERE i.pharmacy_id=$1 ORDER BY m.name`, [m.pharmacyId]);
    const esc = (v: any) => `"${String(v).replace(/"/g, '""')}"`;
    return ['name,strength,pack_size,mrp,price,quantity', ...rows.map((r) => [r.name, r.strength, r.pack_size, r.mrp, r.price, r.quantity].map(esc).join(','))].join('\n');
  }

  /** Rows are matched to the admin-managed catalogue; unknown medicines are reported, never auto-created. */
  async importCsv(userId: string, csv: string) {
    const m = await this.membership(userId, ['owner', 'pharmacist']);
    let records: any[];
    try { records = parse(csv, { columns: (h: string[]) => h.map((x) => x.trim().toLowerCase()), skip_empty_lines: true, trim: true, bom: true }); }
    catch { throw new BadRequestException('Could not read the CSV file'); }
    if (records.length > 2000) throw new BadRequestException('Import at most 2000 rows at a time');
    const errors: { row: number; message: string }[] = [];
    let imported = 0;
    for (const [i, r] of records.entries()) {
      const row = i + 2;
      try {
        const med = await this.db.one<any>(
          `SELECT id FROM medicines WHERE is_active AND lower(name)=lower($1) AND ($2='' OR lower(COALESCE(strength,''))=lower($2)) AND ($3='' OR lower(COALESCE(pack_size,''))=lower($3))`,
          [r.name ?? '', r.strength ?? '', r.pack_size ?? '']);
        if (!med) throw new BadRequestException(`"${r.name}" was not found in the catalogue`);
        const dto = Object.assign(new AddInventoryDto(), {
          medicineId: med.id, price: Number(r.price), mrp: r.mrp !== undefined && r.mrp !== '' ? Number(r.mrp) : Number(r.price), quantity: Number(r.quantity),
        });
        if (!Number.isFinite(dto.mrp) || dto.mrp <= 0 || !Number.isFinite(dto.price) || dto.price <= 0 || !Number.isInteger(dto.quantity) || dto.quantity < 0) throw new BadRequestException('mrp and price must be numbers above zero (price cannot exceed mrp) and quantity a whole number');
        await this.db.tx((c) => this.upsertItem(c, m.pharmacyId, dto, userId));
        imported++;
      } catch (e: any) { errors.push({ row, message: e.message ?? 'Invalid row' }); }
    }
    return { imported, errors };
  }
}
