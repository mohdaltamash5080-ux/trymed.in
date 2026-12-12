import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { CancelDto, CheckoutDto, OrderActionDto } from './dto';
import { OrdersService } from './orders.service';

type U = { id: string };

@Controller()
@UseGuards(AuthGuard)
export class OrdersController {
  constructor(private readonly svc: OrdersService) {}

  @Get('orders/slots') slots(@Query('pharmacyId', new ParseUUIDPipe()) pharmacyId: string) { return this.svc.slots(pharmacyId); }
  @Post('orders/preview') preview(@CurrentUser() u: U, @Body() d: CheckoutDto) { return this.svc.preview(u.id, d); }
  @Post('orders') @Throttle({ default: { limit: 20, ttl: 3600_000 } }) checkout(@CurrentUser() u: U, @Body() d: CheckoutDto) { return this.svc.checkout(u.id, d); }
  @Get('orders') list(@CurrentUser() u: U) { return this.svc.list(u.id); }
  @Get('orders/:id') detail(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string) { return this.svc.detail(u.id, id); }
  @Get('orders/:id/reorder') reorder(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string) { return this.svc.reorder(u.id, id); }
  @Get('orders/:id/invoice') @Header('Content-Type', 'text/html; charset=utf-8') @Header('Cache-Control', 'private, no-store') invoice(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string) { return this.svc.invoice(u.id, id); }
  @Get('orders/:id/invoice.pdf') @Header('Content-Type', 'application/pdf') @Header('Cache-Control', 'private, no-store')
  async invoicePdf(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Res({ passthrough: true }) res: Response) {
    const { buffer, filename } = await this.svc.invoicePdf(u.id, id);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return new StreamableFile(buffer);
  }
  @Post('orders/:id/cancel') cancel(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: CancelDto) { return this.svc.cancel(u.id, id, d.reason); }

  @Get('partner/orders') pOrders(@CurrentUser() u: U, @Query('status') status?: string) { return this.svc.pharmacyOrders(u.id, status); }
  @Post('partner/orders/:id/action') pAction(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: OrderActionDto) { return this.svc.pharmacyAction(u.id, id, d.action, d.note); }
}
