import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateEventDTO } from './dto/create-event.dto.js';
import { QueueService } from './queue.service.js';
import { RedisService } from '../redis/redis.service.js';

const IDEM_TTL_SECONDS = 24 * 60 * 60;

interface IdempotencyCache {
  payloadHash: string;
  response: object;
}

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
    private readonly redis: RedisService,
  ) {}

  private matchPattern(pattern: string, eventType: string) {
    const regex = new RegExp(
      '^' +
        pattern
          .replace(/\./g, '\\.') // Escape literal dots
          .replace(/\*\*/g, '.*') // Optional: ** matches anything including dots
          .replace(/\*/g, '[^.]+') + // * matches exactly one segment
        '$',
    );
    return regex.test(eventType);
  }

  async createEvent(
    projectId: string,
    dto: CreateEventDTO,
  ): Promise<{ data: object; replayed: boolean }> {
    const key = dto.idempotencyKey;

    if (key) {
      const redisKey = `idem:${projectId}:${key}`;
      const cached = await this.redis.client.get(redisKey);

      if (cached) {
        const parsed: IdempotencyCache = JSON.parse(cached) as IdempotencyCache;
        const incomingHash = createHash('sha256')
          .update(JSON.stringify(dto.payload))
          .digest('hex');

        if (parsed.payloadHash !== incomingHash) {
          throw new ConflictException(
            'Idempotency key reused with a different payload',
          );
        }

        return { data: parsed.response, replayed: true };
      }
    }

    try {
      const event = await this.prisma.event.create({
        data: {
          projectId,
          eventType: dto.eventType,
          payload: dto.payload,
          idempotencyKey: key ?? undefined,
        },
      });

      const enabledEndpoints = await this.prisma.endpoint.findMany({
        where: { projectId, enabled: true },
      });

      const eventMatchedEndpoints = enabledEndpoints.filter((each) =>
        each.eventTypes.some((pattern) =>
          this.matchPattern(pattern, dto.eventType),
        ),
      );

      await this.queueService.enqueueDelivery(event.id, eventMatchedEndpoints);

      if (key) {
        const redisKey = `idem:${projectId}:${key}`;
        const payloadHash = createHash('sha256')
          .update(JSON.stringify(dto.payload))
          .digest('hex');
        const cacheValue: IdempotencyCache = { payloadHash, response: event };
        await this.redis.client.set(
          redisKey,
          JSON.stringify(cacheValue),
          'EX',
          IDEM_TTL_SECONDS,
        );
      }

      return { data: event, replayed: false };
    } catch (error) {
      // Fallback for the rare race where two simultaneous requests both miss
      // the Redis cache and hit the DB unique constraint at the same moment.
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      if (error.code === 'P2002') {
        if (!key) throw error;
        const existing = await this.prisma.event.findUnique({
          where: {
            projectId_idempotencyKey: { projectId, idempotencyKey: key },
          },
        });
        return { data: existing!, replayed: true };
      }
      throw error;
    }
  }

  async retryAttempt(projectId: string, attemptId: string) {
    const attempt = await this.prisma.deliveryAttempt.findUnique({
      where: { id: attemptId },
      include: { event: { select: { projectId: true } } },
    });

    if (!attempt || attempt.event.projectId !== projectId) {
      throw new NotFoundException('Delivery attempt not found');
    }

    // Fresh delivery: brand-new job, attemptNumber resets to 1.
    const job = await this.queueService.enqueueOne(
      attempt.eventId,
      attempt.endpointId,
    );

    return { jobId: job.id };
  }
}
