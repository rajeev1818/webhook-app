import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import axios from 'axios';
import { DeliveryJob } from '../types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { signPayload } from '../utils/signPayload.js';

const RESPONSE_BODY_CAP = 10 * 1024; // ~10KB
const REQUEST_TIMEOUT_MS = 30_000;

@Processor('delivery')
export class DeliveryService extends WorkerHost {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<DeliveryJob>): Promise<void> {
    const { endpointId, eventId } = job.data;
    const jobAttempts = job.attemptsMade + 1;

    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
    });
    const endpoint = await this.prisma.endpoint.findUnique({
      where: { id: endpointId },
    });

    // Non-retryable: the event/endpoint is gone or the endpoint was disabled.
    if (!event || !endpoint) {
      console.log(`Event or endpoint not found for job ${job.id}`);
      return;
    }
    if (!endpoint.enabled) {
      console.log(`Endpoint ${endpointId} disabled, skipping job ${job.id}`);
      return;
    }

    const attempt = await this.prisma.deliveryAttempt.create({
      data: {
        eventId,
        endpointId,
        status: 'PENDING',
        attemptNumber: jobAttempts,
      },
    });

    const startTime = Date.now();

    try {
      const rawBody = JSON.stringify(event.payload ?? '');
      const timestamp = Math.floor(startTime / 1000).toString();
      const hmac = signPayload(endpoint.secret, timestamp, rawBody);
      const response = await axios.post(endpoint.url, rawBody, {
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Id': eventId,
          'X-Webhook-Timestamp': timestamp,
          'X-Webhook-Signature': `v1=${hmac}`,
        },
        timeout: REQUEST_TIMEOUT_MS,
        // Never throw on HTTP status — we branch on it ourselves below.
        // A thrown error then means only a network error or timeout.
        validateStatus: () => true,
      });

      const durationMs = Date.now() - startTime;
      const status = response.status;
      const body =
        typeof response.data === 'string'
          ? response.data
          : JSON.stringify(response.data ?? '');
      const responseBody = body.slice(0, RESPONSE_BODY_CAP);

      // 2xx → success.
      if (status >= 200 && status < 300) {
        await this.prisma.deliveryAttempt.update({
          where: { id: attempt.id },
          data: {
            status: 'SUCCESS',
            statusCode: status,
            responseBody,
            durationMs,
          },
        });
        return;
      }

      // 4xx (except 408/429) → client is wrong, retrying won't help.
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
        await this.prisma.deliveryAttempt.update({
          where: { id: attempt.id },
          data: {
            status: 'FAILED',
            statusCode: status,
            responseBody,
            durationMs,
            errorMessage: `Non-retryable HTTP ${status}`,
          },
        });
        return;
      }

      // 5xx, 408, 429 → retryable. Persist RETRYING, then throw so BullMQ

      await this.prisma.deliveryAttempt.update({
        where: { id: attempt.id },
        data: {
          status: 'RETRYING',
          statusCode: status,
          responseBody,
          durationMs,
          errorMessage: `Retryable HTTP ${status}`,
        },
      });
      throw new Error(`Delivery failed with retryable status ${status}`);
    } catch (error) {
      // Re-throw the RETRYING error raised in the HTTP-status branch above;
      // its DB update already ran, so just propagate to trigger the retry.
      if (
        error instanceof Error &&
        error.message.startsWith('Delivery failed with retryable status')
      ) {
        throw error;
      }
      // Otherwise: network error or timeout → retryable.
      const durationMs = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown network error';

      await this.prisma.deliveryAttempt.update({
        where: { id: attempt.id },
        data: { status: 'RETRYING', durationMs, errorMessage },
      });
      throw error;
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<DeliveryJob>): Promise<void> {
    // This fires on EVERY failed attempt. Only act once retries are exhausted.
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < maxAttempts) {
      return;
    }

    const { eventId, endpointId } = job.data;

    const terminal = await this.prisma.deliveryAttempt.findFirst({
      where: { eventId, endpointId },
      orderBy: { attemptedAt: 'desc' },
    });
    if (!terminal) {
      return;
    }

    await this.prisma.deliveryAttempt.update({
      where: { id: terminal.id },
      data: { status: 'DEAD_LETTERED' },
    });
  }
}
