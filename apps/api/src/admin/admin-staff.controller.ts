import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import * as argon2 from 'argon2';
import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { DbService } from '../db/db.service';

const ROLES = ['super_admin', 'verifier', 'finance', 'support'];
class CreateStaffDto { @IsString() @MinLength(2) @MaxLength(120) fullName: string; @IsEmail() email: string; @IsString() @MinLength(12) @MaxLength(128) password: string; @IsIn(ROLES) adminRole: string; }
class UserMfaDto { @IsEmail() email: string; }
class RoleDto { @IsIn(ROLES) adminRole: string; }
type U = { id: string };

/** Administrator accounts are managed by super admins only (no AdminRoles metadata means super_admin only). */
@Controller('admin/staff') @UseGuards(AuthGuard) @Roles('admin')
export class AdminStaffController {
  constructor(private readonly db: DbService) {}
  private audit(actor: string, action: string, target: string) { return this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,$2,'admin_user',$3)`, [actor, action, target]); }
  private async other(actor: string, id: string) {
    if (id === actor) throw new BadRequestException('You cannot do this to your own account');
    const u = await this.db.one<any>(`SELECT id FROM users WHERE id=$1 AND role='admin' AND deleted_at IS NULL`, [id]);
    if (!u) throw new NotFoundException();
  }

  /** For a pharmacy or delivery user who lost their authenticator: removes their MFA and signs them out everywhere. */
  @Post('reset-user-mfa') @HttpCode(200) async resetUserMfa(@CurrentUser() a: U, @Body() d: UserMfaDto) {
    const u = await this.db.one<any>(`SELECT id FROM users WHERE lower(email)=lower($1) AND role IN ('pharmacy_owner','pharmacist','pharmacy_staff','delivery_partner') AND deleted_at IS NULL`, [d.email]);
    if (!u) throw new NotFoundException('No pharmacy or delivery account with that email');
    await this.db.query(`DELETE FROM admin_mfa WHERE user_id=$1`, [u.id]);
    await this.db.query(`UPDATE refresh_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [u.id]);
    await this.audit(a.id, 'user.reset_mfa', u.id);
    return { ok: true };
  }

  @Get() list() {
    return this.db.query(`SELECT u.id, u.full_name AS "fullName", u.email, u.admin_role AS "adminRole", u.is_demo AS "isDemo", u.created_at AS "createdAt", (m.enabled_at IS NOT NULL) AS "mfaEnabled"
      FROM users u LEFT JOIN admin_mfa m ON m.user_id=u.id WHERE u.role='admin' AND u.deleted_at IS NULL ORDER BY u.created_at`);
  }

  /** The new admin must enrol an authenticator at first sign-in; they can change the initial password via "forgot password". */
  @Post() async create(@CurrentUser() a: U, @Body() d: CreateStaffDto) {
    const email = d.email.toLowerCase();
    if (await this.db.one(`SELECT 1 FROM users WHERE email=$1`, [email])) throw new ConflictException('That email is already registered');
    const r = await this.db.one<any>(`INSERT INTO users (email, full_name, role, admin_role, password_hash) VALUES ($1,$2,'admin',$3,$4) RETURNING id`, [email, d.fullName.trim(), d.adminRole, await argon2.hash(d.password, { type: argon2.argon2id })]);
    await this.audit(a.id, `admin_staff.create.${d.adminRole}`, r.id);
    return { id: r.id };
  }

  @Put(':id/role') async role(@CurrentUser() a: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: RoleDto) {
    await this.other(a.id, id);
    await this.db.query(`UPDATE users SET admin_role=$2 WHERE id=$1`, [id, d.adminRole]);
    await this.db.query(`UPDATE refresh_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [id]); // new role applies at next sign-in
    await this.audit(a.id, `admin_staff.role.${d.adminRole}`, id);
    return { ok: true };
  }

  /** For an admin who lost their authenticator and recovery codes: they must enrol again at next sign-in. */
  @Post(':id/reset-mfa') @HttpCode(200) async resetMfa(@CurrentUser() a: U, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.other(a.id, id);
    await this.db.query(`DELETE FROM admin_mfa WHERE user_id=$1`, [id]);
    await this.db.query(`UPDATE refresh_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [id]);
    await this.audit(a.id, 'admin_staff.reset_mfa', id);
    return { ok: true };
  }

  @Post(':id/deactivate') @HttpCode(200) async deactivate(@CurrentUser() a: U, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.other(a.id, id);
    await this.db.query(`UPDATE users SET deleted_at=now() WHERE id=$1`, [id]);
    await this.db.query(`UPDATE refresh_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [id]);
    await this.audit(a.id, 'admin_staff.deactivate', id);
    return { ok: true };
  }
}
