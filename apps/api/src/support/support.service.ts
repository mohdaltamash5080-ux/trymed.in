import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { DbService } from '../db/db.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class SupportService {
  constructor(private readonly db: DbService, private readonly notes: NotificationsService) {}

  async create(userId: string, d: { category: string; subject: string; body: string; orderId?: string }) {
    if (d.orderId && !(await this.db.one(`SELECT 1 FROM orders WHERE id=$1 AND user_id=$2`, [d.orderId, userId]))) throw new BadRequestException('Order not found');
    return this.db.tx(async (c) => {
      const t = (await c.query(`INSERT INTO support_tickets (ticket_number, user_id, order_id, category, subject) VALUES ($1,$2,$3,$4,$5) RETURNING id, ticket_number AS "ticketNumber"`,
        ['TK' + randomBytes(4).toString('hex').toUpperCase(), userId, d.orderId ?? null, d.category, d.subject.trim()])).rows[0];
      await c.query(`INSERT INTO support_messages (ticket_id, author_user_id, from_staff, body) VALUES ($1,$2,false,$3)`, [t.id, userId, d.body.trim()]);
      return t;
    });
  }

  mine(userId: string) {
    return this.db.query(`SELECT id, ticket_number AS "ticketNumber", subject, category, status, updated_at AS "updatedAt" FROM support_tickets WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 50`, [userId]);
  }

  async detail(ticketId: string, userId?: string) {
    const t = await this.db.one<any>(`SELECT t.id, t.ticket_number AS "ticketNumber", t.subject, t.category, t.status, t.created_at AS "createdAt", o.order_number AS "orderNumber", o.id AS "orderId",
        split_part(u.full_name,' ',1) AS "customerFirstName"
      FROM support_tickets t JOIN users u ON u.id=t.user_id LEFT JOIN orders o ON o.id=t.order_id WHERE t.id=$1 AND ($2::uuid IS NULL OR t.user_id=$2)`, [ticketId, userId ?? null]);
    if (!t) throw new NotFoundException();
    const messages = await this.db.query(`SELECT body, from_staff AS "fromStaff", created_at AS "createdAt" FROM support_messages WHERE ticket_id=$1 ORDER BY id`, [ticketId]);
    return { ...t, messages };
  }

  async reply(ticketId: string, userId: string, body: string, staff: boolean) {
    const t = await this.db.one<any>(`SELECT status, user_id FROM support_tickets WHERE id=$1`, [ticketId]);
    if (!t || (!staff && t.user_id !== userId)) throw new NotFoundException();
    if (t.status === 'closed') throw new BadRequestException('This ticket is closed. Open a new one.');
    await this.db.tx(async (c) => {
      await c.query(`INSERT INTO support_messages (ticket_id, author_user_id, from_staff, body) VALUES ($1,$2,$3,$4)`, [ticketId, userId, staff, body.trim()]);
      // A customer reply reopens a resolved ticket; a staff reply moves an open one to in-progress.
      await c.query(`UPDATE support_tickets SET updated_at=now(), status = CASE WHEN $2 AND status='open' THEN 'in_progress' WHEN NOT $2 AND status='resolved' THEN 'open' ELSE status END WHERE id=$1`, [ticketId, staff]);
    });
    if (staff) await this.notes.notify(t.user_id, 'support', 'New reply from TRYMED support', 'Open your support request to read it.', `/support/${ticketId}`);
    return { ok: true };
  }

  adminList(status?: string) {
    return this.db.query(`SELECT t.id, t.ticket_number AS "ticketNumber", t.subject, t.category, t.status, t.updated_at AS "updatedAt", split_part(u.full_name,' ',1) AS "customerFirstName"
      FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE ($1::text IS NULL OR t.status=$1) ORDER BY (t.status IN ('open','in_progress')) DESC, t.updated_at DESC LIMIT 100`, [status || null]);
  }

  async setStatus(adminId: string, id: string, status: string) {
    const r = await this.db.one(`UPDATE support_tickets SET status=$2, updated_at=now() WHERE id=$1 RETURNING id`, [id, status]);
    if (!r) throw new NotFoundException();
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,$2,'support_ticket',$3)`, [adminId, `support.${status}`, id]);
    return { ok: true };
  }
}
