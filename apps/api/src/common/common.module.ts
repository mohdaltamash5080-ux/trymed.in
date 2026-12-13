import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage';
import { DispatchService, RoutingService } from './dispatch';

@Global()
@Module({ providers: [StorageService, RoutingService, DispatchService], exports: [StorageService, RoutingService, DispatchService] })
export class CommonModule {}
