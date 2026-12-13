import { HttpException, Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomInt } from 'crypto';
import { DbService } from '../db/db.service';
import { Theme } from './dto';
import { AuthService } from './auth.service';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;

/**
 * Sign-in with a code sent to the person's email, using MojoAuth (it sends the email and checks the code).
 * Needs MOJOAUTH_API_KEY. Demo mode (never in production) skips MojoAuth and returns the code instead, like the mobile demo.
 * Administrators are not allowed to use it: they sign in with a password and an authenticator code.
 */
@Injectable()
export class EmailOtpService {
  private readonly log = new Logger('EmailOtp');
  constructor(private readonly db: DbService, private readonly auth: AuthService) {}

  private get demoMode() { return process.env.OTP_DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production'; }
  private get base() { return (process.env.MOJOAUTH_BASE_URL || 'https://api.mojoauth.com').replace(/\/$/, ''); }
  available(): boolean { return this.demoMode || !!process.env.MOJOAUTH_API_KEY; }

  private async call(path: string, init: { json?: object; form?: Record<string, string> }) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10_000);
    try {
      const headers: Record<string, string> = { 'x-api-key': process.env.MOJOAUTH_API_KEY! };
      let body: string;
      if (init.json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(init.json); }
      else { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(init.form).toString(); }
      const res = await fetch(`${this.base}${path}`, { method: 'POST', headers, body, signal: ctl.signal });
      const data: any = await res.json().catch(() => ({}));
      return { status: res.status, data };
    } catch (e: any) {
      this.log.error(`MojoAuth call failed: ${e?.name === 'AbortError' ? 'timed out' : e?.message}`);
      throw new ServiceUnavailableException('We could not send the code right now. Please try again, or use another way to sign in.');
    } finally { clearTimeout(t); }
  }

  async request(rawEmail: string) {
    const email = rawEmail.trim().toLowerCase();
    if (!this.available()) throw new ServiceUnavailableException('Email codes are not available yet. Please sign in with your password.');
    const recent = await this.db.one<{ n: string }>(`SELECT count(*) n FROM email_otp_challenges WHERE email=$1 AND created_at > now() - interval '10 minutes'`, [email]);
    if (Number(recent?.n) >= 3) throw new HttpException('Too many codes requested. Try again in a few minutes.', 429);
    if (!this.demoMode) {
      const cap = Number(process.env.EMAIL_OTP_MAX_PER_HOUR) || 100; // protects the MojoAuth quota from floods
      const hour = await this.db.one<{ n: string }>(`SELECT count(*) n FROM email_otp_challenges WHERE created_at > now() - interval '1 hour'`);
      if (Number(hour?.n) >= cap) throw new HttpException('Email sign-in is busy right now. Please try again later or use your password.', 429);
    }
    if (this.demoMode) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      await this.db.query(`INSERT INTO email_otp_challenges (email, code_hash, expires_at) VALUES ($1,$2,$3)`, [email, sha(`${email}:${code}`), new Date(Date.now() + TTL_MS)]);
      return { sent: true, demoMode: true, demoCode: code };
    }
    const r = await this.call('/users/emailotp', { json: { email } });
    if (r.status >= 400 || !r.data?.state_id) {
      this.log.error(`MojoAuth refused the send request (status ${r.status})`);
      throw new ServiceUnavailableException('We could not send the code right now. Please try again, or use your password.');
    }
    await this.db.query(`INSERT INTO email_otp_challenges (email, state_id, expires_at) VALUES ($1,$2,$3)`, [email, String(r.data.state_id), new Date(Date.now() + TTL_MS)]);
    return { sent: true }; // same answer whether or not the email has an account
  }

  /** Checks the code (or, for a new account, the ticket plus a name) and opens a session. */
  async verify(rawEmail: string, code: string | undefined, fullName?: string, theme: Theme = 'system', ticket?: string) {
    const email = rawEmail.trim().toLowerCase();
    const ch = await this.db.one<any>(`SELECT * FROM email_otp_challenges WHERE email=$1 AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1`, [email]);
    if (!ch || ch.expires_at < new Date()) throw new UnauthorizedException('The code expired. Request a new one.');
    if (ch.attempts >= MAX_ATTEMPTS) throw new HttpException('Too many incorrect attempts. Request a new code.', 429);

    if (ticket) {
      // Second step for a new account: no code, but the ticket that only the person who entered the right code received.
      if (!ch.verified_at || !ch.ticket_hash || ch.ticket_hash !== sha(ticket)) { await this.bump(ch.id); throw new UnauthorizedException('Please enter the code again.'); }
    } else {
      if (!code) throw new UnauthorizedException('Enter the code.');
      if (!(await this.codeIsRight(ch, email, code))) { await this.bump(ch.id); throw new UnauthorizedException('Incorrect code'); }
    }

    let user = await this.db.one<any>(`SELECT * FROM users WHERE email=$1 AND deleted_at IS NULL`, [email]);
    if (user?.role === 'admin') throw new UnauthorizedException('Administrator accounts sign in with a password.');
    const name = (fullName ?? '').trim();
    if (!user && name.length < 2) {
      // New email: the code is right, but a name is needed. The code can be used only once, so the person gets a ticket for the next step.
      const t = randomBytes(24).toString('hex');
      await this.db.query(`UPDATE email_otp_challenges SET verified_at=now(), ticket_hash=$2 WHERE id=$1`, [ch.id, sha(t)]);
      return { newUser: true as const, ticket: t };
    }
    await this.db.query(`UPDATE email_otp_challenges SET consumed_at=now() WHERE id=$1`, [ch.id]);
    if (!user) {
      user = await this.db.one<any>(`INSERT INTO users (full_name, email, email_verified_at, theme_preference) VALUES ($1,$2,now(),$3) RETURNING *`, [name.slice(0, 120), email, theme]);
      await this.db.query(`INSERT INTO customer_profiles (user_id) VALUES ($1)`, [user.id]);
    } else if (!user.email_verified_at) {
      await this.db.query(`UPDATE users SET email_verified_at=now() WHERE id=$1`, [user.id]);
    }
    return this.auth.issue(user);
  }

  private bump(id: string) { return this.db.query(`UPDATE email_otp_challenges SET attempts = attempts + 1 WHERE id=$1`, [id]); }

  private async codeIsRight(ch: any, email: string, code: string): Promise<boolean> {
    if (ch.code_hash) return ch.code_hash === sha(`${email}:${code}`); // demo mode
    const r = await this.call('/users/emailotp/verify', { form: { OTP: code, state_id: ch.state_id } });
    if (r.status >= 500) throw new ServiceUnavailableException('We could not check the code right now. Please try again.');
    if (r.status >= 400 || r.data?.authenticated !== true) return false;
    // The email MojoAuth verified must be the one this session was started for.
    const who = r.data?.user?.identifier;
    if (typeof who === 'string' && who.includes('@') && who.trim().toLowerCase() !== email) { this.log.error('MojoAuth verified a different email than requested'); return false; }
    return true;
  }
}
