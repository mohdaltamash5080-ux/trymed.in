import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, Res, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { UploadedFileInfo } from '../common/storage';
import { CareService } from './care.service';
import { CallbackDto, CallbackUpdateDto, MessageDto, PatientDto, PrescriptionDecisionDto, QuotationDto, QuoteResponseDto } from './dto';

type U = { id: string };
const uuid = () => new ParseUUIDPipe();

@Controller()
@UseGuards(AuthGuard)
export class CareController {
  constructor(private readonly svc: CareService) {}

  @Get('patients') patients(@CurrentUser() u: U) { return this.svc.patients(u.id); }
  @Post('patients') addPatient(@CurrentUser() u: U, @Body() d: PatientDto) { return this.svc.addPatient(u.id, d); }
  @Delete('patients/:id') removePatient(@CurrentUser() u: U, @Param('id', uuid()) id: string) { return this.svc.removePatient(u.id, id); }

  @Post('prescriptions') @Throttle({ default: { limit: 10, ttl: 3600_000 } })
  @UseInterceptors(FilesInterceptor('files', 5, { limits: { fileSize: 5 * 1024 * 1024, files: 5 } }))
  create(@CurrentUser() u: U, @Body() b: any, @UploadedFiles() files: UploadedFileInfo[]) { return this.svc.createPrescription(u.id, b, files); }
  @Get('prescriptions') list(@CurrentUser() u: U) { return this.svc.listMine(u.id); }
  @Get('prescriptions/:id') detail(@CurrentUser() u: U, @Param('id', uuid()) id: string) { return this.svc.detailMine(u.id, id); }
  @Post('prescriptions/:id/messages') message(@CurrentUser() u: U, @Param('id', uuid()) id: string, @Body() d: MessageDto) { return this.svc.customerMessage(u.id, id, d.body); }
  @Get('prescriptions/:id/documents/:docId/file')
  async file(@CurrentUser() u: U, @Param('id', uuid()) id: string, @Param('docId', uuid()) docId: string, @Res() res: Response) {
    const f = await this.svc.fileFor(u.id, id, docId);
    res.set({ 'Content-Type': f.mime, 'Content-Disposition': 'inline', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).send(f.buf);
  }

  @Post('quotations/:id/respond') respond(@CurrentUser() u: U, @Param('id', uuid()) id: string, @Body() d: QuoteResponseDto) { return this.svc.respondQuote(u.id, id, d.accept, !!d.acceptSubstitutes); }

  @Post('callbacks') @Throttle({ default: { limit: 5, ttl: 3600_000 } }) callback(@CurrentUser() u: U, @Body() d: CallbackDto) { return this.svc.createCallback(u.id, d); }
  @Get('callbacks') myCallbacks(@CurrentUser() u: U) { return this.svc.myCallbacks(u.id); }

  // ----- pharmacist (registered pharmacist of an approved pharmacy only) -----
  @Get('partner/prescriptions') queue(@CurrentUser() u: U, @Query('status') status?: string) { return this.svc.queue(u.id, status); }
  @Get('partner/prescriptions/:id') pDetail(@CurrentUser() u: U, @Param('id', uuid()) id: string) { return this.svc.detailForPharmacist(u.id, id); }
  @Post('partner/prescriptions/:id/decision') decide(@CurrentUser() u: U, @Param('id', uuid()) id: string, @Body() d: PrescriptionDecisionDto) { return this.svc.decide(u.id, id, d); }
  @Post('partner/prescriptions/:id/messages') pMessage(@CurrentUser() u: U, @Param('id', uuid()) id: string, @Body() d: MessageDto) { return this.svc.pharmacistMessage(u.id, id, d.body); }
  @Post('partner/prescriptions/:id/quotation') quote(@CurrentUser() u: U, @Param('id', uuid()) id: string, @Body() d: QuotationDto) { return this.svc.createQuotation(u.id, id, d); }
  @Get('partner/callbacks') cbQueue(@CurrentUser() u: U) { return this.svc.callbackQueue(u.id); }
  @Put('partner/callbacks/:id') cbUpdate(@CurrentUser() u: U, @Param('id', uuid()) id: string, @Body() d: CallbackUpdateDto) { return this.svc.callbackUpdate(u.id, id, d.status, d.note); }
}
