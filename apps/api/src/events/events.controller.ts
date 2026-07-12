import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiKeyGuard } from '../auth/guards/api-key-guard.js';
import { CurrentProject } from '../auth/decorators/current-project.decorator.js';
import { EventsService } from './events.service.js';
import { ZodValidationPipe } from 'nestjs-zod';
import { createEventSchema } from './dto/create-event.dto.js';
import type { CreateEventDTO } from './dto/create-event.dto.js';

@Controller('events')
export class EventsController {
  constructor(private readonly eventService: EventsService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(ApiKeyGuard)
  createEvents(
    @Body(new ZodValidationPipe(createEventSchema)) body: CreateEventDTO,
    @CurrentProject() project: { id: string },
  ) {
    return this.eventService.createEvent(project.id, body);
  }

  @Post('attempts/:id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(ApiKeyGuard)
  retryAttempt(
    @Param('id') id: string,
    @CurrentProject() project: { id: string },
  ) {
    return this.eventService.retryAttempt(project.id, id);
  }
}
