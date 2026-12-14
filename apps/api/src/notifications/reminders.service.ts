import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { NotificationsService } from './notifications.service';
import { openedSince } from '../common/eligibility';

const num = (v: string | undefined, d: number) => (Number(v) > 0 ? Number(v) : d);
const mins = (m: number) => (m >= 120 ? `${Math.round(m / 60)} hours` : `${Math.round(m)} minutes`);

/**
 * Nudges people when something has been waiting too long. Runs every few minutes; each step of a ladder is sent once.
 *  - A prescription waiting for the pharmacist: reminder to the pharmacy team, a second stronger one, then the admin team.
 *    Prescriptions with a paid or cash order waiting behind them are urgent and use shorter times.
 *  - A callback request nobody has answered: reminder to the pharmacy team, then the admin team.
 *  - A pharmacy quotation the customer has not answered, close to its expiry: one reminder to the customer.
 * Wording is generic: no medicine names, no patient names.
 */
@Injectable()
export class RemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Reminders'); private timer?: NodeJS.Timeout; private busy = false;
  constructor(private readonly db: DbService, private readonly notes: NotificationsService) {}
  onModuleInit() { if (process.env.REMINDERS_ENABLED !== 'false' && process.env.NODE_ENV !== 'test') { this.timer = setInterval(() => this.run().catch((e) => this.log.warn(`Reminders failed: ${e.message}`)), 5 * 60_000); this.timer.unref(); } }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Claims a ladder step. Returns true only the first time, so a restart or a second server never sends it twice. */
  private async claim(kind: string, id: string, stage: number) {
    const r = await this.db.one(`INSERT INTO reminders_sent (kind, entity_id, stage) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1`, [kind, id, stage]);
    return !!r;
  }
  private staff(pharmacyId: string): Promise<string[]> { return this.db.query(`SELECT user_id FROM pharmacy_staff WHERE pharmacy_id=$1`, [pharmacyId]).then((r) => r.map((x: any) => x.user_id)); }
  private admins(): Promise<string[]> { return this.db.query(`SELECT id FROM users WHERE role='admin' AND deleted_at IS NULL AND admin_role IN ('super_admin','verifier','support')`).then((r) => r.map((x: any) => x.id)); }
  private async tell(users: string[], title: string, body: string, link: string) { for (const u of users) await this.notes.notify(u, 'reminder', title, body, link); }

  async run(now = new Date()) {
    if (this.busy) return { prescriptions: 0, callbacks: 0, quotations: 0, refills: 0 }; this.busy = true;
    try { return { prescriptions: await this.prescriptions(now), callbacks: await this.callbacks(now), quotations: await this.quotations(now), refills: await this.refills(now) }; }
    finally { this.busy = false; }
  }

  /** Customer-requested "order again" reminders. Sent between 8 am and 9 pm India time (later ones wait for the morning). Generic wording only. */
  private async refills(now: Date) {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(now)) % 24;
    if (process.env.REMINDERS_RESPECT_HOURS !== 'false' && (hour < 8 || hour >= 21)) return 0;
    const rows = await this.db.query(`SELECT r.id, r.user_id, r.order_id, o.order_number FROM refill_reminders r JOIN orders o ON o.id=r.order_id
        WHERE r.sent_at IS NULL AND r.remind_at <= $1::timestamptz ORDER BY r.remind_at LIMIT 200`, [now]);
    let n = 0;
    for (const r of rows) {
      const done = await this.db.one(`UPDATE refill_reminders SET sent_at=now() WHERE id=$1 AND sent_at IS NULL RETURNING 1`, [r.id]);
      if (!done) continue; n++;
      await this.notes.notify(r.user_id, 'reminder', 'Time to order again?', `You asked us to remind you about order ${r.order_number}. Open it to order the same items again.`, `/orders/${r.order_id}`);
    }
    return n;
  }

  private async prescriptions(now: Date) {
    const normal = [num(process.env.RX_REMIND_MIN, 30), num(process.env.RX_REMIND2_MIN, 120)];
    const urgent = [num(process.env.RX_URGENT_REMIND_MIN, 10), num(process.env.RX_URGENT_REMIND2_MIN, 45)]; const escalate = num(process.env.RX_ESCALATE_MIN, 180);
    const rows = await this.db.query(`SELECT p.id, p.pharmacy_id, p.created_at, EXTRACT(EPOCH FROM ($1::timestamptz - p.created_at))/60 AS waited,
        ph.opens_at, ph.closes_at, ph.weekly_hours, ph.special_days,
        EXISTS (SELECT 1 FROM orders o WHERE o.prescription_id=p.id AND o.status='prescription_review') AS urgent
      FROM prescriptions p JOIN pharmacies ph ON ph.id=p.pharmacy_id WHERE p.status IN ('awaiting_review') AND p.created_at < $1::timestamptz - interval '5 minutes' AND p.created_at > $1::timestamptz - interval '2 days'`, [now]);
    let n = 0; const respectHours = process.env.REMINDERS_RESPECT_HOURS !== 'false';
    for (const r of rows) {
      let waited = Number(r.waited);
      // A prescription sent to a closed pharmacy waits for the shop to open: no reminders overnight, and the clock starts when it opens.
      if (respectHours) { const since = openedSince(r, now); if (!since) continue; waited = Math.min(waited, (now.getTime() - since.getTime()) / 60000); } const t = r.urgent ? urgent : normal; let stage = 0;
      if (waited >= t[0]) stage = 1; if (waited >= t[1]) stage = 2; if (r.urgent && waited >= escalate) stage = 3;
      for (let s = 1; s <= stage; s++) {
        if (!(await this.claim('prescription', r.id, s))) continue; n++;
        if (s < 3) await this.tell(await this.staff(r.pharmacy_id), s === 1 ? 'Prescription waiting for review' : 'Prescription still waiting', `A ${r.urgent ? 'customer is waiting to have an order confirmed: a prescription has' : 'prescription has'} been waiting ${mins(waited)}. Please review it.`, '/partner/prescriptions');
        else await this.tell(await this.admins(), 'Prescription order not reviewed', `A prescription order has waited ${mins(waited)} for its pharmacy. Contact the pharmacy, or the order will be cancelled and refunded automatically.`, '/admin/pharmacies');
      }
    }
    return n;
  }

  private async callbacks(now: Date) {
    const first = num(process.env.CALLBACK_REMIND_MIN, 30); const esc = num(process.env.CALLBACK_ESCALATE_MIN, 240);
    const rows = await this.db.query(`SELECT c.id, c.pharmacy_id, EXTRACT(EPOCH FROM ($1::timestamptz - c.created_at))/60 AS waited FROM callback_requests c
      WHERE c.status='requested' AND c.created_at < $1::timestamptz - make_interval(mins => $2) AND c.created_at > $1::timestamptz - interval '2 days'`, [now, first]);
    let n = 0;
    for (const r of rows) {
      const waited = Number(r.waited);
      if (await this.claim('callback', r.id, 1)) { n++; await this.tell(await this.staff(r.pharmacy_id), 'Callback request waiting', `A customer asked for a call ${mins(waited)} ago. Please call them back.`, '/partner/callbacks'); }
      if (waited >= esc && (await this.claim('callback', r.id, 2))) { n++; await this.tell(await this.admins(), 'Callback request not answered', `A customer callback request has waited ${mins(waited)} for its pharmacy.`, '/admin/pharmacies'); }
    }
    return n;
  }

  private async quotations(now: Date) {
    const before = num(process.env.QUOTE_REMIND_BEFORE_MIN, 120);
    const rows = await this.db.query(`SELECT q.id, p.user_id, EXTRACT(EPOCH FROM (q.valid_until - $1::timestamptz))/60 AS left_min FROM quotations q JOIN prescriptions p ON p.id=q.prescription_id
      WHERE q.status='sent' AND q.valid_until > $1::timestamptz AND q.valid_until <= $1::timestamptz + make_interval(mins => $2)`, [now, before]);
    let n = 0;
    for (const r of rows) if (await this.claim('quotation', r.id, 1)) { n++; await this.notes.notify(r.user_id, 'reminder', 'Your pharmacy quotation expires soon', `Your quotation expires in about ${mins(Number(r.left_min))}. Open it to accept or decline.`, '/prescriptions'); }
    return n;
  }
}
