import { agreementOkSql } from '../agreements/agreements';
import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard, CurrentUser, AdminRoles, Roles } from '../auth/auth.guard';
import { DbService } from '../db/db.service';
import { StorageService } from '../common/storage';
import { DecisionDto } from '../partner/dto';

const TRANSITIONS: Record<string, { from: string[]; to: string }> = {
  start_review: { from: ['submitted', 'additional_documents_required'], to: 'under_verification' },
  approve: { from: ['under_verification'], to: 'approved' },
  reject: { from: ['submitted', 'under_verification', 'additional_documents_required'], to: 'rejected' },
  request_documents: { from: ['submitted', 'under_verification'], to: 'additional_documents_required' },
  suspend: { from: ['approved'], to: 'suspended' },
};

@Controller('admin')
@UseGuards(AuthGuard)
@Roles('admin')
@AdminRoles('verifier')
export class AdminController {
  constructor(private readonly db: DbService, private readonly storage: StorageService) {}

  @Get('pharmacies')
  list(@Query('status') status?: string) {
    return this.db.query(
      `SELECT id, name, owner_name AS "ownerName", locality, pincode, verification_status AS "status", is_demo AS "isDemo", created_at AS "createdAt"
         FROM pharmacies WHERE ($1::text IS NULL OR verification_status::text = $1) ORDER BY created_at DESC LIMIT 100`, [status ?? null]);
  }

  @Get('pharmacies/:id')
  async detail(@CurrentUser() u: { id: string }, @Param('id', new ParseUUIDPipe()) id: string) {
    const ph = await this.db.one(
      `SELECT id, name, owner_name AS "ownerName", contact_number AS "contactNumber", contact_email AS "contactEmail", address_line AS "addressLine",
              locality, pincode, gstin, bank_ifsc AS "bankIfsc", delivery_radius_m AS "deliveryRadiusM", delivery_mode AS "deliveryMode", agreement_signed_at AS "agreementSignedAt", agreement_signed_name AS "agreementSignedName", agreement_grandfathered AS "agreementGrandfathered", opens_at::text AS "opensAt", closes_at::text AS "closesAt",
              verification_status AS "status", review_note AS "reviewNote", is_demo AS "isDemo",
              ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
         FROM pharmacies WHERE id=$1`, [id]);
    if (!ph) throw new NotFoundException();
    const [licences, pharmacists, documents] = await Promise.all([
      this.db.query(`SELECT licence_number AS "licenceNumber", valid_until::text AS "validUntil" FROM pharmacy_licences WHERE pharmacy_id=$1`, [id]),
      this.db.query(`SELECT name, registration_number AS "registrationNumber" FROM pharmacists WHERE pharmacy_id=$1`, [id]),
      this.db.query(`SELECT id, kind, original_name AS "originalName", mime, size_bytes AS "sizeBytes", storage_key FROM pharmacy_documents WHERE pharmacy_id=$1 ORDER BY created_at`, [id]),
    ]);
    const lost = await this.storage.missing(documents.map((d: any) => d.storage_key));
    return { ...ph, licences, pharmacists, documents: documents.map(({ storage_key, ...d }: any) => ({ ...d, missing: lost.has(storage_key) })) }; // bank account number is never returned
  }

  /** Streams a private document to an authenticated admin only; each access is audit-logged. */
  @Get('documents/:id/file')
  async file(@CurrentUser() u: { id: string }, @Param('id', new ParseUUIDPipe()) id: string, @Res() res: Response) {
    const doc = await this.db.one<any>(`SELECT * FROM pharmacy_documents WHERE id=$1`, [id]);
    if (!doc) throw new NotFoundException();
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'document.view','pharmacy_document',$2)`, [u.id, id]);
    const buf = await this.storage.read(doc.storage_key);
    res.set({ 'Content-Type': doc.mime, 'Content-Disposition': 'inline', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).send(buf);
  }

  @Post('pharmacies/:id/decision')
  async decide(@CurrentUser() u: { id: string }, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: DecisionDto) {
    const t = TRANSITIONS[d.decision];
    if (['reject', 'request_documents', 'suspend'].includes(d.decision) && !d.note?.trim()) throw new BadRequestException('A note is required for this decision');
    return this.db.tx(async (c) => {
      const ph = (await c.query(`SELECT verification_status FROM pharmacies WHERE id=$1 FOR UPDATE`, [id])).rows[0];
      if (!ph) throw new NotFoundException();
      if (!t.from.includes(ph.verification_status)) throw new BadRequestException(`Cannot ${d.decision} an application that is "${ph.verification_status}"`);
      if (d.decision === 'approve') {
        const lic = (await c.query(`SELECT 1 FROM pharmacy_licences WHERE pharmacy_id=$1 AND valid_until >= CURRENT_DATE`, [id])).rowCount;
        const rph = (await c.query(`SELECT 1 FROM pharmacists WHERE pharmacy_id=$1`, [id])).rowCount;
        const kinds = (await c.query(`SELECT DISTINCT kind FROM pharmacy_documents WHERE pharmacy_id=$1`, [id])).rows.map((r) => r.kind);
        const missing = ['drug_licence', 'pharmacist_registration'].filter((k) => !kinds.includes(k));
        if (!lic) throw new BadRequestException('No valid drug licence on file');
        if (!rph) throw new BadRequestException('No registered pharmacist on file');
        if (missing.length) throw new BadRequestException(`Missing documents: ${missing.join(', ')}`);
      }
      await c.query(
        `UPDATE pharmacies SET verification_status=$2::text::verification_status, review_note=$3, reviewed_by=$4, reviewed_at=now(),
                accepting_orders = CASE WHEN $2::text='approved' THEN ${agreementOkSql('pharmacies')} WHEN $2::text IN ('suspended','rejected') THEN false ELSE accepting_orders END WHERE id=$1`,
        [id, t.to, d.note?.trim() ?? null, u.id]);
      await c.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,$2,'pharmacy',$3)`, [u.id, `pharmacy.${d.decision}`, id]);
      return { id, status: t.to };
    });
  }
}
