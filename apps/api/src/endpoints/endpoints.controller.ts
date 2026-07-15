import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { EndpointsService } from './endpoints.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';

@Controller('projects/:projectId/endpoints')
@UseGuards(JwtAuthGuard)
export class EndpointsController {
  constructor(private readonly endpointsService: EndpointsService) {}

  @Get()
  listEndpoints(
    @Param('projectId') projectId: string,
    @CurrentUser() user: { userId: string; orgId: string },
  ) {
    return this.endpointsService.listEndpoints(projectId, user.orgId);
  }

  @Get(':endpointId')
  getEndpoint(
    @Param('projectId') projectId: string,
    @Param('endpointId') endpointId: string,
    @CurrentUser() user: { userId: string; orgId: string },
  ) {
    return this.endpointsService.getEndpoint(projectId, endpointId, user.orgId);
  }

  @Post()
  createEndpoint(
    @Param('projectId') projectId: string,
    @CurrentUser() user: { userId: string; orgId: string },
    @Body()
    body: {
      url: string;
      description?: string;
      eventTypes: string[];
      enabled?: boolean;
      rateLimit?: number;
    },
  ) {
    return this.endpointsService.createEndpoint(projectId, user.orgId, body);
  }

  @Patch(':endpointId')
  updateEndpoint(
    @Param('projectId') projectId: string,
    @Param('endpointId') endpointId: string,
    @CurrentUser() user: { userId: string; orgId: string },
    @Body()
    body: Partial<{
      url: string;
      description: string;
      eventTypes: string[];
      enabled: boolean;
      rateLimit: number;
    }>,
  ) {
    return this.endpointsService.updateEndpoint(
      projectId,
      endpointId,
      user.orgId,
      body,
    );
  }
}
