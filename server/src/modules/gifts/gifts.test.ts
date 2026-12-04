import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GiftsResponse } from '@spoh/shared';
import {
  createTestApp,
  type TestContext,
  type TestPerson,
} from '../../../test/helpers/test-app.js';
import { stationId } from '../../../test/helpers/counting.js';
import { auditLog, giftMovement } from '../../db/schema/index.js';

describe('gift points', () => {
  let ctx: TestContext;
  let admin: TestPerson;
  let volunteer: TestPerson;
  let booth: string;
  let lounge: string;

  beforeEach(async () => {
    ctx = await createTestApp();
    admin = await ctx.signIn('deputy');
    volunteer = await ctx.signIn('volunteer');
    booth = await stationId(ctx.db, 'Sign-Up Booth');
    lounge = await stationId(ctx.db, 'Welcome Lounge');
  });
  afterEach(() => ctx?.close());

  function create(user: TestPerson, station: string, initial = 100, clientId = randomUUID()) {
    return ctx.as(user, {
      method: 'POST',
      url: '/api/gifts',
      payload: { clientId, stationId: station, giftName: 'Tote bag', initial },
    });
  }

  async function point(station = booth, initial = 100): Promise<string> {
    const response = await create(admin, station, initial);
    expect(response.statusCode, response.body).toBe(200);
    return response.json().id;
  }

  function action(user: TestPerson, id: string, payload: object) {
    return ctx.as(user, {
      method: 'POST',
      url: `/api/gifts/${id}/actions`,
      payload: { clientId: randomUUID(), ...payload },
    });
  }

  function undo(user: TestPerson, clientId: string) {
    return ctx.as(user, { method: 'POST', url: `/api/gifts/redemptions/${clientId}/undo` });
  }

  async function stock(id: string) {
    const result = await ctx.as(volunteer, { method: 'GET', url: '/api/gifts' });
    expect(result.statusCode, result.body).toBe(200);
    return result.json<GiftsResponse>().points.find((gift) => gift.id === id);
  }

  it('limits management to Admins and the owning IC, and permits shared-device redemption', async () => {
    const ic = await ctx.signIn('ic');
    const clientId = randomUUID();
    expect((await create(volunteer, booth)).statusCode).toBe(403);
    expect((await create(ic, lounge)).statusCode).toBe(403);
    expect((await create(ic, booth, 0, clientId)).statusCode).toBe(200);
    expect((await create(ic, booth, 0, clientId)).json()).toEqual({ id: clientId });
    expect((await create(ic, booth, 1, clientId)).statusCode).toBe(409);

    const id = await point(lounge);
    expect((await action(ic, id, { kind: 'restock', quantity: 5 })).statusCode).toBe(403);
    expect((await action(volunteer, id, { kind: 'redeem', quantity: 1 })).statusCode).toBe(200);
    expect(await stock(id)).toMatchObject({ remaining: 99 });
  });

  it('serializes competing redeems and preserves the original retry key across undo', async () => {
    const id = await point(booth, 5);
    const attempts = [randomUUID(), randomUUID()];
    const results = await Promise.all(
      attempts.map((clientId) => action(volunteer, id, { kind: 'redeem', quantity: 5, clientId })),
    );
    expect(results.map((result) => result.statusCode).sort()).toEqual([200, 409]);
    expect(await stock(id)).toMatchObject({ remaining: 0, lowStock: true });
    const winner = attempts[results.findIndex((result) => result.statusCode === 200)]!;
    expect(
      (await action(volunteer, id, { kind: 'redeem', quantity: 5, clientId: winner })).statusCode,
    ).toBe(200);
    expect((await undo(admin, winner)).statusCode).toBe(403);
    expect((await undo(volunteer, winner)).statusCode).toBe(204);
    ctx.clock.advance(10_001);
    expect((await undo(volunteer, winner)).statusCode).toBe(204);
    expect(
      (await action(volunteer, id, { kind: 'redeem', quantity: 5, clientId: winner })).statusCode,
    ).toBe(200);
    expect(await stock(id)).toMatchObject({ remaining: 5, lowStock: false });
  });

  it('conserves transfers, counts incoming supply, audits adjustments and prevents further movement after closing', async () => {
    const source = await point(booth, 100);
    const destination = await point(lounge, 20);
    expect((await action(admin, destination, { kind: 'restock', quantity: 20 })).statusCode).toBe(
      200,
    );
    const transfer = {
      kind: 'transfer',
      quantity: 60,
      destinationId: destination,
      clientId: randomUUID(),
    };
    expect((await action(admin, source, transfer)).statusCode).toBe(200);
    expect((await action(admin, source, transfer)).statusCode).toBe(200);
    expect(await stock(source)).toMatchObject({ remaining: 40, supplied: 100 });
    expect(await stock(destination)).toMatchObject({ remaining: 100, supplied: 100 });
    expect((await action(admin, destination, { kind: 'correct', quantity: -90 })).statusCode).toBe(
      400,
    );
    expect(
      (await action(admin, destination, { kind: 'correct', quantity: -101, reason: 'Recount' }))
        .statusCode,
    ).toBe(409);
    expect(
      (await action(admin, destination, { kind: 'correct', quantity: -90, reason: 'Recount' }))
        .statusCode,
    ).toBe(200);
    expect(await stock(destination)).toMatchObject({ remaining: 10, lowStock: true });
    expect((await action(admin, destination, { kind: 'close' })).statusCode).toBe(200);
    expect((await action(volunteer, destination, { kind: 'redeem', quantity: 1 })).statusCode).toBe(
      409,
    );
    expect((await ctx.db.select().from(giftMovement)).map((row) => row.kind)).toEqual(
      expect.arrayContaining(['initial', 'restock', 'transfer_in', 'transfer_out', 'correct']),
    );
    expect((await ctx.db.select().from(auditLog)).map((row) => row.action)).toEqual(
      expect.arrayContaining(['gift.restock', 'gift.transfer', 'gift.correct', 'gift.close']),
    );
  });

  it('rejects an expired first undo', async () => {
    const id = await point();
    const clientId = randomUUID();
    await action(volunteer, id, { kind: 'redeem', quantity: 1, clientId });
    ctx.clock.advance(10_001);
    expect((await undo(volunteer, clientId)).json()).toMatchObject({
      error: { code: 'UNDO_EXPIRED' },
    });
    expect(await stock(id)).toMatchObject({ remaining: 99 });
  });
});
