import { Module } from '@nestjs/common';
import { EndpointsService } from './endpoints.service.js';
import { EndpointsController } from './endpoints.controller.js';

@Module({
  providers: [EndpointsService],
  controllers: [EndpointsController],
})
export class EndpointsModule {}
