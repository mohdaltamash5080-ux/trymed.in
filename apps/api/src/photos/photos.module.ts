import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { AdminRoles, AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { DbService } from '../db/db.service';

export const MAX_PHOTO_BYTES = 200 * 1024;
type U = { id: string };

/** The real type comes from the file's first bytes, never from the name or the browser's claim. */
export function sniffImage(b: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

class DecisionDto { @IsIn(['approve', 'reject']) decision: string; @IsOptional() @IsString() @MaxLength(200) note?: string; }

/**
 * Product photos. A pharmacy uploads a photo of a product it stocks; it is stored in the database (so it survives redeploys),
 * stays private until a TryMed verifier approves it, and only then becomes the product's picture for everyone.
 */
@Injectable()
export class PhotosService {
  constructor(private readonly db: DbService) {}

  private async pharmacyOf(userId: string) {
    const m = await this.db.one<any>(`SELECT s.pharmacy_id FROM pharmacy_staff s JOIN pharmacies p ON p.id=s.pharmacy_id WHERE s.user_id=$1 AND s.staff_role IN ('owner','pharmacist') AND p.verification_status='approved' LIMIT 1`, [userId]);
    if (!m) throw new ForbiddenException('You do not have access to an approved pharmacy');
    return m.pharmacy_id as string;
  }

  async upload(userId: string, inventoryId: string, file?: { buffer: Buffer; size: number }) {
    const pharmacyId = await this.pharmacyOf(userId);
    if (!file?.buffer?.length) throw new BadRequestException('Choose a photo to upload');
    if (file.size > MAX_PHOTO_BYTES) throw new BadRequestException('The photo is too large. Use one under 200 KB.');
    const mime = sniffImage(file.buffer);
    if (!mime) throw new BadRequestException('Only JPG, PNG or WebP photos are accepted');
    // Catalogue photos belong to TryMed admins. A pharmacy may add a photo only to a medicine it added itself.
    const inv = await this.db.one<any>(`SELECT i.medicine_id, (m.added_by_pharmacy_id = i.pharmacy_id) AS own FROM pharmacy_inventory i JOIN medicines m ON m.id=i.medicine_id WHERE i.id=$1 AND i.pharmacy_id=$2`, [inventoryId, pharmacyId]);
    if (!inv) throw new NotFoundException();
    if (!inv.own) throw new ForbiddenException('Photos for catalogue medicines are added by TryMed. You can add photos for medicines you added yourself.');
    // One photo per pharmacy per product; a new upload replaces it and goes back to review.
    const r = await this.db.one<any>(
      `INSERT INTO medicine_images (medicine_id, pharmacy_id, uploaded_by, mime, data) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (medicine_id, pharmacy_id) DO UPDATE SET uploaded_by=EXCLUDED.uploaded_by, mime=EXCLUDED.mime, data=EXCLUDED.data, status='pending', reject_reason=NULL, reviewed_by=NULL, reviewed_at=NULL, created_at=now()
       RETURNING id`, [inv.medicine_id, pharmacyId, userId, mime, file.buffer]);
    await this.syncProduct(inv.medicine_id); // a replaced approved photo must stop showing until it is approved again
    return { id: r.id, status: 'pending' };
  }

  /** An admin sets the catalogue photo. It is approved on upload and replaces any earlier admin photo. */
  async adminUpload(adminId: string, medicineId: string, file?: { buffer: Buffer; size: number }) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a photo to upload');
    if (file.size > MAX_PHOTO_BYTES) throw new BadRequestException('The photo is too large. Use one under 200 KB.');
    const mime = sniffImage(file.buffer);
    if (!mime) throw new BadRequestException('Only JPG, PNG or WebP photos are accepted');
    const med = await this.db.one<any>(`SELECT 1 FROM medicines WHERE id=$1`, [medicineId]);
    if (!med) throw new NotFoundException();
    const r = await this.db.one<any>(
      `INSERT INTO medicine_images (medicine_id, pharmacy_id, uploaded_by, mime, data, status, reviewed_by, reviewed_at) VALUES ($1,NULL,$2,$3,$4,'approved',$2,now())
       ON CONFLICT (medicine_id) WHERE pharmacy_id IS NULL DO UPDATE SET uploaded_by=EXCLUDED.uploaded_by, mime=EXCLUDED.mime, data=EXCLUDED.data, status='approved', reject_reason=NULL, reviewed_by=EXCLUDED.reviewed_by, reviewed_at=now(), created_at=now()
       RETURNING id`, [medicineId, adminId, mime, file.buffer]);
    await this.syncProduct(medicineId);
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'catalogue.photo','medicine',$2)`, [adminId, medicineId]);
    return { id: r.id, status: 'approved' };
  }

  /** Points the product at its newest approved photo, or clears it if none is left. */
  private async syncProduct(medicineId: string) {
    const a = await this.db.one<any>(`SELECT id FROM medicine_images WHERE medicine_id=$1 AND status='approved' ORDER BY reviewed_at DESC LIMIT 1`, [medicineId]);
    await this.db.query(`UPDATE medicines SET image_url=$2 WHERE id=$1`, [medicineId, a ? `/api/medicines/${medicineId}/image?v=${a.id.slice(0, 8)}` : null]);
  }

  pending() {
    return this.db.query(`SELECT i.id, i.medicine_id AS "medicineId", m.name, m.strength, m.pack_size AS "packSize", p.name AS "pharmacyName", i.created_at AS "createdAt", octet_length(i.data) AS bytes
      FROM medicine_images i JOIN medicines m ON m.id=i.medicine_id JOIN pharmacies p ON p.id=i.pharmacy_id WHERE i.status='pending' ORDER BY i.created_at LIMIT 100`);
  }

  async raw(id: string) { const r = await this.db.one<any>(`SELECT mime, data FROM medicine_images WHERE id=$1`, [id]); if (!r) throw new NotFoundException(); return r; }

  async approvedFor(medicineId: string) {
    const r = await this.db.one<any>(`SELECT mime, data FROM medicine_images WHERE medicine_id=$1 AND status='approved' ORDER BY reviewed_at DESC LIMIT 1`, [medicineId]);
    if (!r) throw new NotFoundException(); return r;
  }

  async decide(adminId: string, id: string, d: DecisionDto) {
    if (d.decision === 'reject' && !d.note?.trim()) throw new BadRequestException('Give the pharmacy a reason');
    const r = await this.db.one<any>(`UPDATE medicine_images SET status=$2, reject_reason=$3, reviewed_by=$4, reviewed_at=now() WHERE id=$1 AND status='pending' RETURNING medicine_id`,
      [id, d.decision === 'approve' ? 'approved' : 'rejected', d.decision === 'reject' ? d.note!.trim() : null, adminId]);
    if (!r) throw new NotFoundException('This photo was already reviewed');
    await this.syncProduct(r.medicine_id);
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,$2,'medicine_image',$3)`, [adminId, `photo_${d.decision}`, id]);
    return { ok: true };
  }

  /** The pharmacy's own photo status per inventory row, for the inventory screen. */
  statuses(pharmacyId: string) {
    return this.db.query(`SELECT i.id AS "inventoryId", mi.status, mi.reject_reason AS "reason" FROM pharmacy_inventory i JOIN medicine_images mi ON mi.medicine_id=i.medicine_id AND mi.pharmacy_id=i.pharmacy_id WHERE i.pharmacy_id=$1`, [pharmacyId]);
  }
  async myStatuses(userId: string) { return this.statuses(await this.pharmacyOf(userId)); }
}

const send = (res: Response, img: { mime: string; data: Buffer }, cache: string) => {
  res.setHeader('Content-Type', img.mime); res.setHeader('Cache-Control', cache); res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'"); res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  return new StreamableFile(img.data);
};

@Controller()
export class PhotosController {
  constructor(private readonly svc: PhotosService) {}

  @Post('partner/inventory/:id/photo') @UseGuards(AuthGuard) @Throttle({ default: { limit: 60, ttl: 3600_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PHOTO_BYTES + 1, files: 1 } }))
  upload(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @UploadedFile() file?: { buffer: Buffer; size: number }) { return this.svc.upload(u.id, id, file); }

  @Post('admin/catalogue/:id/photo') @UseGuards(AuthGuard) @Roles('admin') @AdminRoles('verifier') @Throttle({ default: { limit: 200, ttl: 3600_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PHOTO_BYTES + 1, files: 1 } }))
  adminUpload(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @UploadedFile() file?: { buffer: Buffer; size: number }) { return this.svc.adminUpload(u.id, id, file); }

  @Get('partner/photos') @UseGuards(AuthGuard) mine(@CurrentUser() u: U) { return this.svc.myStatuses(u.id); }

  /** Public: only approved photos are ever served here. */
  @Get('medicines/:id/image') async approved(@Param('id', new ParseUUIDPipe()) id: string, @Res({ passthrough: true }) res: Response) { return send(res, await this.svc.approvedFor(id), 'public, max-age=86400'); }

  @Get('admin/photos') @UseGuards(AuthGuard) @Roles('admin') @AdminRoles('verifier') pending() { return this.svc.pending(); }
  @Get('admin/photos/:id/image') @UseGuards(AuthGuard) @Roles('admin') @AdminRoles('verifier') async raw(@Param('id', new ParseUUIDPipe()) id: string, @Res({ passthrough: true }) res: Response) { return send(res, await this.svc.raw(id), 'private, no-store'); }
  @Post('admin/photos/:id/decision') @HttpCode(200) @UseGuards(AuthGuard) @Roles('admin') @AdminRoles('verifier')
  decide(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: DecisionDto) { return this.svc.decide(u.id, id, d); }
}

@Module({ controllers: [PhotosController], providers: [PhotosService] })
export class PhotosModule {}
