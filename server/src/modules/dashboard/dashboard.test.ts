import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DashboardResponse } from '@spoh/shared';
import {
  createTestApp,
  type TestContext,
  type TestPerson,
} from '../../../test/helpers/test-app.js';
import {
  deviceId,
  postFootfall,
  postRegistrations,
  stationId,
} from '../../../test/helpers/counting.js';
import { assignAs, seededDays } from '../../../test/helpers/deployment.js';
import { station } from '../../db/schema/index.js';

describe('live dashboard', () => {
  let ctx: TestContext;
  let admin: TestPerson;

  beforeEach(async () => {
    ctx = await createTestApp();
    admin = await ctx.signIn('shadow_ic');
  });
  afterEach(() => ctx?.close());

  async function dashboard() {
    const response = await ctx.as(admin, { method: 'GET', url: '/api/dashboard' });
    expect(response.statusCode, response.body).toBe(200);
    return response.json<DashboardResponse>();
  }

  it('requires Admin access and keeps SGT registration totals separate from rolling footfall', async () => {
    const volunteer = await ctx.signIn('volunteer');
    expect((await ctx.as(volunteer, { method: 'GET', url: '/api/dashboard' })).statusCode).toBe(
      403,
    );
    const booth = await stationId(ctx.db, 'Sign-Up Booth');
    const room = await stationId(ctx.db, 'Welcome Lounge');
    await ctx.db.update(station).set({ capacity: 100 }).where(eq(station.id, room));
    const device = deviceId();
    const post = (count: number) =>
      postFootfall(ctx, admin, {
        stationId: room,
        deviceId: device,
        records: [{ clientId: randomUUID(), variant: 'entry', count }],
      });

    expect((await post(79)).statusCode).toBe(200);
    const registered = await postRegistrations(ctx, admin, {
      stationId: booth,
      deviceId: device,
      records: [{ clientId: randomUUID(), category: 'parent' }],
    });
    expect(registered.statusCode, registered.body).toBe(200);

    for (const [expected, status] of [
      [79, 'ok'],
      [80, 'ok'],
      [81, 'busy'],
    ] as const) {
      if (expected !== 79) expect((await post(1)).statusCode).toBe(200);
      const view = await dashboard();
      expect(view.registrations).toMatchObject({ total: 1, byCategory: { parent: 1 } });
      expect(view.stations.find((row) => row.id === room)).toMatchObject({
        entries: expected,
        status,
      });
      expect(view.stations.find((row) => row.id === booth)).toMatchObject({
        entries: null,
        status: null,
      });
    }

    ctx.clock.advance(30 * 60_000 + 1);
    expect((await dashboard()).stations.find((row) => row.id === room)).toMatchObject({
      entries: 0,
      status: 'quiet',
    });
    await ctx.db.update(station).set({ capacity: null }).where(eq(station.id, room));
    expect((await dashboard()).stations.find((row) => row.id === room)).toMatchObject({
      entries: 0,
      status: null,
    });
  });

  it('shows assigned staff and identifies who is on break', async () => {
    const dayId = (await seededDays(ctx.db))['2027-01-07']!;
    const room = await stationId(ctx.db, 'Welcome Lounge');
    const sam = await ctx.signIn('volunteer', { name: 'Sam', availableDayIds: [dayId] });
    const alex = await ctx.signIn('volunteer', { name: 'Alex', availableDayIds: [dayId] });
    expect(
      (
        await assignAs(ctx, admin, {
          dayIds: [dayId],
          stationId: room,
          personIds: [sam.id, alex.id],
        })
      ).statusCode,
    ).toBe(200);
    const min = await ctx.signIn('volunteer', { name: 'Min', availableDayIds: [dayId] });
    const result = await ctx.as(admin, {
      method: 'POST',
      url: '/api/breaks',
      payload: {
        dayId,
        start: '10:00',
        end: '10:30',
        label: 'Break',
        personIds: [sam.id, min.id],
      },
    });
    expect(result.statusCode, result.body).toBe(200);
    const data = await dashboard();
    expect(data.stations.find((row) => row.id === room)).toMatchObject({
      onDuty: 1,
      onBreak: [{ id: sam.id, name: 'Sam', until: '10:30' }],
    });
    expect(data.onBreakWithoutStation).toEqual([{ id: min.id, name: 'Min', until: '10:30' }]);
  });
});
