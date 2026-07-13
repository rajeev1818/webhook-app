import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import * as bcrypt from 'bcrypt';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const apiKey = request.headers.authorization?.split(' ')[1];
    if (!apiKey) {
      throw new UnauthorizedException('API key is missing');
    }
    const keyPrefix = apiKey.slice(0, 12);

    const project = await this.prisma.apiKey.findFirst({
      where: {
        keyPrefix,
        revokedAt: null,
      },
      include: {
        project: true,
      },
    });

    if (!project) {
      throw new UnauthorizedException('Unauthorized');
    }

    const validApiKey = await bcrypt.compare(apiKey, project.keyHash);
    if (!validApiKey) {
      throw new UnauthorizedException('Invalid Api key');
    }
    request.project = project.project;
    request.apiKeyId = project.id;
    this.prisma.apiKey.update({
      where: { id: project.id },
      data: { lastUsedAt: new Date() },
    });

    return true;
  }
}
