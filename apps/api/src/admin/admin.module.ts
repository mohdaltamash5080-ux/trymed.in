import { Module } from '@nestjs/common';
import { AdminCatalogueController } from './admin-catalogue.controller';
import { AdminStaffController } from './admin-staff.controller';
import { AdminBulkController } from './admin-bulk.controller';
import { AdminOpsService } from './admin-ops.service';
import { AdminAnalyticsController, AdminSettingsController, AdminSettlementsController, PartnerSettlementsController, AdminCodController } from './admin-ops.controller';

@Module({ controllers: [AdminAnalyticsController, AdminSettingsController, AdminSettlementsController, PartnerSettlementsController, AdminCodController, AdminStaffController, AdminCatalogueController, AdminBulkController], providers: [AdminOpsService] })
export class AdminModule {}
