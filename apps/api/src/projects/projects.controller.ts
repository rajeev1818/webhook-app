import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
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

  @Get(':id')
  async getProject(
    @Param('id') id: string,
    @CurrentUser() user: { userId: string; orgId: string },
  ) {
    const project = await this.projectsService.getProject(id, user.orgId);
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    return project;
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
