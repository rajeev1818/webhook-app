import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateEventDTO } from './dto/create-event.dto.js';
import type { ListEventsDTO } from './dto/list-events.dto.js';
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
    @InjectPinoLogger(EventsService.name)
    private readonly logger: PinoLogger,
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
          this.logger.warn(
            { projectId, idempotencyKey: key },
            'Idempotency key reused with a different payload',
          );
          throw new ConflictException(
            'Idempotency key reused with a different payload',
          );
        }

        this.logger.info(
          { projectId, idempotencyKey: key },
          'Idempotency cache hit — returning cached response',
        );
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

      this.logger.info(
        {
          projectId,
          eventId: event.id,
          eventType: event.eventType,
          endpointCount: eventMatchedEndpoints.length,
        },
        'Event created and queued for delivery',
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

  async listEvents(projectId: string, dto: ListEventsDTO) {
    const { limit, cursor, eventType, from, to } = dto;

    const where: {
      projectId: string;
      eventType?: string;
      receivedAt?: { gte?: Date; lte?: Date };
      OR?: { receivedAt?: Date | { lt: Date }; id?: { lt: string } }[];
    } = {
      projectId,
      ...(eventType ? { eventType } : {}),
      ...(from || to
        ? {
            receivedAt: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
    };

    if (cursor) {
      const decoded = this.decodeCursor(cursor);
      where.OR = [
        { receivedAt: { lt: decoded.receivedAt } },
        { receivedAt: decoded.receivedAt, id: { lt: decoded.id } },
      ];
    }

    // Fetch one extra to detect whether a next page exists.
    const rows = await this.prisma.event.findMany({
      where,
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore
      ? this.encodeCursor(items[items.length - 1])
      : null;

    return { data: items, nextCursor };
  }

  async getEvent(projectId: string, eventId: string) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: { attempts: { orderBy: { attemptedAt: 'asc' } } },
    });

    if (!event || event.projectId !== projectId) {
      throw new NotFoundException('Event not found');
    }

    return event;
  }

  async replayEvent(projectId: string, eventId: string) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
    });

    if (!event || event.projectId !== projectId) {
      throw new NotFoundException('Event not found');
    }

    const enabledEndpoints = await this.prisma.endpoint.findMany({
      where: { projectId, enabled: true },
    });

    const matched = enabledEndpoints.filter((ep) =>
      ep.eventTypes.some((pattern) =>
        this.matchPattern(pattern, event.eventType),
      ),
    );

    this.logger.info(
      { projectId, eventId, eventType: event.eventType, endpointCount: matched.length },
      'Event replay queued',
    );

    await this.queueService.enqueueDelivery(event.id, matched);

    return { queued: matched.length };
  }

  async getAttempt(projectId: string, attemptId: string) {
    const attempt = await this.prisma.deliveryAttempt.findUnique({
      where: { id: attemptId },
      include: {
        event: { select: { projectId: true, eventType: true, payload: true } },
        endpoint: { select: { url: true, description: true } },
      },
    });

    if (!attempt || attempt.event.projectId !== projectId) {
      throw new NotFoundException('Delivery attempt not found');
    }

    return attempt;
  }

  private encodeCursor(event: { receivedAt: Date; id: string }): string {
    return Buffer.from(
      JSON.stringify({ receivedAt: event.receivedAt.toISOString(), id: event.id }),
    ).toString('base64url');
  }

  private decodeCursor(cursor: string): { receivedAt: Date; id: string } {
    const raw = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as { receivedAt: string; id: string };
    return { receivedAt: new Date(raw.receivedAt), id: raw.id };
  }
}
