import { z } from 'zod';

export const createEventSchema = z.object({
  eventType: z.string(),
  payload: z.record(z.string(), z.any()),
  idempotencyKey: z.string().optional(),
});

export type CreateEventDTO = z.infer<typeof createEventSchema>;
