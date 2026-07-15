import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiKeyGuard } from '../auth/guards/api-key-guard.js';
import { CurrentProject } from '../auth/decorators/current-project.decorator.js';
import { EventsService } from './events.service.js';
import { RateLimitGuard } from '../auth/guards/redis-ratelimit-guard.js';

@Controller('attempts')
@UseGuards(ApiKeyGuard, RateLimitGuard)
export class AttemptsController {
  constructor(private readonly eventService: EventsService) {}

  @Get(':id')
  getAttempt(
    @Param('id') id: string,
    @CurrentProject() project: { id: string },
  ) {
    return this.eventService.getAttempt(project.id, id);
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  retryAttempt(
    @Param('id') id: string,
    @CurrentProject() project: { id: string },
  ) {
    return this.eventService.retryAttempt(project.id, id);
  }
}
