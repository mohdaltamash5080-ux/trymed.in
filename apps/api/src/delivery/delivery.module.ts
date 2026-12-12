import { Module } from '@nestjs/common';
import { AdminDeliveryController, DeliveryController, TrackingController } from './delivery.controller';
import { DeliveryService } from './delivery.service';
import { LiveGateway } from './live.gateway';

@Module({ controllers: [DeliveryController, TrackingController, AdminDeliveryController], providers: [DeliveryService, LiveGateway] })
export class DeliveryModule {}
