import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { DbService } from '../db/db.service';
import { AGREEMENT_VERSION, AgreementKind, getAgreement } from './agreements';
import { AcceptAgreementDto } from './dto';

const kindOf = (k: string): AgreementKind => { if (k !== 'pharmacy' && k !== 'delivery') throw new NotFoundException(); return k; };

@Controller('agreements')
export class AgreementsController {
  constructor(private readonly db: DbService) {}

  /** The current text and its version. Public, so a partner can read it before applying. */
  @Get(':kind') current(@Param('kind') kind: string) { return getAgreement(kindOf(kind)); }

  @Post(':kind/accept') @UseGuards(AuthGuard) @Throttle({ default: { limit: 10, ttl: 3600_000 } })
  async accept(@Param('kind') kindParam: string, @CurrentUser() u: { id: string }, @Body() d: AcceptAgreementDto, @Req() req: Request) {
    const kind = kindOf(kindParam);
    if (d.version !== AGREEMENT_VERSION) throw new BadRequestException('This agreement has been updated. Reload the page and read the new version.');
    const name = d.signedName.trim().replace(/\s+/g, ' ');
    if (name.length < 3) throw new BadRequestException('Type your full name to sign');
    return this.db.tx(async (c) => {
      let subjectId: string;
      if (kind === 'pharmacy') {
        const m = (await c.query(`SELECT p.id, p.verification_status, s.staff_role FROM pharmacy_staff s JOIN pharmacies p ON p.id=s.pharmacy_id WHERE s.user_id=$1 LIMIT 1 FOR UPDATE OF p`, [u.id])).rows[0];
        if (!m) throw new ForbiddenException('You do not have a pharmacy');
        if (m.staff_role !== 'owner') throw new ForbiddenException('Only the pharmacy owner can accept the agreement');
        if (m.verification_status !== 'approved') throw new ForbiddenException('You can accept once your pharmacy is approved');
        subjectId = m.id;
        await c.query(`UPDATE pharmacies SET agreement_version=$2, agreement_signed_at=now(), agreement_signed_name=$3, accepting_orders=true WHERE id=$1`, [subjectId, AGREEMENT_VERSION, name]);
      } else {
        const p = (await c.query(`SELECT id, status FROM delivery_partners WHERE user_id=$1 FOR UPDATE`, [u.id])).rows[0];
        if (!p) throw new ForbiddenException('Apply as a delivery partner first');
        if (p.status !== 'approved') throw new ForbiddenException('You can accept once your application is approved');
        subjectId = p.id;
        await c.query(`UPDATE delivery_partners SET agreement_version=$2, agreement_signed_at=now(), agreement_signed_name=$3 WHERE id=$1`, [subjectId, AGREEMENT_VERSION, name]);
      }
      await c.query(`INSERT INTO agreement_acceptances (kind, subject_id, user_id, version, signed_name, ip, user_agent) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [kind, subjectId, u.id, AGREEMENT_VERSION, name, req.ip ?? null, (req.headers['user-agent'] ?? '').toString().slice(0, 300)]);
      await c.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,$2,$3,$4)`, [u.id, `${kind}.agreement_accepted`, kind === 'pharmacy' ? 'pharmacy' : 'delivery_partner', subjectId]);
      return { ok: true, version: AGREEMENT_VERSION };
    });
  }
}
