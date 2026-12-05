/**
 * Local trial acceptance check (NFR-P-1..3 and NFR-R-1).
 * Uses an empty, disposable Postgres database and a loopback-only HTTP listener.
 * The normal help and sign-in journeys are covered separately by Playwright.
 */
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { eq, sql } from 'drizzle-orm';
import type { FootfallSummary, RegistrationSummary } from '@spoh/shared';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { connectDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { assignment, authToken, eventDay, person, station } from '../src/db/schema/index.js';
import { seedDefaults } from '../src/db/seed.js';
import { systemClock } from '../src/deps.js';
import { CapturingEmailSender } from '../src/email/index.js';
import { generateSessionToken, hashToken } from '../src/lib/crypto.js';

const USERS = 150;
const ADMINS = 5;
const TAPS_PER_SECOND = 20;
const SECONDS = 60;
const POLL_MS = 10_000;

function databaseUrl() {
  const input = process.env.TRIAL_DATABASE_URL;
  if (!input) throw new Error('Set TRIAL_DATABASE_URL to an empty local spoh_trial_* database.');
  const url = new URL(input);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !/^\/spoh_trial_[a-z0-9_]+$/.test(url.pathname) ||
    url.search
  ) {
    throw new Error('Use a loopback Postgres URL for a disposable spoh_trial_* database.');
  }
  return input;
}

async function fixtures(db: Db) {
  await seedDefaults(db);
  const [day] = await db.select().from(eventDay).orderBy(eventDay.date).limit(1);
  const [booth] = await db.select().from(station).where(eq(station.name, 'Sign-Up Booth'));
  const [room] = await db.select().from(station).where(eq(station.name, 'Welcome Lounge'));
  if (!day || !booth || !room) throw new Error('Expected seeded day and stations.');

  const users = Array.from({ length: USERS }, (_, index) => ({
    id: randomUUID(),
    token: generateSessionToken(),
    deviceId: randomUUID(),
    admin: index < ADMINS,
  }));
  await db.transaction(async (tx) => {
    await tx.insert(person).values(
      users.map((user, index): typeof person.$inferInsert => ({
        id: user.id,
        name: `Trial test user ${index + 1}`,
        email: `load-${index + 1}@example.test`,
        rank: user.admin ? 'deputy' : 'volunteer',
        team: 'Room Ushers',
        availableDayIds: [day.id],
      })),
    );
    await tx.insert(authToken).values(
      users.map((user): typeof authToken.$inferInsert => ({
        kind: 'session',
        personId: user.id,
        tokenHash: hashToken(user.token),
        expiresAt: new Date(Date.now() + 10 * 60_000),
      })),
    );
    await tx.insert(assignment).values(
      users.map((user, index) => ({
        personId: user.id,
        dayId: day.id,
        stationId: index % 2 === 0 ? booth.id : room.id,
        effectiveFrom: new Date(`${day.date}T00:00:00+08:00`),
      })),
    );
  });
  return { users, booth, room, day };
}

function p95(values: number[]) {
  values.sort((a, b) => a - b);
  return values[Math.ceil(values.length * 0.95) - 1] ?? Infinity;
}

async function exercise(
  base: string,
  { users, booth, room, day }: Awaited<ReturnType<typeof fixtures>>,
) {
  const writeTimes: number[] = [];
  const dashboardTimes: number[] = [];
  const failures: string[] = [];
  let scheduled = 0;

  async function call<T>(path: string, token: string, body?: object): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${base}/api${path}`, {
      headers,
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(5_000),
    });
    const result = (await response.json()) as T;
    if (!response.ok) throw new Error(`${path} returned ${response.status}`);
    return result;
  }

  const dashboardPath = `/dashboard?dayId=${day.id}`;
  const reads = users.map(({ token, admin }) => async () => {
    const start = performance.now();
    await call(admin ? dashboardPath : '/duty/me', token);
    if (admin) dashboardTimes.push(performance.now() - start);
  });
  const writers = users.slice(ADMINS, ADMINS + TAPS_PER_SECOND);

  function tap(index: number, duplicate: boolean) {
    const actor = writers[index]!;
    const registration = index % 2 === 0;
    const clientId = randomUUID();
    const body = {
      stationId: registration ? booth.id : room.id,
      deviceId: actor.deviceId,
      records: [
        registration ? { clientId, category: 'sec4' } : { clientId, variant: 'entry', count: 1 },
      ],
    };
    const endpoint = registration ? '/registrations' : '/footfall';
    return async () => {
      const start = performance.now();
      await call(endpoint, actor.token, body);
      writeTimes.push(performance.now() - start);
      if (duplicate) await call(endpoint, actor.token, body);
    };
  }

  // A 150-request burst first, then staggered polling alongside 20 new taps per second.
  await Promise.all(reads.map((read) => read()));
  const jobs: Promise<void>[] = [];
  const started = performance.now();
  function runAt(offset: number, operation: () => Promise<void>) {
    jobs.push(
      delay(Math.max(0, started + offset - performance.now()))
        .then(operation)
        .catch((error: unknown) => {
          failures.push(error instanceof Error ? error.message : String(error));
        }),
    );
  }

  for (let second = 0; second < SECONDS; second += 1) {
    for (let index = 0; index < TAPS_PER_SECOND; index += 1) {
      runAt(second * 1000 + index * (1000 / TAPS_PER_SECOND), tap(index, second % 10 === 0));
      scheduled += 1;
    }
  }
  for (let offset = 0; offset < SECONDS * 1000; offset += POLL_MS) {
    reads.forEach((read, index) => runAt(offset + (index * POLL_MS) / USERS, read));
  }
  await Promise.all(jobs);

  const token = users[0]!.token;
  const reg = await call<RegistrationSummary>(
    `/registrations/summary?stationId=${booth.id}`,
    token,
  );
  const foot = await call<FootfallSummary>(`/footfall/summary?stationId=${room.id}`, token);
  const writeP95 = p95(writeTimes);
  const dashboardP95 = p95(dashboardTimes);
  const maxDashboard = Math.max(...dashboardTimes);
  const expected = scheduled / 2;
  console.log(
    `${USERS} sessions, ${TAPS_PER_SECOND} taps/s for ${SECONDS}s, ${failures.length} request errors.`,
  );
  console.log(
    `Registrations ${reg.total}/${expected}; footfall ${foot.total}/${expected}. Includes retry checks.`,
  );
  console.log(
    `Tap API p95 ${writeP95.toFixed(1)} ms; dashboard API p95 ${dashboardP95.toFixed(1)} ms (max ${maxDashboard.toFixed(1)} ms).`,
  );
  if (failures.length) console.error(failures.slice(0, 5));
  if (
    failures.length ||
    writeTimes.length !== scheduled ||
    reg.total !== expected ||
    foot.total !== expected ||
    writeP95 > 1000 ||
    maxDashboard > 2000
  )
    throw new Error('Trial load gates did not pass.');
}

async function main() {
  const url = databaseUrl();
  const { db, close } = connectDb(url);
  try {
    const result = (await db.execute(sql`
      select exists (
        select 1 from information_schema.tables
        where table_schema not in ('pg_catalog', 'information_schema')
      ) as found
    `)) as { rows: { found: boolean }[] };
    if (result.rows[0]?.found !== false) throw new Error('The trial load database must be empty.');
    await runMigrations(url);
    const data = await fixtures(db);
    const app = await buildApp({
      db,
      clock: systemClock,
      email: new CapturingEmailSender(),
      config: loadConfig({ DATABASE_URL: url, NODE_ENV: 'production', LOG_LEVEL: 'silent' }),
    });
    try {
      const base = await app.listen({ port: 0, host: '127.0.0.1' });
      await exercise(base, data);
    } finally {
      await app.close();
    }
  } finally {
    await close();
  }
}

await main();
