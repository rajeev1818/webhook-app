import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiKeysService } from './api-keys.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';

@Controller('api-keys')
@UseGuards(JwtAuthGuard)
export class ApiKeysController {
  constructor(private readonly apiKeysService: ApiKeysService) {}

  @Get()
  listApiKeys(
    @Query('projectId') projectId: string,
    @CurrentUser() user: { userId: string; orgId: string },
  ) {
    return this.apiKeysService.listApiKeys(projectId, user.orgId);
  }

  @Post()
  create(
    @Body() body: { projectId: string; name: string },
    @CurrentUser() user: { userId: string; orgId: string },
  ) {
    return this.apiKeysService.createApiKey(
      body.projectId,
      body.name,
      user.orgId,
    );
  }

  @Delete(':id')
  revokeApiKey(
    @Param('id') id: string,
    @CurrentUser() user: { userId: string; orgId: string },
  ) {
    return this.apiKeysService.revokeApiKey(id, user.orgId);
  }
}
