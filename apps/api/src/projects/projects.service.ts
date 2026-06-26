import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ProjectsService {
  constructor(private readonly prismaService: PrismaService) {}
  async createProject(data: { orgId: string; name: string }) {
    const project = await this.prismaService.project.create({
      data,
    });
    return project;
  }
  async listProjects(orgId: string) {
    const projects = await this.prismaService.project.findMany({
      where: {
        orgId,
      },
    });
    return projects;
  }
  async getProject(id: string, orgId: string) {
    const project = await this.prismaService.project.findFirst({
      where: {
        id,
        orgId,
      },
    });
    return project;
  }
}
