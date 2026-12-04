import { and, asc, eq, gte, isNull, lt, lte, sql } from 'drizzle-orm';
import {
  pickDefaultDay,
  REG_CATEGORIES,
  sgtDayBounds,
  type DashboardResponse,
  type RegCategory,
} from '@spoh/shared';
import type { Db } from '../../db/client.js';
import { footfall, registration, station } from '../../db/schema/index.js';
import type { AppDeps } from '../../deps.js';
import { getAppConfig, listEventDays } from '../config/app-config.js';
import { board } from '../deployment/deployment.service.js';
import { giftStock } from '../gifts/stock.js';

async function registrationsToday(db: Db, start: Date, end: Date) {
  const rows = await db
    .select({
      category: registration.category,
      total: sql<number>`count(*)`.mapWith(Number),
    })
    .from(registration)
    .where(
      and(
        gte(registration.recordedAt, start),
        lt(registration.recordedAt, end),
        isNull(registration.voidedAt),
      ),
    )
    .groupBy(registration.category);
  const byCategory = Object.fromEntries(REG_CATEGORIES.map((category) => [category, 0])) as Record<
    RegCategory,
    number
  >;
  let total = 0;
  for (const row of rows) {
    byCategory[row.category] = row.total;
    total += row.total;
  }
  return { total, byCategory };
}

async function recentEntries(db: Db, now: Date, minutes: number) {
  const rows = await db
    .select({
      stationId: footfall.stationId,
      entries: sql<number>`sum(${footfall.count})`.mapWith(Number),
    })
    .from(footfall)
    .where(
      and(
        gte(footfall.recordedAt, new Date(now.getTime() - minutes * 60_000)),
        lte(footfall.recordedAt, now),
        isNull(footfall.voidedAt),
      ),
    )
    .groupBy(footfall.stationId);
  return new Map(rows.map((row) => [row.stationId, row.entries]));
}

function roomStatus(entries: number | null, capacity: number | null, busy: number, quiet: number) {
  if (entries === null || !capacity) return null;
  if (entries * 100 > capacity * busy) return 'busy';
  if (entries * 100 < capacity * quiet) return 'quiet';
  return 'ok';
}

export async function dashboard(
  { db, clock }: AppDeps,
  dayId?: string,
): Promise<DashboardResponse> {
  const now = clock.now();
  const { date, start, end } = sgtDayBounds(now);
  const [config, days, stations, registrations] = await Promise.all([
    getAppConfig(db),
    listEventDays(db),
    db
      .select()
      .from(station)
      .where(eq(station.active, true))
      .orderBy(asc(station.sortOrder), asc(station.name)),
    registrationsToday(db, start, end),
  ]);
  const staffingDay = days.find((day) => day.id === dayId) ?? pickDefaultDay(days, date);
  const [entries, people, gifts] = await Promise.all([
    recentEntries(db, now, config.busyWindowMin),
    staffingDay ? board(db, now, staffingDay.id) : [],
    giftStock(db, config.lowStockPct),
  ]);

  const activeStationIds = new Set(stations.map((target) => target.id));
  const breakPeople = people.flatMap(({ id, name, stationId, onBreakUntil }) =>
    onBreakUntil ? [{ id, name, stationId, until: onBreakUntil }] : [],
  );

  return {
    updatedAt: now.toISOString(),
    today: date,
    registrations,
    windowMin: config.busyWindowMin,
    days: days.map(({ id, date, label }) => ({ id, date, label })),
    staffingDayId: staffingDay?.id ?? null,
    stations: stations.map((target) => {
      const assigned = people.filter((person) => person.stationId === target.id);
      const onBreak = breakPeople.filter((person) => person.stationId === target.id);
      const countsFootfall = target.kind === 'counting' || target.kind === 'counselling';
      const count = countsFootfall ? (entries.get(target.id) ?? 0) : null;
      return {
        id: target.id,
        name: target.name,
        room: target.room,
        entries: count,
        capacity: countsFootfall ? target.capacity : null,
        status: roomStatus(count, target.capacity, config.busyPct, config.quietPct),
        onDuty: assigned.length - onBreak.length,
        onBreak,
      };
    }),
    onBreakWithoutStation: breakPeople.filter(
      (person) => !person.stationId || !activeStationIds.has(person.stationId),
    ),
    gifts,
  };
}
