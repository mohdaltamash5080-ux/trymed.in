import { Module } from '@nestjs/common';
import { CareController } from './care.controller';
import { CareService } from './care.service';
import { OrdersModule } from '../orders/orders.module';

@Module({ imports: [OrdersModule], controllers: [CareController], providers: [CareService], exports: [CareService] })
export class CareModule {}
