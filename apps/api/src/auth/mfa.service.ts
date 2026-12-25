import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { DbService } from '../db/db.service';
import { decrypt, encrypt } from '../common/crypto';
import { newSecret, verifyTotp } from './totp';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const MAX_FAILS = 5;
const LOCK_MIN = 15;

@Injectable()
export class MfaService {
  constructor(private readonly db: DbService) {}

  /** 'enroll' = admin has no MFA yet, 'verify' = enrolled but this session has not passed it, 'ok'. */
  async state(userId: string, sessionVerified: boolean, isAdmin = true): Promise<'enroll' | 'verify' | 'ok' | 'off'> {
    const r = await this.db.one<any>(`SELECT enabled_at FROM admin_mfa WHERE user_id=$1`, [userId]);
    if (!r?.enabled_at) return isAdmin ? 'enroll' : 'off'; // admins must enrol; other roles may opt in
    return sessionVerified ? 'ok' : 'verify';
  }

  async isEnabled(userId: string): Promise<boolean> {
    return !!(await this.db.one<any>(`SELECT 1 AS x FROM admin_mfa WHERE user_id=$1 AND enabled_at IS NOT NULL`, [userId]));
  }

  /** Non-admin accounts may turn MFA off again with a valid code. Admins cannot. */
  async disable(userId: string, code: string) {
    await this.verify(userId, code);
    await this.db.query(`DELETE FROM admin_mfa WHERE user_id=$1`, [userId]);
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'mfa.disabled','user',$2)`, [userId, userId]);
  }

  async setup(userId: string, label: string) {
    const r = await this.db.one<any>(`SELECT enabled_at FROM admin_mfa WHERE user_id=$1`, [userId]);
    if (r?.enabled_at) throw new BadRequestException('Multi-factor authentication is already enabled');
    const secret = newSecret();
    await this.db.query(`INSERT INTO admin_mfa (user_id, secret_enc) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET secret_enc=EXCLUDED.secret_enc, failed_attempts=0, locked_until=NULL, last_step=0`, [userId, encrypt(secret)]);
    const uri = `otpauth://totp/TryMed:${encodeURIComponent(label)}?secret=${secret}&issuer=TryMed&algorithm=SHA1&digits=6&period=30`;
    return { secret, otpauthUri: uri };
  }

  private async checkCode(userId: string, code: string, allowRecovery: boolean) {
    const r = await this.db.one<any>(`SELECT * FROM admin_mfa WHERE user_id=$1`, [userId]);
    if (!r) throw new BadRequestException('Set up multi-factor authentication first');
    if (r.locked_until && new Date(r.locked_until) > new Date()) throw new ForbiddenException('Too many wrong codes. Try again in a few minutes.');
    const step = verifyTotp(decrypt(r.secret_enc), code);
    if (step !== null && step > Number(r.last_step)) {
      await this.db.query(`UPDATE admin_mfa SET last_step=$2, failed_attempts=0, locked_until=NULL WHERE user_id=$1`, [userId, step]);
      return { recovery: false };
    }
    if (allowRecovery && step === null) {
      const h = sha(code.trim().toLowerCase());
      if (r.recovery_hashes.includes(h)) {
        await this.db.query(`UPDATE admin_mfa SET recovery_hashes=array_remove(recovery_hashes,$2), failed_attempts=0, locked_until=NULL WHERE user_id=$1`, [userId, h]);
        await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'mfa.recovery_used','user',$2)`, [userId, userId]);
        return { recovery: true };
      }
    }
    const fails = r.failed_attempts + 1;
    await this.db.query(`UPDATE admin_mfa SET failed_attempts=$2::int, locked_until = CASE WHEN $2::int >= ${MAX_FAILS} THEN now() + interval '${LOCK_MIN} minutes' END WHERE user_id=$1`, [userId, fails]);
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'mfa.failed','user',$2)`, [userId, userId]);
    throw new UnauthorizedException('That code is not valid');
  }

  async enable(userId: string, code: string) {
    const r = await this.db.one<any>(`SELECT enabled_at FROM admin_mfa WHERE user_id=$1`, [userId]);
    if (!r) throw new BadRequestException('Start setup first');
    if (r.enabled_at) throw new BadRequestException('Already enabled');
    await this.checkCode(userId, code, false);
    const codes = Array.from({ length: 8 }, () => randomBytes(5).toString('hex'));
    await this.db.query(`UPDATE admin_mfa SET enabled_at=now(), recovery_hashes=$2 WHERE user_id=$1`, [userId, codes.map(sha)]);
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'mfa.enabled','user',$2)`, [userId, userId]);
    return { recoveryCodes: codes };
  }

  async verify(userId: string, code: string) {
    const r = await this.db.one<any>(`SELECT enabled_at FROM admin_mfa WHERE user_id=$1`, [userId]);
    if (!r?.enabled_at) throw new BadRequestException('Set up multi-factor authentication first');
    return this.checkCode(userId, code, true);
  }
}
