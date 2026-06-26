import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ProjectsService } from './projects.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';

@UseGuards(JwtAuthGuard)
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  getAllProjects(@CurrentUser() user: { userId: string; orgId: string }) {
    return this.projectsService.listProjects(user.orgId);
  }
  @Post()
  createProject(
    @CurrentUser() user: { userId: string; orgId: string },
    @Body() body: { name: string },
  ) {
    return this.projectsService.createProject({
      orgId: user.orgId,
      name: body.name,
    });
  }
}
