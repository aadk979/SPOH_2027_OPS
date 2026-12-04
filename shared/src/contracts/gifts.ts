import { z } from 'zod';
import { StationDto } from './stations.js';

const quantity = z.number().int().min(1).max(1_000_000);
const requestId = { clientId: z.uuid() };

export const GiftPointParams = z.object({ id: z.uuid() });
export const GiftPointInput = z.object({
  ...requestId,
  stationId: z.uuid(),
  giftName: z.string().trim().min(1).max(80),
  initial: z.number().int().min(0).max(1_000_000),
});
export type GiftPointInput = z.infer<typeof GiftPointInput>;

export const GiftAction = z.discriminatedUnion('kind', [
  z.object({ ...requestId, kind: z.literal('redeem'), quantity }),
  z.object({ ...requestId, kind: z.literal('restock'), quantity }),
  z.object({
    ...requestId,
    kind: z.literal('correct'),
    quantity: z
      .number()
      .int()
      .min(-1_000_000)
      .max(1_000_000)
      .refine((value) => value !== 0, 'Enter a non-zero adjustment.'),
    reason: z.string().trim().min(1).max(240),
  }),
  z.object({ ...requestId, kind: z.literal('transfer'), quantity, destinationId: z.uuid() }),
  z.object({ ...requestId, kind: z.literal('close') }),
]);
export type GiftAction = z.infer<typeof GiftAction>;

export const GiftPointDto = z.object({
  id: z.uuid(),
  stationId: z.uuid(),
  stationName: z.string(),
  giftName: z.string(),
  remaining: z.number().int(),
  supplied: z.number().int(),
  lowStock: z.boolean(),
  closed: z.boolean(),
  stationActive: z.boolean(),
});
export type GiftPointDto = z.infer<typeof GiftPointDto>;

export const GiftsResponse = z.object({
  stations: z.array(StationDto.extend({ canManage: z.boolean() })),
  points: z.array(GiftPointDto),
});
export type GiftsResponse = z.infer<typeof GiftsResponse>;

export const GiftActionResponse = z.object({ undoUntil: z.iso.datetime().nullable() });
export type GiftActionResponse = z.infer<typeof GiftActionResponse>;
