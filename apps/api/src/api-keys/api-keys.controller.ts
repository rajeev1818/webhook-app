import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiKeysService } from './api-keys.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';

@Controller('api-keys')
@UseGuards(JwtAuthGuard)
export class ApiKeysController {
  constructor(private readonly apiKeysService: ApiKeysService) {}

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
}
