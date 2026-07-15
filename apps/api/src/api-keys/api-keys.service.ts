import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  async createApiKey(projectId: string, name: string, orgId: string) {
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        orgId,
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    const raw = `whk_${randomBytes(24).toString('base64url')}`;

    const prefix = raw.slice(0, 12);
    const keyHash = await bcrypt.hash(raw, 10);

    const apiKey = await this.prisma.apiKey.create({
      data: {
        projectId,
        name,
        keyPrefix: prefix,
        keyHash,
      },
    });

    return {
      id: apiKey.id,
      name: apiKey.name,
      prefix: apiKey.keyPrefix,
      createdAt: apiKey.createdAt,
      key: raw,
    };
  }

  async listApiKeys(projectId: string, orgId: string) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, orgId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    return this.prisma.apiKey.findMany({
      where: { projectId, revokedAt: null },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        createdAt: true,
        lastUsedAt: true,
      },
    });
  }

  async revokeApiKey(keyId: string, orgId: string) {
    const apiKey = await this.prisma.apiKey.findFirst({
      where: { id: keyId },
      include: { project: { select: { orgId: true } } },
    });
    if (!apiKey || apiKey.project.orgId !== orgId) {
      throw new NotFoundException('API key not found');
    }
    return this.prisma.apiKey.update({
      where: { id: keyId },
      data: { revokedAt: new Date() },
    });
  }
}
