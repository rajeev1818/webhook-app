import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiKeyGuard } from '../auth/guards/api-key-guard.js';
import { CurrentProject } from '../auth/decorators/current-project.decorator.js';
import { EventsService } from './events.service.js';
import { ZodValidationPipe } from 'nestjs-zod';
import { createEventSchema } from './dto/create-event.dto.js';
import type { CreateEventDTO } from './dto/create-event.dto.js';
import { RateLimitGuard } from '../auth/guards/redis-ratelimit-guard.js';

@Controller('events')
export class EventsController {
  constructor(private readonly eventService: EventsService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(ApiKeyGuard, RateLimitGuard)
  async createEvents(
    @Body(new ZodValidationPipe(createEventSchema)) body: CreateEventDTO,
    @CurrentProject() project: { id: string },
    @Headers('idempotency-key') idempotencyKeyHeader: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const dto: CreateEventDTO = {
      ...body,
      idempotencyKey: idempotencyKeyHeader ?? body.idempotencyKey,
    };
    const { data, replayed } = await this.eventService.createEvent(
      project.id,
      dto,
    );
    if (replayed) {
      res.setHeader('Idempotent-Replayed', 'true');
    }
    return data;
  }

  @Post('attempts/:id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(ApiKeyGuard, RateLimitGuard)
  retryAttempt(
    @Param('id') id: string,
    @CurrentProject() project: { id: string },
  ) {
    return this.eventService.retryAttempt(project.id, id);
  }
}
