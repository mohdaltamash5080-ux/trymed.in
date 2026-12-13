import { Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as webpush from 'web-push';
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
  /** The public key the browser needs to subscribe. The key pair is created on first use and kept in the database. */
  private vapid?: { publicKey: string; privateKey: string };
  async vapidKeys() {
    if (this.vapid) return this.vapid;
    let row = await this.db.one<any>(`SELECT public_key, private_key FROM web_push_keys WHERE id=1`);
    if (!row) {
      const k = webpush.generateVAPIDKeys();
      await this.db.query(`INSERT INTO web_push_keys (id, public_key, private_key) VALUES (1,$1,$2) ON CONFLICT (id) DO NOTHING`, [k.publicKey, k.privateKey]);
      row = await this.db.one<any>(`SELECT public_key, private_key FROM web_push_keys WHERE id=1`);
    }
    return (this.vapid = { publicKey: row.public_key, privateKey: row.private_key });
  }
  async webPushKey() { return { publicKey: (await this.vapidKeys()).publicKey }; }
  async saveSubscription(userId: string, endpoint: string, p256dh: string, auth: string) {
    await this.db.query(`INSERT INTO web_push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ($1,$2,$3,$4)
      ON CONFLICT (endpoint) DO UPDATE SET user_id=EXCLUDED.user_id, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth, last_seen=now()`, [endpoint, userId, p256dh, auth]);
  }
  removeSubscription(userId: string, endpoint: string) { return this.db.query(`DELETE FROM web_push_subscriptions WHERE endpoint=$1 AND user_id=$2`, [endpoint, userId]); }
  hasSubscription(userId: string, endpoint: string) { return this.db.one<any>(`SELECT 1 FROM web_push_subscriptions WHERE endpoint=$1 AND user_id=$2`, [endpoint, userId]).then((r) => !!r); }

  private async sendWebDefault(sub: { endpoint: string; p256dh: string; auth: string }, payload: string) {
    const k = await this.vapidKeys();
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload,
      { vapidDetails: { subject: process.env.VAPID_SUBJECT || 'https://trymed.in', publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 3600, urgency: 'high' });
  }

  async saveToken(userId: string, token: string, platform: string) {
    await this.db.query(`INSERT INTO push_tokens (token, user_id, platform) VALUES ($1,$2,$3) ON CONFLICT (token) DO UPDATE SET user_id=EXCLUDED.user_id, platform=EXCLUDED.platform, last_seen=now()`, [token, userId, platform]);
  }
  removeToken(userId: string, token: string) { return this.db.query(`DELETE FROM push_tokens WHERE token=$1 AND user_id=$2`, [token, userId]); }

  /** Sends pending notifications. Respects each user's push preference. Exposed for tests. */
  async flush(send: (msgs: any[]) => Promise<any[]> = this.sendExpo, sendWeb: (sub: any, payload: string) => Promise<void> = (sub, payload) => this.sendWebDefault(sub, payload)) {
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
      await this.sendToBrowsers(pending, sendWeb);
      await this.db.query(`UPDATE notifications SET pushed_at=now() WHERE id = ANY($1::bigint[])`, [pending.map((p) => p.id)]);
    } finally { this.busy = false; }
  }

  /** Browser and installed-app push. A failure here never blocks the notification centre or other pushes; dead subscriptions are removed. */
  private async sendToBrowsers(pending: any[], sendWeb: (sub: any, payload: string) => Promise<void>) {
    try {
      const subs = await this.db.query(`SELECT s.endpoint, s.p256dh, s.auth, s.user_id FROM web_push_subscriptions s LEFT JOIN customer_profiles p ON p.user_id=s.user_id WHERE s.user_id = ANY($1::uuid[]) AND COALESCE((p.notification_prefs->>'push')::boolean, true)`, [[...new Set(pending.map((p) => p.user_id))]]);
      for (const n of pending) {
        for (const sub of subs.filter((x: any) => x.user_id === n.user_id)) {
          try { await sendWeb(sub, JSON.stringify({ title: n.title, body: n.body, link: n.link || '/', tag: `n${n.id}` })); }
          catch (e: any) {
            if (e?.statusCode === 404 || e?.statusCode === 410) await this.db.query(`DELETE FROM web_push_subscriptions WHERE endpoint=$1`, [sub.endpoint]).catch(() => {});
            else this.log.warn(`Web push failed (${e?.statusCode ?? e?.message})`);
          }
        }
      }
    } catch (e: any) { this.log.warn(`Web push skipped: ${e.message}`); }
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
class SubDto { @IsString() @MaxLength(1000) @Matches(/^https:\/\//) endpoint: string; @IsString() @MaxLength(200) p256dh: string; @IsString() @MaxLength(100) auth: string; }
class EndpointDto { @IsString() @MaxLength(1000) endpoint: string; }
class TokenOnlyDto { @IsString() @MaxLength(200) token: string; }

@Controller('notifications') @UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private readonly svc: NotificationsService) {}
  @Get() list(@CurrentUser() u: { id: string }) { return this.svc.list(u.id); }
  @Get('unread') unread(@CurrentUser() u: { id: string }) { return this.svc.unread(u.id); }
  @Post('read') @HttpCode(200) async read(@CurrentUser() u: { id: string }, @Body() d: ReadDto) { await this.svc.markRead(u.id, d.ids); return { ok: true }; }
  @Post('push-token') @HttpCode(200) async token(@CurrentUser() u: { id: string }, @Body() d: TokenDto) { await this.svc.saveToken(u.id, d.token, d.platform); return { ok: true }; }
  @Get('web-push/key') webKey() { return this.svc.webPushKey(); }
  @Post('web-push/subscribe') @HttpCode(200) async sub(@CurrentUser() u: { id: string }, @Body() d: SubDto) { await this.svc.saveSubscription(u.id, d.endpoint, d.p256dh, d.auth); return { ok: true }; }
  @Post('web-push/status') @HttpCode(200) async subStatus(@CurrentUser() u: { id: string }, @Body() d: EndpointDto) { return { subscribed: await this.svc.hasSubscription(u.id, d.endpoint) }; }
  @Post('web-push/unsubscribe') @HttpCode(200) async unsub(@CurrentUser() u: { id: string }, @Body() d: EndpointDto) { await this.svc.removeSubscription(u.id, d.endpoint); return { ok: true }; }
  @Delete('push-token') @HttpCode(200) async untoken(@CurrentUser() u: { id: string }, @Body() d: TokenOnlyDto) { await this.svc.removeToken(u.id, d.token); return { ok: true }; }
}

@Global()
@Module({ controllers: [NotificationsController], providers: [NotificationsService], exports: [NotificationsService] })
export class NotificationsModule {}
