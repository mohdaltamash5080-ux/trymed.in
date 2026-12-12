import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { AuthGuard, CurrentUser, AdminRoles, Roles } from '../auth/auth.guard';
import { SettingsService } from '../settings/settings.service';
import { AdminOpsService } from './admin-ops.service';

type U = { id: string };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
class SettingsDto {
  @IsOptional() @IsInt() deliveryFeePaise?: number; @IsOptional() @IsInt() freeDeliveryAbovePaise?: number; @IsOptional() @IsInt() platformFeePaise?: number; @IsOptional() @IsInt() partnerEarningPaise?: number; @IsOptional() @IsInt() earnLowUpToPaise?: number; @IsOptional() @IsInt() earnMidUpToPaise?: number; @IsOptional() @IsInt() earnMidPaise?: number; @IsOptional() @IsInt() earnHighPaise?: number; @IsOptional() @IsInt() freeEarnLowPaise?: number; @IsOptional() @IsInt() freeEarnUpToPaise?: number; @IsOptional() @IsInt() freeEarnHighPaise?: number; @IsOptional() @IsInt() surgeEnabled?: number; @IsOptional() @IsInt() busyAtRatio10?: number; @IsOptional() @IsInt() veryBusyAtRatio10?: number; @IsOptional() @IsInt() busyMinWaiting?: number; @IsOptional() @IsInt() busyFeePaise?: number; @IsOptional() @IsInt() veryBusyFeePaise?: number; @IsOptional() @IsInt() busyExtraMinutes?: number; @IsOptional() @IsInt() veryBusyExtraMinutes?: number;
  @IsOptional() @ValidateIf((o) => o.commissionBps !== null) @IsInt() commissionBps?: number | null;
}
class CreateSettlementDto { @IsUUID() pharmacyId: string; @Matches(DATE) until: string; }
class DepositDto { @IsUUID() partnerId: string; @IsInt() @Min(1) @Max(10_000_000) amountPaise: number; @IsString() @MinLength(3) @MaxLength(100) reference: string; }
class PaidDto { @IsString() @MinLength(3) @MaxLength(100) reference: string; }

@Controller('admin/analytics') @UseGuards(AuthGuard) @Roles('admin') @AdminRoles('verifier', 'finance', 'support')
export class AdminAnalyticsController {
  constructor(private readonly svc: AdminOpsService) {}
  @Get() get(@Query('days') days?: string) { const d = Math.min(90, Math.max(1, parseInt(days ?? '30', 10) || 30)); return this.svc.analytics(d); }
}

@Controller('admin/settings') @UseGuards(AuthGuard) @Roles('admin')
export class AdminSettingsController {
  constructor(private readonly s: SettingsService) {}
  @Get() @AdminRoles('finance') get() { return this.s.get(); }
  @Put() update(@CurrentUser() u: U, @Body() d: SettingsDto) { return this.s.update(u.id, Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) as any); }
}

class RateDto { @ValidateIf((o) => o.commissionBps !== null) @IsInt() @Min(0) @Max(5000) commissionBps!: number | null; }

@Controller('admin/settlements') @UseGuards(AuthGuard) @Roles('admin') @AdminRoles('finance')
export class AdminSettlementsController {
  constructor(private readonly svc: AdminOpsService) {}
  @Get('unsettled') unsettled(@Query('until') until?: string) { return this.svc.unsettled(until && DATE.test(until) ? until : new Date().toISOString().slice(0, 10)); }
  @Get() list() { return this.svc.listSettlements(); }
  @Put('rates/:pharmacyId') rate(@CurrentUser() u: U, @Param('pharmacyId', new ParseUUIDPipe()) id: string, @Body() d: RateDto) { return this.svc.setPharmacyRate(u.id, id, d.commissionBps ?? null); }
  @Post() create(@CurrentUser() u: U, @Body() d: CreateSettlementDto) { return this.svc.createSettlement(u.id, d.pharmacyId, d.until); }
  @Post(':id/paid') @HttpCode(200) paid(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: PaidDto) { return this.svc.markPaid(u.id, id, d.reference); }
}

@Controller('partner/settlements') @UseGuards(AuthGuard)
export class PartnerSettlementsController {
  constructor(private readonly svc: AdminOpsService) {}
  @Get() list(@CurrentUser() u: U) { return this.svc.pharmacySettlements(u.id); }
}

@Controller('admin/cod') @UseGuards(AuthGuard) @Roles('admin') @AdminRoles('finance')
export class AdminCodController {
  constructor(private readonly svc: AdminOpsService) {}
  @Get() partners() { return this.svc.cashByPartner(); }
  @Get('deposits') deposits() { return this.svc.depositHistory(); }
  @Post('deposits') deposit(@CurrentUser() u: U, @Body() d: DepositDto) { return this.svc.recordDeposit(u.id, d.partnerId, d.amountPaise, d.reference); }
}
