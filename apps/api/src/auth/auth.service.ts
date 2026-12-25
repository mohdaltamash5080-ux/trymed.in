import { BadRequestException, ConflictException, HttpException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomInt } from 'crypto';
import { DbService } from '../db/db.service';
import { normaliseMobile, Theme } from './dto';
import { MfaService } from './mfa.service';
import { SmsService } from './sms.service';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const OTP_TTL_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;
const REFRESH_DAYS = 30;

export interface SessionUser { id: string; role: string; fullName: string; mobile: string | null; email: string | null; mfa?: 'enroll' | 'verify' | 'ok' | 'off'; adminRole?: string; themePreference: 'system' | 'light' | 'dark' }

@Injectable()
export class AuthService {
  private readonly log = new Logger('Auth');
  constructor(private readonly db: DbService, private readonly jwt: JwtService, private readonly mfa: MfaService, private readonly sms: SmsService) {}

  private get demoMode() {
    return process.env.OTP_DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production';
  }

  async requestOtp(rawMobile: string) {
    const mobile = normaliseMobile(rawMobile);
    const recent = await this.db.one<{ n: string }>(
      `SELECT count(*) n FROM otp_challenges WHERE mobile=$1 AND created_at > now() - interval '10 minutes'`, [mobile]);
    if (Number(recent?.n) >= 3) throw new HttpException('Too many OTP requests. Try again in a few minutes.', 429);

    // Overall cap so a flood of requests cannot use up the phone's SIM or the gateway quota. Email sign-in is unaffected.
    if (!this.demoMode) {
      const cap = Number(process.env.SMS_MAX_PER_HOUR) || 60;
      const hour = await this.db.one<{ n: string }>(`SELECT count(*) n FROM otp_challenges WHERE created_at > now() - interval '1 hour'`);
      if (Number(hour?.n) >= cap) throw new HttpException('Mobile sign-in is busy right now. Please use email sign-in or try again later.', 429);
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const ins = await this.db.one<{ id: string }>(
      `INSERT INTO otp_challenges (mobile, code_hash, expires_at) VALUES ($1,$2,$3) RETURNING id`,
      [mobile, sha(`${mobile}:${code}`), new Date(Date.now() + OTP_TTL_MS)]);

    if (this.demoMode) {
      // Clearly labelled demo mode: the code is returned instead of sent. Never active in production.
      return { sent: true, demoMode: true, demoCode: code };
    }
    if (!this.sms.configured()) throw new HttpException('Mobile sign-in is not available. Please use email sign-in.', 503);
    try {
      await this.sms.sendOtp(mobile, code);
    } catch (e) {
      // A code that never reached the phone should not count against the person's limit.
      await this.db.query(`DELETE FROM otp_challenges WHERE id=$1`, [ins!.id]);
      throw new HttpException('We could not send the code right now. Please try again, or use email sign-in.', 503);
    }
    return { sent: true };
  }

  /** True only when a code can actually reach the user: demo mode, or a configured SMS gateway. */
  otpAvailable(): boolean { return this.demoMode || this.sms.configured(); }

  async verifyOtp(rawMobile: string, code: string, fullName?: string, theme: Theme = 'system', password?: string, email?: string) {
    const mobile = normaliseMobile(rawMobile);
    const ch = await this.db.one<any>(
      `SELECT * FROM otp_challenges WHERE mobile=$1 AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1`, [mobile]);
    if (!ch || ch.expires_at < new Date()) throw new UnauthorizedException('OTP expired. Request a new one.');
    if (ch.attempts >= MAX_ATTEMPTS) throw new HttpException('Too many incorrect attempts. Request a new OTP.', 429);

    if (ch.code_hash !== sha(`${mobile}:${code}`)) {
      await this.db.query(`UPDATE otp_challenges SET attempts = attempts + 1 WHERE id=$1`, [ch.id]);
      throw new UnauthorizedException('Incorrect OTP');
    }
    let user = await this.db.one<any>(`SELECT * FROM users WHERE mobile=$1 AND deleted_at IS NULL`, [mobile]);
    const name = (fullName ?? '').trim();
    if (!user && name.length < 2) {
      // New number: the code is right, but we need a name before creating the account. The code stays valid for the next step.
      return { newUser: true as const };
    }
    let hash: string | null = null; const mail = (email ?? '').trim().toLowerCase() || null;
    if (!user) {
      // Checked before the code is used up, so a mistake here can be fixed without asking for a new code.
      if (!password) throw new BadRequestException('Choose a password');
      if (mail && (await this.db.one(`SELECT 1 FROM users WHERE email=$1`, [mail]))) throw new ConflictException('That email is already used by another account');
      hash = await argon2.hash(password, { type: argon2.argon2id });
    }
    await this.db.query(`UPDATE otp_challenges SET consumed_at=now() WHERE id=$1`, [ch.id]);
    if (!user) {
      user = await this.db.one<any>(
        `INSERT INTO users (full_name, mobile, mobile_verified_at, email, password_hash, theme_preference) VALUES ($1,$2,now(),$3,$4,$5) RETURNING *`,
        [name, mobile, mail, hash, theme]);
      await this.db.query(`INSERT INTO customer_profiles (user_id) VALUES ($1)`, [user.id]);
    }
    return this.issue(user);
  }

  /** Forgot password for a customer who signed up with a mobile number: the SMS code proves the number, then the password is replaced. */
  async resetPasswordByOtp(rawMobile: string, code: string, password: string) {
    const mobile = normaliseMobile(rawMobile);
    const ch = await this.db.one<any>(`SELECT * FROM otp_challenges WHERE mobile=$1 AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1`, [mobile]);
    if (!ch || ch.expires_at < new Date()) throw new UnauthorizedException('OTP expired. Request a new one.');
    if (ch.attempts >= MAX_ATTEMPTS) throw new HttpException('Too many incorrect attempts. Request a new OTP.', 429);
    if (ch.code_hash !== sha(`${mobile}:${code}`)) {
      await this.db.query(`UPDATE otp_challenges SET attempts = attempts + 1 WHERE id=$1`, [ch.id]);
      throw new UnauthorizedException('Incorrect OTP');
    }
    const user = await this.db.one<any>(`SELECT * FROM users WHERE mobile=$1 AND deleted_at IS NULL`, [mobile]);
    if (!user || user.role !== 'customer') throw new UnauthorizedException('No customer account uses this number. Create an account instead.');
    await this.db.query(`UPDATE otp_challenges SET consumed_at=now() WHERE id=$1`, [ch.id]);
    const hash = await argon2.hash(password, { type: argon2.argon2id });
    await this.db.query(`UPDATE users SET password_hash=$2 WHERE id=$1`, [user.id, hash]);
    await this.db.query(`UPDATE refresh_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [user.id]);   // other devices sign in again
    return this.issue(user);
  }

  async register(fullName: string, email: string, password: string, theme: Theme = 'system') {
    const exists = await this.db.one(`SELECT 1 FROM users WHERE email=$1`, [email]);
    if (exists) throw new ConflictException('An account with this email already exists');
    const hash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await this.db.one<any>(
      `INSERT INTO users (full_name, email, password_hash, theme_preference) VALUES ($1,$2,$3,$4) RETURNING *`, [fullName.trim(), email, hash, theme]);
    await this.db.query(`INSERT INTO customer_profiles (user_id) VALUES ($1)`, [user.id]);
    return this.issue(user);
  }

  async setName(userId: string, fullName: string) {
    await this.db.query(`UPDATE users SET full_name=$2 WHERE id=$1 AND deleted_at IS NULL`, [userId, fullName.trim()]);
    return { fullName: fullName.trim() };
  }

  async setTheme(userId: string, theme: Theme) {
    await this.db.query(`UPDATE users SET theme_preference=$2 WHERE id=$1 AND deleted_at IS NULL`, [userId, theme]);
    return { themePreference: theme };
  }

  /** `who` is a 10-digit mobile number (optionally with +91) or an email address. */
  async login(who: string, password: string) {
    const digits = who.replace(/[\s-]/g, '').replace(/^\+?91(?=\d{10}$)/, '');
    const byMobile = /^[6-9]\d{9}$/.test(digits);
    const user = byMobile
      ? await this.db.one<any>(`SELECT * FROM users WHERE mobile=$1 AND deleted_at IS NULL`, [`+91${digits}`])
      : await this.db.one<any>(`SELECT * FROM users WHERE email=$1 AND deleted_at IS NULL`, [who.toLowerCase()]);
    // Same error for unknown email and wrong password.
    const ok = user?.password_hash ? await argon2.verify(user.password_hash, password) : false;
    if (!user || !ok) throw new UnauthorizedException('Incorrect mobile number, email or password');
    return this.issue(user);
  }

  async refresh(refreshToken?: string) {
    if (!refreshToken) throw new UnauthorizedException();
    const row = await this.db.one<any>(
      `SELECT * FROM refresh_sessions WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at > now()`, [sha(refreshToken)]);
    if (!row) throw new UnauthorizedException();
    await this.db.query(`UPDATE refresh_sessions SET revoked_at=now() WHERE id=$1`, [row.id]); // rotate
    const user = await this.db.one<any>(`SELECT * FROM users WHERE id=$1 AND deleted_at IS NULL`, [row.user_id]);
    if (!user) throw new UnauthorizedException();
    return this.issue(user, row.mfa_verified);
  }

  async logout(refreshToken?: string) {
    if (refreshToken) await this.db.query(`UPDATE refresh_sessions SET revoked_at=now() WHERE token_hash=$1`, [sha(refreshToken)]);
  }

  async forgotPassword(email: string) {
    const user = await this.db.one<any>(`SELECT id FROM users WHERE email=$1 AND deleted_at IS NULL`, [email]);
    const generic = { ok: true, message: 'If an account exists for this email, a reset link has been sent.' };
    if (!user) return generic;
    const token = randomBytes(32).toString('hex');
    await this.db.query(`INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1,$2, now() + interval '30 minutes')`, [user.id, sha(token)]);
    if (this.demoMode) return { ...generic, demoMode: true, demoResetToken: token };
    this.log.warn('Email provider not configured; reset email not sent');
    return generic;
  }

  async resetPassword(token: string, password: string) {
    const row = await this.db.one<any>(`SELECT * FROM password_resets WHERE token_hash=$1 AND used_at IS NULL AND expires_at > now()`, [sha(token)]);
    if (!row) throw new BadRequestException('Reset link is invalid or has expired');
    const hash = await argon2.hash(password, { type: argon2.argon2id });
    await this.db.query(`UPDATE users SET password_hash=$1 WHERE id=$2`, [hash, row.user_id]);
    await this.db.query(`UPDATE password_resets SET used_at=now() WHERE id=$1`, [row.id]);
    await this.db.query(`UPDATE refresh_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [row.user_id]);
  }

  /** Account deletion: remove personal data, keep an anonymised row so future order records stay consistent. */
  async deleteAccount(userId: string) {
    // Staff accounts run a shop, a delivery round or the whole platform; wiping one by a stray click locks people out. They are removed by an administrator instead.
    const who = await this.db.one<any>(`SELECT role FROM users WHERE id=$1 AND deleted_at IS NULL`, [userId]);
    if (who && who.role !== 'customer') throw new BadRequestException('Admin, pharmacy and delivery accounts cannot be deleted here. Ask a TryMed administrator to close it.');
    await this.db.query(`DELETE FROM addresses WHERE user_id=$1`, [userId]);
    await this.db.query(`DELETE FROM patient_profiles WHERE user_id=$1`, [userId]);
    await this.db.query(`UPDATE refresh_sessions SET revoked_at=now() WHERE user_id=$1`, [userId]);
    await this.db.query(
      `UPDATE users SET full_name='Deleted user', mobile=NULL, email='deleted-'||id::text||'@deleted.invalid', password_hash=NULL, google_sub=NULL, deleted_at=now() WHERE id=$1`, [userId]);
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1::uuid,'account.delete','user',$1::text)`, [userId]);
  }

  async me(userId: string, mfaVerified = false): Promise<SessionUser> {
    const u = await this.db.one<any>(`SELECT * FROM users WHERE id=$1 AND deleted_at IS NULL`, [userId]);
    if (!u) throw new UnauthorizedException();
    return this.toSession(u, await this.mfaStateFor(u, mfaVerified));
  }

  /** Replaces the current session after a successful MFA step, so the new tokens carry mfa=true. */
  async upgradeSession(userId: string, oldRefreshToken?: string) {
    if (oldRefreshToken) await this.db.query(`UPDATE refresh_sessions SET revoked_at=now() WHERE token_hash=$1 AND user_id=$2`, [sha(oldRefreshToken), userId]);
    const u = await this.db.one<any>(`SELECT * FROM users WHERE id=$1 AND deleted_at IS NULL`, [userId]);
    if (!u) throw new UnauthorizedException();
    return this.issue(u, true);
  }

  private async mfaStateFor(u: any, verified: boolean) { return u.role === 'customer' ? undefined : this.mfa.state(u.id, verified, u.role === 'admin'); }

  private toSession(u: any, mfa?: 'enroll' | 'verify' | 'ok' | 'off'): SessionUser {
    return { id: u.id, role: u.role, fullName: u.full_name, mobile: u.mobile, email: u.email, themePreference: u.theme_preference ?? 'system', ...(mfa ? { mfa } : {}), ...(u.admin_role ? { adminRole: u.admin_role } : {}) };
  }

  async issue(user: any, mfaVerified = false) {
    const mr = user.role !== 'admin' && user.role !== 'customer' && (await this.mfa.isEnabled(user.id)); // this account has MFA on, so the session must pass it
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role, mfa: mfaVerified, ar: user.admin_role ?? undefined, mr: mr || undefined }, { expiresIn: '15m' });
    const refreshToken = randomBytes(48).toString('hex');
    await this.db.query(
      `INSERT INTO refresh_sessions (user_id, token_hash, expires_at, mfa_verified) VALUES ($1,$2,$3,$4)`,
      [user.id, sha(refreshToken), new Date(Date.now() + REFRESH_DAYS * 86400_000), mfaVerified]);
    return { user: this.toSession(user, await this.mfaStateFor(user, mfaVerified)), accessToken, refreshToken };
  }
}
