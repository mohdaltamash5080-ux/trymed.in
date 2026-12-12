import { Body, Controller, ForbiddenException, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, RawBodyRequest, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { AuthGuard, CurrentUser, AdminRoles, Roles } from '../auth/auth.guard';
import { DbService } from '../db/db.service';
import { PaymentsService } from './payments.service';

class VerifyDto { @IsUUID() orderId: string; @IsString() @MaxLength(100) razorpayOrderId: string; @IsString() @MaxLength(100) razorpayPaymentId: string; @IsString() @MaxLength(200) signature: string; }
class DemoDto { @IsUUID() orderId: string; @IsIn(['success', 'failure']) outcome: 'success' | 'failure'; }
class RefundDto { @IsString() @MaxLength(300) reason: string; }
type U = { id: string };

@Controller('payments')
export class PaymentsController {
  constructor(private readonly svc: PaymentsService) {}

  @Get('config') @UseGuards(AuthGuard) config() { return this.svc.config(); }
  @Post('verify') @HttpCode(200) @UseGuards(AuthGuard) @Throttle({ default: { limit: 20, ttl: 60_000 } })
  verify(@CurrentUser() u: U, @Body() d: VerifyDto) { return this.svc.verify(u.id, d.orderId, d.razorpayOrderId, d.razorpayPaymentId, d.signature); }
  @Post('demo/complete') @HttpCode(200) @UseGuards(AuthGuard) demo(@CurrentUser() u: U, @Body() d: DemoDto) { return this.svc.demoComplete(u.id, d.orderId, d.outcome); }
  @Post('orders/:id/retry') @UseGuards(AuthGuard) retry(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string) { return this.svc.retry(u.id, id); }

  /** Called by Razorpay; authenticated only by the HMAC signature of the raw body. */
  @Post('webhook') @HttpCode(200)
  hook(@Req() req: RawBodyRequest<Request>, @Headers('x-razorpay-signature') sig: string, @Headers('x-razorpay-event-id') eventId: string) {
    if (!req.rawBody) throw new ForbiddenException();
    return this.svc.webhook(req.rawBody, sig, eventId);
  }
}

@Controller('admin')
@UseGuards(AuthGuard)
@Roles('admin')
@AdminRoles('finance')
export class AdminOpsController {
  constructor(private readonly svc: PaymentsService, private readonly db: DbService) {}

  @Get('orders') @AdminRoles('support', 'finance') orders() {
    return this.db.query(`SELECT o.id, o.order_number AS "orderNumber", o.status, o.payment_method AS "paymentMethod", o.payment_status AS "paymentStatus", o.total_paise AS "totalPaise", o.created_at AS "createdAt", p.name AS "pharmacyName"
        FROM orders o JOIN pharmacies p ON p.id=o.pharmacy_id ORDER BY o.created_at DESC LIMIT 100`);
  }
  @Get('refunds') refunds() {
    return this.db.query(`SELECT r.id, r.status, r.amount_paise AS "amountPaise", r.reason, r.created_at AS "createdAt", o.order_number AS "orderNumber", pay.provider
        FROM refunds r JOIN orders o ON o.id=r.order_id JOIN payments pay ON pay.id=r.payment_id ORDER BY r.created_at DESC LIMIT 100`);
  }
  /** Demo provider: marks the refund processed. Live: retries the provider call; the webhook completes it. */
  @Post('refunds/:id/process') async process(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string) {
    const r = await this.db.one<any>(`SELECT r.id, r.status, pay.provider FROM refunds r JOIN payments pay ON pay.id=r.payment_id WHERE r.id=$1`, [id]);
    if (!r) throw new ForbiddenException('Unknown refund');
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'refund.process','refund',$2)`, [u.id, id]);
    if (r.provider === 'demo') await this.svc.finishRefund(id); else await this.svc.dispatchRefund(id);
    return { ok: true };
  }
  /** For failed deliveries or disputes on an online-paid order. */
  @Post('orders/:id/refund') async refundOrder(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: RefundDto) {
    const refundId = await this.db.tx(async (c) => this.svc.refundOrder(c, id, d.reason, u.id));
    if (!refundId) throw new ForbiddenException('No refundable payment for this order');
    await this.db.query(`INSERT INTO audit_logs (actor_user_id, action, entity, entity_id) VALUES ($1,'order.refund','order',$2)`, [u.id, id]);
    await this.svc.dispatchRefund(refundId);
    return { refundId };
  }
}
