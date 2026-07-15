import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { DelayedError, Job } from 'bullmq';
import { randomUUID } from 'crypto';
import axios from 'axios';
import { Endpoint, Event } from 'generated/prisma/client.js';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { DeliveryJob } from '../types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { signPayload } from '../utils/signPayload.js';

const RESPONSE_BODY_CAP = 10 * 1024; // ~10KB
const REQUEST_TIMEOUT_MS = 30_000;

const INFLIGHT_TTL_S = 60;
const RATE_LIMIT_DELAY_MS = 1000;

@Processor('delivery')
export class DeliveryService extends WorkerHost {
  constructor(
    @InjectPinoLogger(DeliveryService.name)
    private readonly logger: PinoLogger,
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
  ) {
    super();
  }

  async process(job: Job<DeliveryJob>, token?: string): Promise<void> {
    const { endpointId, eventId } = job.data;
    const jobAttempts = job.attemptsMade + 1;
    const traceId = randomUUID();

    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
    });
    const endpoint = await this.prisma.endpoint.findUnique({
      where: { id: endpointId },
    });

    // Non-retryable: the event/endpoint is gone or the endpoint was disabled.
    if (!event || !endpoint) {
      this.logger.warn(
        { traceId, eventId, endpointId, jobId: job.id },
        'Event or endpoint not found — dropping job',
      );
      return;
    }
    if (!endpoint.enabled) {
      this.logger.info(
        { traceId, eventId, endpointId },
        'Endpoint disabled — skipping job',
      );
      return;
    }

    // Outbound concurrency cap: don't hammer a customer's endpoint with more
    // value atomically, so we compare that — never a separate GET.
    const inflightKey = `endpoint:${endpointId}:inflight`;
    const inflight = await this.redisService.client.incr(inflightKey);
    await this.redisService.client.expire(inflightKey, INFLIGHT_TTL_S);

    if (inflight > endpoint.rateLimit) {
      // Over the cap: release the slot we just claimed, defer the job
      await this.redisService.client.decr(inflightKey);
      this.logger.info(
        { traceId, eventId, endpointId, inflight },
        'Rate limit exceeded — delaying job',
      );
      await job.moveToDelayed(Date.now() + RATE_LIMIT_DELAY_MS, token);
      throw new DelayedError();
    }

    try {
      await this.deliver(event, endpoint, jobAttempts, traceId);
    } finally {
      // Always release the slot — success, failure, or retryable throw.
      await this.redisService.client.decr(inflightKey);
    }
  }

  private async deliver(
    event: Event,
    endpoint: Endpoint,
    jobAttempts: number,
    traceId: string,
  ): Promise<void> {
    const { id: eventId } = event;
    const { id: endpointId } = endpoint;
    const ctx = { traceId, eventId, endpointId, attempt: jobAttempts };

    this.logger.info(ctx, 'Delivering event to endpoint');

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
        this.logger.info(
          { ...ctx, statusCode: status, durationMs },
          'Delivery succeeded',
        );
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
        this.logger.warn(
          { ...ctx, statusCode: status, durationMs },
          'Delivery failed — non-retryable',
        );
        return;
      }

      // 5xx, 408, 429 → retryable. Persist RETRYING, then throw so BullMQ retries.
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
      this.logger.warn(
        { ...ctx, statusCode: status, durationMs },
        'Delivery failed — will retry',
      );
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
      this.logger.warn(
        { ...ctx, durationMs, errorMessage },
        'Delivery failed — network error, will retry',
      );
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

    this.logger.error(
      { eventId, endpointId, attemptId: terminal.id },
      'All retries exhausted — delivery dead-lettered',
    );
  }
}
