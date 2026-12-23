import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { UploadedFileInfo } from '../common/storage';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { AcceptingDto, AddInventoryDto, AdjustStockDto, CsvImportDto, DeliveryModeDto, HoursDto, RadiusDto, RegisterPharmacyDto, SubmitMedicineDto, UpdateInventoryDto } from './dto';
import { PartnerService } from './partner.service';

type U = { id: string };

@Controller('partner')
@UseGuards(AuthGuard)
export class PartnerController {
  constructor(private readonly svc: PartnerService) {}

  @Post('register') @Throttle({ default: { limit: 5, ttl: 3600_000 } })
  register(@CurrentUser() u: U, @Body() d: RegisterPharmacyDto) { return this.svc.register(u.id, d); }

  @Post('documents') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  upload(@CurrentUser() u: U, @Body('kind') kind: string, @UploadedFile() file?: UploadedFileInfo) { return this.svc.uploadDocument(u.id, kind, file); }

  @Get('me') me(@CurrentUser() u: U) { return this.svc.me(u.id); }
  @Get('overview') overview(@CurrentUser() u: U) { return this.svc.overview(u.id); }
  @Get('catalogue') catalogue(@CurrentUser() u: U, @Query('q') q?: string) { return this.svc.catalogue(u.id, q); }

  @Get('popular-medicines') popular(@CurrentUser() u: U) { return this.svc.popular(u.id); }
  @Get('inventory') async inventory(@CurrentUser() u: U, @Query('q') q?: string) {
    const m = await this.svc.membership(u.id); return this.svc.inventory(m.pharmacyId, q);
  }
  @Post('medicines') @Throttle({ default: { limit: 20, ttl: 3600_000 } }) submitMedicine(@CurrentUser() u: U, @Body() d: SubmitMedicineDto) { return this.svc.submitMedicine(u.id, d); }
  @Get('medicines') mySubmissions(@CurrentUser() u: U) { return this.svc.mySubmissions(u.id); }
  @Post('inventory') add(@CurrentUser() u: U, @Body() d: AddInventoryDto) { return this.svc.addItem(u.id, d); }
  @Patch('inventory/:id') update(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: UpdateInventoryDto) { return this.svc.updateItem(u.id, id, d); }
  @Post('inventory/:id/adjust') adjust(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: AdjustStockDto) { return this.svc.adjust(u.id, id, d); }
  @Get('inventory/:id/history') history(@CurrentUser() u: U, @Param('id', new ParseUUIDPipe()) id: string) { return this.svc.history(u.id, id); }

  @Get('inventory-export.csv') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="inventory.csv"')
  exportCsv(@CurrentUser() u: U) { return this.svc.exportCsv(u.id); }
  @Post('inventory-import') import(@CurrentUser() u: U, @Body() d: CsvImportDto) { return this.svc.importCsv(u.id, d.csv); }

  @Put('hours') hours(@CurrentUser() u: U, @Body() d: HoursDto) { return this.svc.setHours(u.id, d); }
  @Put('delivery-mode') mode(@CurrentUser() u: U, @Body() d: DeliveryModeDto) { return this.svc.setDeliveryMode(u.id, d.deliveryMode); }
  @Put('delivery-radius') radius(@CurrentUser() u: U, @Body() d: RadiusDto) { return this.svc.setRadius(u.id, d.radiusM); }
  @Put('accepting') accepting(@CurrentUser() u: U, @Body() d: AcceptingDto) { return this.svc.setAccepting(u.id, d.accepting); }
}
