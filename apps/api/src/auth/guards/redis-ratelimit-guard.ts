import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { RedisService } from '../../redis/redis.service.js';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly redisService: RedisService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { apiKeyId?: string }>();
    const response = context.switchToHttp().getResponse<Response>();

    const apiKeyId = request.apiKeyId;
    if (!apiKeyId) {
      return false;
    }

    const key = `rate_limit:${apiKeyId}`;
    const capacity = 10;
    const refillRate = 5;
    const ttl = 60;

    const [allowed, tokens] = await this.redisService.rateLimit(
      key,
      capacity,
      refillRate,
      ttl,
    );

    if (allowed === 0) {
      // Seconds until the next whole token refills.
      const retryAfter = Math.ceil((1 - parseFloat(tokens)) / refillRate);
      response.setHeader('Retry-After', retryAfter);
      throw new HttpException(
        'Too Many Requests',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
