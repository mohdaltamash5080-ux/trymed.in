import { Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DbService } from '../db/db.service';

const EXPO = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/;

/** Notifications are rows (the in-app centre). A background loop sends not-yet-pushed rows to Expo's push service: an outbox, so a push failure never breaks an order. */
@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Notifications');
  private timer?: NodeJS.Timeout; private busy = false;
  constructor(private readonly db: DbService) {}
  onModuleInit() { if (process.env.PUSH_ENABLED !== 'false' && process.env.NODE_ENV !== 'test') { this.timer = setInterval(() => this.flush().catch((e) => this.log.warn(e.message)), 5000); this.timer.unref(); } }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  notify(userId: string, kind: string, title: string, body: string, link?: string) {
    return this.db.query(`INSERT INTO notifications (user_id, kind, title, body, link) VALUES ($1,$2,$3,$4,$5)`, [userId, kind, title, body, link ?? null]);
  }

  list(userId: string) {
    return Promise.all([
      this.db.query(`SELECT id::text, kind, title, body, link, read_at IS NOT NULL AS read, created_at AS "createdAt" FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 40`, [userId]),
      this.db.one<any>(`SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND read_at IS NULL`, [userId]),
    ]).then(([items, c]) => ({ items, unread: c.n }));
  }
  unread(userId: string) { return this.db.one<any>(`SELECT count(*)::int AS unread FROM notifications WHERE user_id=$1 AND read_at IS NULL`, [userId]); }
  markRead(userId: string, ids?: string[]) {
    return this.db.query(`UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL AND ($2::bigint[] IS NULL OR id = ANY($2::bigint[]))`, [userId, ids?.length ? ids : null]);
  }
  async saveToken(userId: string, token: string, platform: string) {
    await this.db.query(`INSERT INTO push_tokens (token, user_id, platform) VALUES ($1,$2,$3) ON CONFLICT (token) DO UPDATE SET user_id=EXCLUDED.user_id, platform=EXCLUDED.platform, last_seen=now()`, [token, userId, platform]);
  }
  removeToken(userId: string, token: string) { return this.db.query(`DELETE FROM push_tokens WHERE token=$1 AND user_id=$2`, [token, userId]); }

  /** Sends pending notifications. Respects each user's push preference. Exposed for tests. */
  async flush(send: (msgs: any[]) => Promise<any[]> = this.sendExpo) {
    if (this.busy) return; this.busy = true;
    try {
      const pending = await this.db.query(`SELECT n.id, n.user_id, n.title, n.body, n.link FROM notifications n WHERE n.pushed_at IS NULL AND n.created_at > now() - interval '1 day' ORDER BY n.id LIMIT 100`);
      if (!pending.length) return;
      const tokens = await this.db.query(`SELECT t.token, t.user_id FROM push_tokens t LEFT JOIN customer_profiles p ON p.user_id=t.user_id WHERE t.user_id = ANY($1::uuid[]) AND COALESCE((p.notification_prefs->>'push')::boolean, true)`, [[...new Set(pending.map((p) => p.user_id))]]);
      const messages = pending.flatMap((n) => tokens.filter((t) => t.user_id === n.user_id && EXPO.test(t.token)).map((t) => ({ to: t.token, title: n.title, body: n.body, data: { link: n.link }, sound: 'default' })));
      if (messages.length) {
        const tickets = await send(messages).catch((e) => { this.log.warn(`Push send failed: ${e.message}`); return null; });
        if (!tickets) return; // retry on the next loop
        tickets.forEach((t, i) => { if (t?.details?.error === 'DeviceNotRegistered') this.db.query(`DELETE FROM push_tokens WHERE token=$1`, [messages[i].to]).catch(() => {}); });
      }
      await this.db.query(`UPDATE notifications SET pushed_at=now() WHERE id = ANY($1::bigint[])`, [pending.map((p) => p.id)]);
    } finally { this.busy = false; }
  }

  private async sendExpo(messages: any[]) {
    const res = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(messages) });
    if (!res.ok) throw new Error(`Expo push responded ${res.status}`);
    return ((await res.json()) as any).data ?? [];
  }
}

import { Body, Controller, Delete, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { IsArray, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';

class ReadDto { @IsOptional() @IsArray() @Matches(/^\d{1,18}$/, { each: true }) ids?: string[]; }
class TokenDto { @IsString() @MaxLength(200) @Matches(EXPO) token: string; @IsIn(['ios', 'android']) platform: string; }
class TokenOnlyDto { @IsString() @MaxLength(200) token: string; }

@Controller('notifications') @UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private readonly svc: NotificationsService) {}
  @Get() list(@CurrentUser() u: { id: string }) { return this.svc.list(u.id); }
  @Get('unread') unread(@CurrentUser() u: { id: string }) { return this.svc.unread(u.id); }
  @Post('read') @HttpCode(200) async read(@CurrentUser() u: { id: string }, @Body() d: ReadDto) { await this.svc.markRead(u.id, d.ids); return { ok: true }; }
  @Post('push-token') @HttpCode(200) async token(@CurrentUser() u: { id: string }, @Body() d: TokenDto) { await this.svc.saveToken(u.id, d.token, d.platform); return { ok: true }; }
  @Delete('push-token') @HttpCode(200) async untoken(@CurrentUser() u: { id: string }, @Body() d: TokenOnlyDto) { await this.svc.removeToken(u.id, d.token); return { ok: true }; }
}

@Global()
@Module({ controllers: [NotificationsController], providers: [NotificationsService], exports: [NotificationsService] })
export class NotificationsModule {}
