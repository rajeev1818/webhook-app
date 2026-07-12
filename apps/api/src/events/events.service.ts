import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateEventDTO } from './dto/create-event.dto.js';
import { QueueService } from './queue.service.js';

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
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
  async createEvent(projectId: string, dto: CreateEventDTO) {
    try {
      const event = await this.prisma.event.create({
        data: {
          projectId,
          eventType: dto.eventType,
          payload: dto.payload,
          idempotencyKey: dto.idempotencyKey ?? undefined,
        },
      });

      const enabledEndpoints = await this.prisma.endpoint.findMany({
        where: {
          projectId,
          enabled: true,
        },
      });

      const eventMatchedEndpoints = enabledEndpoints.filter((each) => {
        return each.eventTypes.some((pattern) =>
          this.matchPattern(pattern, dto.eventType),
        );
      });

      await this.queueService.enqueueDelivery(event.id, eventMatchedEndpoints);

      return event;
    } catch (error) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      if (error.code === 'P2002') {
        if (!dto.idempotencyKey) throw error;
        return await this.prisma.event.findUnique({
          where: {
            projectId_idempotencyKey: {
              projectId,
              idempotencyKey: dto.idempotencyKey,
            },
          },
        });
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
