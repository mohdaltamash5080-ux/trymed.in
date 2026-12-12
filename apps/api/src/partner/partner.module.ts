import { Module } from '@nestjs/common';
import { AdminController } from '../admin/admin.controller';
import { PartnerController } from './partner.controller';
import { PartnerService } from './partner.service';

@Module({ controllers: [PartnerController, AdminController], providers: [PartnerService] })
export class PartnerModule {}
