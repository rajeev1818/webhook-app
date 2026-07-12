import { Module } from '@nestjs/common';
import { EventsService } from './events.service.js';
import { EventsController } from './events.controller.js';
import { QueueService } from './queue.service.js';
import { BullModule } from '@nestjs/bullmq';

@Module({
  providers: [EventsService, QueueService],
  controllers: [EventsController],
  imports: [BullModule.registerQueue({ name: 'delivery' })],
})
export class EventsModule {}
