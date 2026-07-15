import { Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class EndpointsService {
  constructor(private readonly prisma: PrismaService) {}

  private async verifyProjectOwnership(projectId: string, orgId: string) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, orgId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    return project;
  }

  async listEndpoints(projectId: string, orgId: string) {
    await this.verifyProjectOwnership(projectId, orgId);
    return this.prisma.endpoint.findMany({
      where: { projectId },
    });
  }

  async getEndpoint(projectId: string, endpointId: string, orgId: string) {
    await this.verifyProjectOwnership(projectId, orgId);
    const endpoint = await this.prisma.endpoint.findFirst({
      where: { id: endpointId, projectId },
      include: {
        attempts: {
          orderBy: { attemptedAt: 'desc' },
          take: 10,
        },
      },
    });
    if (!endpoint) {
      throw new NotFoundException('Endpoint not found');
    }
    return endpoint;
  }

  async createEndpoint(
    projectId: string,
    orgId: string,
    dto: {
      url: string;
      description?: string;
      eventTypes: string[];
      enabled?: boolean;
      rateLimit?: number;
    },
  ) {
    await this.verifyProjectOwnership(projectId, orgId);
    const secret = `whsec_${randomBytes(32).toString('hex')}`;
    return this.prisma.endpoint.create({
      data: {
        projectId,
        url: dto.url,
        description: dto.description,
        eventTypes: dto.eventTypes,
        enabled: dto.enabled ?? true,
        rateLimit: dto.rateLimit,
        secret,
      },
    });
  }

  async updateEndpoint(
    projectId: string,
    endpointId: string,
    orgId: string,
    dto: Partial<{
      url: string;
      description: string;
      eventTypes: string[];
      enabled: boolean;
      rateLimit: number;
    }>,
  ) {
    await this.verifyProjectOwnership(projectId, orgId);
    const existing = await this.prisma.endpoint.findFirst({
      where: { id: endpointId, projectId },
    });
    if (!existing) {
      throw new NotFoundException('Endpoint not found');
    }
    return this.prisma.endpoint.update({
      where: { id: endpointId },
      data: dto,
    });
  }
}
