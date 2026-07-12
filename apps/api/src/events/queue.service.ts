import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';
import { Endpoint } from 'generated/prisma/client.js';

const DELIVERY_JOB_OPTIONS: JobsOptions = {
  attempts: 6,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnFail: false,
  removeOnComplete: { age: 86400, count: 10000 },
};

@Injectable()
export class QueueService {
  constructor(@InjectQueue('delivery') private deliveryQueue: Queue) {}

  async enqueueDelivery(eventId: string, endpoints: Endpoint[]) {
    for (const endpoint of endpoints) {
      await this.enqueueOne(eventId, endpoint.id);
    }
  }

  async enqueueOne(eventId: string, endpointId: string) {
    return this.deliveryQueue.add(
      'endpoint',
      { eventId, endpointId, attemptNumber: 1 },
      DELIVERY_JOB_OPTIONS,
    );
  }
}
