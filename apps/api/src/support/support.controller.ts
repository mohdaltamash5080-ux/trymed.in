import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AuthGuard, CurrentUser, AdminRoles, Roles } from '../auth/auth.guard';
import { SupportService } from './support.service';

type U = { id: string };
class CreateDto {
  @IsIn(['order', 'payment_refund', 'delivery', 'prescription', 'account', 'other']) category: string;
  @IsString() @MinLength(3) @MaxLength(150) subject: string;
  @IsString() @MinLength(1) @MaxLength(2000) body: string;
  @IsOptional() @IsUUID() orderId?: string;
}
class ReplyDto { @IsString() @MinLength(1) @MaxLength(2000) body: string; }
class StatusDto { @IsIn(['open', 'in_progress', 'resolved', 'closed']) status: string; }

@Controller('support') @UseGuards(AuthGuard)
export class SupportController {
  constructor(private readonly svc: SupportService) {}
  @Post('tickets') @Throttle({ default: { limit: 10, ttl: 3_600_000 } }) create(@CurrentUser() u: U, @Body() d: CreateDto) { return this.svc.create(u.id, d); }
  @Get('tickets') mine(@CurrentUser() u: U) { return this.svc.mine(u.id); }
  @Get('tickets/:id') detail(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string) { return this.svc.detail(id, u.id); }
  @Post('tickets/:id/reply') @Throttle({ default: { limit: 30, ttl: 3_600_000 } }) reply(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: ReplyDto) { return this.svc.reply(id, u.id, d.body, false); }
}

@Controller('admin/support') @UseGuards(AuthGuard) @Roles('admin') @AdminRoles('support')
export class AdminSupportController {
  constructor(private readonly svc: SupportService) {}
  @Get('tickets') list(@Query('status') status?: string) { return this.svc.adminList(status); }
  @Get('tickets/:id') detail(@Param('id', new ParseUUIDPipe()) id: string) { return this.svc.detail(id); }
  @Post('tickets/:id/reply') reply(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: ReplyDto) { return this.svc.reply(id, u.id, d.body, true); }
  @Post('tickets/:id/status') @HttpCode(200) status(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: StatusDto) { return this.svc.setStatus(u.id, id, d.status); }
}
