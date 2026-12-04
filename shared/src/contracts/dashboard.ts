import { z } from 'zod';
import { REG_CATEGORIES } from '../enums.js';
import { GiftPointDto } from './gifts.js';

const count = z.number().int().nonnegative();
export const DashboardQuery = z.object({ dayId: z.uuid().optional() });

const BreakPerson = z.object({ id: z.uuid(), name: z.string(), until: z.string() });

export const DashboardResponse = z.object({
  updatedAt: z.iso.datetime(),
  today: z.iso.date(),
  registrations: z.object({ total: count, byCategory: z.record(z.enum(REG_CATEGORIES), count) }),
  windowMin: count,
  days: z.array(z.object({ id: z.uuid(), date: z.iso.date(), label: z.string() })),
  staffingDayId: z.uuid().nullable(),
  stations: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      room: z.string(),
      entries: count.nullable(),
      capacity: count.nullable(),
      status: z.enum(['busy', 'quiet', 'ok']).nullable(),
      onDuty: count,
      onBreak: z.array(BreakPerson),
    }),
  ),
  onBreakWithoutStation: z.array(BreakPerson),
  gifts: z.array(GiftPointDto),
});
export type DashboardResponse = z.infer<typeof DashboardResponse>;
