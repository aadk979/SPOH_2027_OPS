import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { InjectOptions } from 'fastify';
import { createTestApp, type TestContext, type TestPerson } from './helpers/test-app.js';
import { stationId } from './helpers/counting.js';
import { seededDays } from './helpers/deployment.js';

describe('server permission boundaries for the trial', () => {
  let ctx: TestContext;
  let admin: TestPerson;
  let volunteer: TestPerson;
  let ic: TestPerson;
  let welfare: TestPerson;
  let booth: string;
  let lounge: string;
  let dayId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    admin = await ctx.signIn('shadow_ic');
    volunteer = await ctx.signIn('volunteer');
    ic = await ctx.signIn('ic');
    welfare = await ctx.signIn('ic', { team: 'Welfare' });
    booth = await stationId(ctx.db, 'Sign-Up Booth');
    lounge = await stationId(ctx.db, 'Welcome Lounge');
    dayId = Object.values(await seededDays(ctx.db))[0]!;
  });

  afterAll(() => ctx?.close());

  function assign(): InjectOptions {
    return {
      method: 'POST',
      url: '/api/deployment/assign',
      payload: {
        personIds: [volunteer.id],
        stationId: booth,
        dayIds: [dayId],
        from: 'now',
        override: true,
      },
    };
  }

  function newGift(station: string): InjectOptions {
    return {
      method: 'POST',
      url: '/api/gifts',
      payload: { clientId: randomUUID(), stationId: station, giftName: 'Trial gift', initial: 1 },
    };
  }

  it('requires sign-in for duty, team, people, gifts, dashboard and assignment reads and writes', async () => {
    for (const url of [
      '/api/duty/me',
      '/api/team',
      '/api/people',
      '/api/gifts',
      '/api/dashboard',
    ]) {
      expect((await ctx.as(null, { url })).statusCode, url).toBe(401);
    }
    expect((await ctx.as(null, assign())).statusCode).toBe(401);
    expect((await ctx.as(null, newGift(booth))).statusCode).toBe(401);
  });

  it('enforces the volunteer, own-station IC and Admin boundaries (T-09)', async () => {
    const team = { url: '/api/team' };
    const people = { url: '/api/people' };
    for (const request of [assign(), newGift(booth), team, people]) {
      expect((await ctx.as(volunteer, request)).statusCode, String(request.url)).toBe(403);
    }
    for (const request of [assign(), newGift(lounge), people]) {
      expect((await ctx.as(ic, request)).statusCode, String(request.url)).toBe(403);
    }
    expect((await ctx.as(ic, newGift(booth))).statusCode).toBe(200);
    expect((await ctx.as(admin, people)).statusCode).toBe(200);
    expect((await ctx.as(admin, { url: '/api/roster/template.csv' })).statusCode).toBe(403);
    expect(
      (
        await ctx.as(admin, {
          method: 'POST',
          url: '/api/roster/commit',
          payload: { csv: 'name,email\nTest,test@example.test' },
        })
      ).statusCode,
    ).toBe(403);
  });

  it('excludes contact details from Welfare break staffing and prevents private response caching', async () => {
    const staff = { url: `/api/breaks/people?dayId=${dayId}` };
    expect((await ctx.as(ic, staff)).statusCode).toBe(403);
    const response = await ctx.as(welfare, staff);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().people).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: volunteer.id })]),
    );
    for (const member of response.json().people) {
      expect(member).not.toHaveProperty('email');
      expect(member).not.toHaveProperty('phone');
    }
    expect(response.headers['cache-control']).toBe('no-store');
    const contacts = await ctx.as(admin, { url: '/api/people' });
    expect(contacts.statusCode).toBe(200);
    expect(contacts.headers['cache-control']).toBe('no-store');
  });
});
