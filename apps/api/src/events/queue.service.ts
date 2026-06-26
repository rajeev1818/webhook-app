import { Injectable } from '@nestjs/common';

@Injectable()
export class QueueService {
  enqueueDelivery(delivery: any[]) {
    console.log(delivery);
  }
}
