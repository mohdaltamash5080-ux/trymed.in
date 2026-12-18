import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { AdminRoles, AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { DbService } from '../db/db.service';

const opt = () => IsOptional();
class MedicineDto {
  @IsString() @MinLength(2) @MaxLength(150) name: string;
  @opt() @IsString() @MaxLength(100) brand?: string; @opt() @IsString() @MaxLength(150) genericName?: string; @opt() @IsString() @MaxLength(150) manufacturer?: string;
  @opt() @IsString() @MaxLength(300) composition?: string; @opt() @IsString() @MaxLength(60) strength?: string; @opt() @IsString() @MaxLength(80) packSize?: string; @opt() @IsString() @MaxLength(200) storage?: string;
  @Matches(/^[a-z0-9-]+$/) categorySlug: string;
  @IsBoolean() requiresPrescription: boolean; @IsBoolean() isRestricted: boolean; @IsBoolean() requiresColdChain: boolean;
}
type U = { id: string };
const clean = (v?: string) => (v?.trim() ? v.trim() : null);

/** Catalogue edits are made by verifiers (and super admins). Safety flags can only be tightened without a second look: see rules below. */
@Controller('admin/catalogue') @UseGuards(AuthGuard) @Roles('admin') @AdminRoles('verifier')
export class AdminCatalogueController {
  constructor(private readonly db: DbService) {}
  private audit(actor: string, action: string, id: string) { return this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,$2,'medicine',$3)`, [actor, action, id]); }

  @Get('categories') categories() { return this.db.query(`SELECT slug, name FROM medicine_categories ORDER BY sort_order, name`); }

  @Get() list(@Query('q') q = '', @Query('inactive') inactive?: string) {
    return this.db.query(`SELECT m.id, m.name, m.brand, m.generic_name AS "genericName", m.manufacturer, m.composition, m.strength, m.pack_size AS "packSize", m.storage, c.slug AS "categorySlug", c.name AS "categoryName",
        m.requires_prescription AS "requiresPrescription", m.is_restricted AS "isRestricted", m.requires_cold_chain AS "requiresColdChain", m.is_active AS "isActive", m.is_demo AS "isDemo", m.listing_status AS "listingStatus", m.listing_note AS "listingNote",
        (SELECT p.name FROM pharmacies p WHERE p.id=m.added_by_pharmacy_id) AS "addedBy", (m.image_url IS NOT NULL) AS "hasPhoto",
        (SELECT count(*)::int FROM pharmacy_inventory i WHERE i.medicine_id=m.id) AS "pharmacyCount"
      FROM medicines m LEFT JOIN medicine_categories c ON c.id=m.category_id
      WHERE ($1 = '' OR m.name ILIKE '%'||$1||'%' OR m.generic_name ILIKE '%'||$1||'%') AND ($2::boolean OR m.is_active OR m.listing_status='pending') ORDER BY (m.listing_status='pending') DESC, m.name LIMIT 100`, [q.slice(0, 80), inactive === 'true']);
  }

  private async values(d: MedicineDto) {
    // A restricted drug is by definition prescription-only: never allow the combination restricted + over-the-counter.
    if (d.isRestricted && !d.requiresPrescription) throw new BadRequestException('A restricted medicine must also require a prescription');
    const cat = await this.db.one<any>(`SELECT id FROM medicine_categories WHERE slug=$1`, [d.categorySlug]);
    if (!cat) throw new BadRequestException('Unknown category');
    return [cat.id, d.name.trim(), clean(d.brand), clean(d.genericName), clean(d.manufacturer), clean(d.composition), clean(d.strength), clean(d.packSize), clean(d.storage), d.requiresPrescription, d.isRestricted, d.requiresColdChain];
  }

  @Post() async create(@CurrentUser() u: U, @Body() d: MedicineDto) {
    const v = await this.values(d);
    try {
      const r = await this.db.one<any>(`INSERT INTO medicines (category_id, name, brand, generic_name, manufacturer, composition, strength, pack_size, storage, requires_prescription, is_restricted, requires_cold_chain) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`, v);
      await this.audit(u.id, 'catalogue.create', r.id); return { id: r.id };
    } catch (e: any) { if (e.code === '23505') throw new ConflictException('A medicine with the same name, brand, strength and pack size already exists'); throw e; }
  }

  /** Approve or reject a medicine a pharmacy proposed. Edit the safety flags first if they are wrong: it is saved as prescription-only. */
  @Post(':id/review') @HttpCode(200) async review(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() b: { decision: string; note?: string }) {
    if (b?.decision !== 'approve' && b?.decision !== 'reject') throw new BadRequestException('Choose approve or reject');
    if (b.decision === 'reject' && !b.note?.trim()) throw new BadRequestException('Give the pharmacy a reason');
    const r = await this.db.one<any>(`UPDATE medicines SET listing_status=$2, is_active=$3, listing_note=$4, updated_at=now() WHERE id=$1 AND listing_status='pending' RETURNING id`,
      [id, b.decision === 'approve' ? 'approved' : 'rejected', b.decision === 'approve', b.decision === 'reject' ? b.note!.trim().slice(0, 200) : null]);
    if (!r) throw new NotFoundException('This medicine is not waiting for review');
    await this.audit(u.id, `catalogue.${b.decision}`, id); return { ok: true };
  }

  @Put(':id') async update(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: MedicineDto) {
    const v = await this.values(d);
    try {
      const r = await this.db.one(`UPDATE medicines SET category_id=$2, name=$3, brand=$4, generic_name=$5, manufacturer=$6, composition=$7, strength=$8, pack_size=$9, storage=$10, requires_prescription=$11, is_restricted=$12, requires_cold_chain=$13, updated_at=now() WHERE id=$1 RETURNING id`, [id, ...v]);
      if (!r) throw new NotFoundException();
    } catch (e: any) { if (e.code === '23505') throw new ConflictException('A medicine with the same name, brand, strength and pack size already exists'); throw e; }
    await this.audit(u.id, 'catalogue.update', id); return { ok: true };
  }

  /** Withdrawn medicines disappear from search and cannot be ordered or listed; existing orders keep their history. */
  @Post(':id/active') @HttpCode(200) async active(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() b: { active: boolean }) {
    const r = await this.db.one(`UPDATE medicines SET is_active=$2, updated_at=now() WHERE id=$1 AND listing_status='approved' RETURNING id`, [id, b?.active === true]);
    if (!r) throw new NotFoundException();
    await this.audit(u.id, b?.active === true ? 'catalogue.activate' : 'catalogue.deactivate', id); return { ok: true };
  }
}
