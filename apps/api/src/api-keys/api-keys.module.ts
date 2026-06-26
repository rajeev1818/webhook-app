import { Module } from '@nestjs/common';
import { ApiKeysService } from './api-keys.service.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ApiKeysController } from './api-keys.controller.js';

@Module({
  imports: [PrismaModule],
  providers: [ApiKeysService],
  controllers: [ApiKeysController],
})
export class ApiKeysModule {}
