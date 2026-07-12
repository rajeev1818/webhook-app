import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { DeliveryService } from './delivery.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: 'delivery' })],
  providers: [DeliveryService],
})
export class DeliveryModule {}
