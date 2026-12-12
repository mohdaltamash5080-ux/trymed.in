import { Global, Module } from '@nestjs/common';
import { AdminOpsController, PaymentsController } from './payments.controller';
import { GatewayService } from './gateway.service';
import { PaymentsService } from './payments.service';

@Global()
@Module({ controllers: [PaymentsController, AdminOpsController], providers: [GatewayService, PaymentsService], exports: [PaymentsService, GatewayService] })
export class PaymentsModule {}
