import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { AdminRoles, AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { DbService } from '../db/db.service';
import { searchTokens, tokenConditions } from '../common/search';

const MAX_PER_CHANGE = 5000;

class FilterDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsString() @MaxLength(100) manufacturer?: string;
  @IsOptional() @Matches(/^[a-z0-9-]+$/) categorySlug?: string;
  /** Exact ingredient text, e.g. "Paracetamol (500mg)". Combination products never match a single-ingredient text. */
  @IsOptional() @IsString() @MaxLength(200) composition?: string;
  /** The pack must contain this word, e.g. "tablet" or "syrup". */
  @IsOptional() @IsString() @MaxLength(30) form?: string;
}
class PreviewDto extends FilterDto {
  @IsBoolean() requiresPrescription: boolean;           // the value to set
}
class ApplyDto extends PreviewDto {
  @IsInt() @Min(1) expectedCount: number;               // what the preview showed; the change is refused if it no longer matches
  @IsString() @MinLength(10) @MaxLength(300) note: string;   // why: who confirmed the classification
  @IsIn(['CHANGE']) confirm: string;
}
type U = { id: string };

/**
 * Change "needs a prescription" for many medicines at once, for example to mark ordinary over-the-counter products.
 * Making medicines over-the-counter loosens a legal safeguard, so that direction is for super administrators only and needs a written reason;
 * making them prescription-only is open to verifiers. Restricted medicines are never touched. Each change can be undone.
 */
@Controller('admin/catalogue/bulk') @UseGuards(AuthGuard) @Roles('admin') @AdminRoles('verifier')
export class AdminBulkController {
  constructor(private readonly db: DbService) {}

  /** The medicines a change would alter: active, not restricted, and not already at the target value. */
  private select(f: FilterDto, target: boolean) {
    const tokens = searchTokens(f.q ?? ''); const params: any[] = [!target]; const where = [`m.is_active`, `NOT m.is_restricted`, `m.requires_prescription = $1`];
    const t = tokenConditions(tokens, params.length + 1); params.push(...t.params); if (tokens.length) where.push(t.sql);
    if (f.manufacturer?.trim()) { params.push(`%${f.manufacturer.trim().toLowerCase().replace(/[%_\\]/g, ' ')}%`); where.push(`lower(coalesce(m.manufacturer,'')) LIKE $${params.length}`); }
    if (f.categorySlug) { params.push(f.categorySlug); where.push(`m.category_id = (SELECT id FROM medicine_categories WHERE slug=$${params.length})`); }
    if (f.composition?.trim()) { params.push(f.composition.trim().toLowerCase()); where.push(`lower(coalesce(m.composition,'')) = $${params.length}`); }
    if (f.form?.trim()) { params.push(`%${f.form.trim().toLowerCase().replace(/[%_\\]/g, ' ')}%`); where.push(`lower(coalesce(m.pack_size,'')) LIKE $${params.length}`); }
    if (!tokens.length && !f.manufacturer?.trim() && !f.categorySlug && !f.composition?.trim()) throw new BadRequestException('Add a search word, a manufacturer, a category or an exact composition, so the change cannot cover the whole catalogue by accident.');
    return { where: where.join(' AND '), params };
  }

  @Post('preview') @HttpCode(200) async preview(@Body() d: PreviewDto) {
    const s = this.select(d, d.requiresPrescription);
    const total = (await this.db.one<any>(`SELECT count(*)::int n FROM medicines m WHERE ${s.where}`, s.params)).n;
    const sample = await this.db.query(`SELECT m.name, m.strength, m.manufacturer FROM medicines m WHERE ${s.where} ORDER BY m.name LIMIT 25`, s.params);
    return { count: total, sample, tooMany: total > MAX_PER_CHANGE, max: MAX_PER_CHANGE, needsSuperAdmin: d.requiresPrescription === false };
  }

  @Post('apply') @HttpCode(200) async apply(@CurrentUser() u: U & { adminRole?: string }, @Body() d: ApplyDto) {
    if (d.requiresPrescription === false && u.adminRole !== 'super_admin') throw new BadRequestException('Only a super administrator can mark medicines as not needing a prescription.');
    const s = this.select(d, d.requiresPrescription);
    return this.db.tx(async (c) => {
      const rows = (await c.query(`SELECT m.id, m.requires_prescription AS rx FROM medicines m WHERE ${s.where} FOR UPDATE OF m`, s.params)).rows;
      if (rows.length !== d.expectedCount) throw new ConflictException(`The number of matching medicines changed from ${d.expectedCount} to ${rows.length}. Run the preview again.`);
      if (rows.length > MAX_PER_CHANGE) throw new BadRequestException(`That is more than ${MAX_PER_CHANGE} medicines. Narrow the filter.`);
      if (!rows.length) throw new BadRequestException('No medicines match.');
      const ids = rows.map((r: any) => r.id); const prev = rows.map((r: any) => r.rx);
      await c.query(`UPDATE medicines SET requires_prescription=$2, updated_at=now() WHERE id = ANY($1::uuid[])`, [ids, d.requiresPrescription]);
      const ch = (await c.query(`INSERT INTO catalogue_bulk_changes (actor_user_id, filter, requires_prescription, note, medicine_ids, previous) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [u.id, JSON.stringify({ q: d.q ?? null, manufacturer: d.manufacturer ?? null, categorySlug: d.categorySlug ?? null }), d.requiresPrescription, d.note.trim(), ids, prev])).rows[0];
      await c.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,$2,'catalogue_bulk_change',$3)`, [u.id, d.requiresPrescription ? 'catalogue.bulk_rx' : 'catalogue.bulk_otc', String(ch.id)]);
      return { id: Number(ch.id), changed: ids.length };
    });
  }

  @Get('history') history() {
    return this.db.query(`SELECT b.id::int, b.created_at AS "createdAt", u.full_name AS "by", b.filter, b.requires_prescription AS "requiresPrescription", b.note, cardinality(b.medicine_ids) AS count, b.undone_at AS "undoneAt"
      FROM catalogue_bulk_changes b JOIN users u ON u.id=b.actor_user_id ORDER BY b.id DESC LIMIT 30`);
  }

  /** Puts every medicine in that change back to its earlier value, unless it was changed again since (those are left alone and counted). */
  @Post(':id/undo') @HttpCode(200) async undo(@CurrentUser() u: U & { adminRole?: string }, @Param('id', ParseIntPipe) id: number) {
    return this.db.tx(async (c) => {
      const b = (await c.query(`SELECT * FROM catalogue_bulk_changes WHERE id=$1 FOR UPDATE`, [id])).rows[0];
      if (!b) throw new NotFoundException();
      if (b.undone_at) throw new ConflictException('This change was already undone.');
      // Going back to "no prescription needed" loosens the safeguard again, so it needs the same role as the original.
      if (b.previous.some((p: boolean) => p === false) && u.adminRole !== 'super_admin') throw new BadRequestException('Only a super administrator can undo this change.');
      let restored = 0;
      for (const val of [true, false]) {
        const ids = b.medicine_ids.filter((_: string, i: number) => b.previous[i] === val);
        if (!ids.length) continue;
        const r = await c.query(`UPDATE medicines SET requires_prescription=$2, updated_at=now() WHERE id = ANY($1::uuid[]) AND requires_prescription = $3 AND NOT is_restricted`, [ids, val, b.requires_prescription]);
        restored += r.rowCount ?? 0;
      }
      await c.query(`UPDATE catalogue_bulk_changes SET undone_at=now(), undone_by=$2 WHERE id=$1`, [id, u.id]);
      await c.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'catalogue.bulk_undo','catalogue_bulk_change',$2)`, [u.id, String(id)]);
      return { restored, skipped: b.medicine_ids.length - restored };
    });
  }
}
