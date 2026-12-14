import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { AuthGuard, CurrentUser, AdminRoles, Roles } from '../auth/auth.guard';
import { UploadedFileInfo } from '../common/storage';
import { DeliveryService } from './delivery.service';

class RegisterDto {
  @IsString() @MinLength(2) @MaxLength(120) fullName: string;
  @IsIn(['bike', 'scooter', 'bicycle']) vehicleType: string;
  @IsOptional() @IsString() @MaxLength(20) vehicleNumber?: string;
  @IsOptional() @IsString() @MaxLength(30) licenceNumber?: string;
  @Matches(/^[1-9][0-9]{5}$/) servicePincode: string;
  @IsOptional() @Matches(/^[0-9]{9,18}$/) bankAccount?: string;
  @IsOptional() @Matches(/^[A-Z]{4}0[A-Z0-9]{6}$/) bankIfsc?: string;
}
class OnlineDto { @IsBoolean() online: boolean; @IsOptional() @Type(() => Number) @IsNumber() @IsLatitude() lat?: number; @IsOptional() @Type(() => Number) @IsNumber() @IsLongitude() lng?: number; }
class LocDto { @Type(() => Number) @IsLatitude() lat: number; @Type(() => Number) @IsLongitude() lng: number; }
class OtpDto { @Matches(/^[0-9]{4}$/) otp: string; }
class ReasonDto { @IsString() @MinLength(3) @MaxLength(300) reason: string; }
class StepDto { @IsIn(['pickup', 'start']) action: 'pickup' | 'start'; }
class ChatDto { @IsString() @MinLength(1) @MaxLength(500) body: string; }
class DecisionDto { @IsIn(['approved', 'rejected', 'suspended']) decision: string; @IsOptional() @IsString() @MaxLength(300) note?: string; }
type U = { id: string };

@Controller('delivery')
@UseGuards(AuthGuard)
export class DeliveryController {
  constructor(private readonly svc: DeliveryService) {}
  @Post('register') register(@CurrentUser() u: U, @Body() d: RegisterDto) { return this.svc.register(u.id, d); }
  @Post('documents') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  doc(@CurrentUser() u: U, @Body('kind') kind: string, @UploadedFile() f?: UploadedFileInfo) { return this.svc.uploadDocument(u.id, kind, f); }
  @Get('me') me(@CurrentUser() u: U) { return this.svc.me(u.id); }
  @Post('online') @HttpCode(200) online(@CurrentUser() u: U, @Body() d: OnlineDto) { return this.svc.setOnline(u.id, d.online, d.lat, d.lng); }
  @Post('location') @HttpCode(200) loc(@CurrentUser() u: U, @Body() d: LocDto) { return this.svc.updateLocation(u.id, d.lat, d.lng); }
  @Get('jobs') jobs(@CurrentUser() u: U) { return this.svc.jobs(u.id); }
  @Post('jobs/:orderId/accept') accept(@CurrentUser() u: U, @Param('orderId', new ParseUUIDPipe()) id: string) { return this.svc.accept(u.id, id); }
  @Get('current') current(@CurrentUser() u: U) { return this.svc.current(u.id); }
  @Post('current/step') @HttpCode(200) step(@CurrentUser() u: U, @Body() d: StepDto) { return this.svc.step(u.id, d.action); }
  @Post('current/deliver') @HttpCode(200) deliver(@CurrentUser() u: U, @Body() d: OtpDto) { return this.svc.deliver(u.id, d.otp); }
  @Post('current/fail') @HttpCode(200) fail(@CurrentUser() u: U, @Body() d: ReasonDto) { return this.svc.fail(u.id, d.reason); }
  @Post('current/release') @HttpCode(200) release(@CurrentUser() u: U) { return this.svc.release(u.id); }
  @Get('current/chat') chatList(@CurrentUser() u: U) { return this.svc.chatList(u.id, 'partner'); }
  @Post('current/chat') @HttpCode(200) chatSend(@CurrentUser() u: U, @Body() d: ChatDto) { return this.svc.chatSend(u.id, 'partner', d.body); }
  @Get('cash') cash(@CurrentUser() u: U) { return this.svc.cash(u.id); }
  @Get('earnings') earnings(@CurrentUser() u: U) { return this.svc.earnings(u.id); }
}

@Controller()
@UseGuards(AuthGuard)
export class TrackingController {
  constructor(private readonly svc: DeliveryService) {}
  @Get('orders/:id/tracking') tracking(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string) { return this.svc.tracking(u.id, id); }
  @Get('orders/:id/chat') chatList(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string) { return this.svc.chatList(u.id, 'customer', id); }
  @Post('orders/:id/chat') @HttpCode(200) chatSend(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: ChatDto) { return this.svc.chatSend(u.id, 'customer', d.body, id); }
}

@Controller('admin/delivery-partners')
@UseGuards(AuthGuard)
@Roles('admin')
@AdminRoles('verifier')
export class AdminDeliveryController {
  constructor(private readonly svc: DeliveryService) {}
  @Get() list() { return this.svc.partners(); }
  @Post(':id/decision') @HttpCode(200) decide(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: DecisionDto) { return this.svc.decide(u.id, id, d.decision, d.note); }
}
