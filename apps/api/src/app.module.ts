import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { RemindersService } from './notifications/reminders.service';
import { CommonModule } from './common/common.module';
import { DbModule } from './db/db.module';
import { AuthModule } from './auth/auth.module';
import { AddressesModule } from './addresses/addresses.module';
import { PharmaciesModule } from './pharmacies/pharmacies.module';
import { MedicinesModule } from './medicines/medicines.module';
import { PartnerModule } from './partner/partner.module';
import { AgreementsModule } from './agreements/agreements.module';
import { PhotosModule } from './photos/photos.module';
import { CareModule } from './care/care.module';
import { OrdersModule } from './orders/orders.module';
import { DeliveryModule } from './delivery/delivery.module';
import { PaymentsModule } from './payments/payments.module';
import { SettingsModule } from './settings/settings.service';
import { AdminModule } from './admin/admin.module';
import { SupportModule } from './support/support.module';
import { NotificationsModule } from './notifications/notifications.service';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    CommonModule, DbModule, AuthModule, AddressesModule, PharmaciesModule, MedicinesModule, PartnerModule, AgreementsModule, PhotosModule, CareModule, OrdersModule, PaymentsModule, DeliveryModule, SettingsModule, AdminModule, SupportModule, NotificationsModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }, RemindersService],
})
export class AppModule {}
