import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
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
import { listEventsSchema } from './dto/list-events.dto.js';
import type { ListEventsDTO } from './dto/list-events.dto.js';
import { RateLimitGuard } from '../auth/guards/redis-ratelimit-guard.js';

@Controller('events')
@UseGuards(ApiKeyGuard, RateLimitGuard)
export class EventsController {
  constructor(private readonly eventService: EventsService) {}

  @Get()
  listEvents(
    @Query(new ZodValidationPipe(listEventsSchema)) query: ListEventsDTO,
    @CurrentProject() project: { id: string },
  ) {
    return this.eventService.listEvents(project.id, query);
  }

  @Get(':id')
  getEvent(@Param('id') id: string, @CurrentProject() project: { id: string }) {
    return this.eventService.getEvent(project.id, id);
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async createEvent(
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

  @Post(':id/replay')
  @HttpCode(HttpStatus.ACCEPTED)
  replayEvent(
    @Param('id') id: string,
    @CurrentProject() project: { id: string },
  ) {
    return this.eventService.replayEvent(project.id, id);
  }
}
