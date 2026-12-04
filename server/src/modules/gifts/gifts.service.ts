import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  hasTier,
  UNDO_WINDOW_MS,
  type CurrentUser,
  type GiftAction,
  type GiftActionResponse,
  type GiftPointInput,
} from '@spoh/shared';
import type { Tx } from '../../db/client.js';
import { giftMovement, giftPoint, station } from '../../db/schema/index.js';
import type { AppDeps } from '../../deps.js';
import { audit } from '../../lib/audit.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { assertUndoable } from '../../lib/undo.js';
import { getAppConfig } from '../config/app-config.js';
import { getStation, listActiveStations } from '../stations/stations.service.js';
import { giftStock, readRemaining } from './stock.js';

function canManage(user: CurrentUser, target: { team: string | null }) {
  return (
    hasTier(user.tier, 'admin') ||
    (user.tier === 'ic' && target.team !== null && user.team === target.team)
  );
}

export async function listGifts({ db }: AppDeps, user: CurrentUser) {
  const [stations, config] = await Promise.all([listActiveStations(db), getAppConfig(db)]);
  return {
    stations: stations.map((target) => ({ ...target, canManage: canManage(user, target) })),
    points: await giftStock(db, config.lowStockPct),
  };
}

export async function createPoint({ db, clock }: AppDeps, user: CurrentUser, body: GiftPointInput) {
  const target = await getStation(db, body.stationId);
  if (!canManage(user, target))
    throw forbidden('You can only manage gift points at your own stations.');
  if (!target.active) throw conflict('This station is closed.');

  return db.transaction(async (tx) => {
    const now = clock.now();
    const [created] = await tx
      .insert(giftPoint)
      .values({
        id: body.clientId,
        stationId: target.id,
        giftName: body.giftName,
        createdBy: user.id,
        createdAt: now,
      })
      .onConflictDoNothing({ target: giftPoint.id })
      .returning({ id: giftPoint.id });

    if (!created) {
      const [existing] = await tx.select().from(giftPoint).where(eq(giftPoint.id, body.clientId));
      const [initial] = await tx
        .select({ qty: giftMovement.qty })
        .from(giftMovement)
        .where(and(eq(giftMovement.giftPointId, body.clientId), eq(giftMovement.kind, 'initial')));
      if (
        initial?.qty !== body.initial ||
        existing?.createdBy !== user.id ||
        existing.stationId !== target.id ||
        existing.giftName !== body.giftName
      ) {
        throw conflict('This request ID is already in use.');
      }
      return { id: existing.id };
    }

    await tx.insert(giftMovement).values({
      giftPointId: created.id,
      kind: 'initial',
      qty: body.initial,
      recordedBy: user.id,
      recordedAt: now,
    });
    await audit(tx, {
      actorId: user.id,
      action: 'gift.create',
      target: created.id,
      details: { stationId: target.id, giftName: body.giftName, initial: body.initial },
    });
    return created;
  });
}

/** Lock both sides of a transfer in database UUID order before checking either balance. */
async function lockPoints(tx: Tx, ids: string[]) {
  const rows = await tx
    .select({ point: giftPoint, station })
    .from(giftPoint)
    .innerJoin(station, eq(station.id, giftPoint.stationId))
    .where(inArray(giftPoint.id, ids))
    .orderBy(asc(giftPoint.id))
    .for('update', { of: giftPoint });
  if (rows.length !== ids.length) throw notFound('Gift point');
  return new Map(rows.map((row) => [row.point.id, row]));
}

function undoResponse(recordedAt: Date): GiftActionResponse {
  return { undoUntil: new Date(recordedAt.getTime() + UNDO_WINDOW_MS).toISOString() };
}

export async function applyGiftAction(
  { db, clock }: AppDeps,
  user: CurrentUser,
  id: string,
  action: GiftAction,
): Promise<GiftActionResponse> {
  const destinationId = action.kind === 'transfer' ? action.destinationId : null;
  if (id === destinationId) throw badRequest('Pick another gift point to transfer stock to.');

  return db.transaction(async (tx) => {
    const locked = await lockPoints(tx, destinationId ? [id, destinationId] : [id]);
    const targets = [...locked.values()];
    if (action.kind !== 'redeem' && targets.some((target) => !canManage(user, target.station))) {
      throw forbidden('You can only manage gift points at your own stations.');
    }

    const now = clock.now();
    const source = locked.get(id)!;
    const kind = action.kind === 'transfer' ? 'transfer_out' : action.kind;
    const qty =
      action.kind === 'close'
        ? 0
        : action.kind === 'redeem' || action.kind === 'transfer'
          ? -action.quantity
          : action.quantity;
    const reason = action.kind === 'correct' ? action.reason : null;

    if (action.kind !== 'close') {
      const [existing] = await tx
        .select()
        .from(giftMovement)
        .where(eq(giftMovement.clientId, action.clientId));
      if (existing) {
        if (
          existing.giftPointId !== id ||
          existing.recordedBy !== user.id ||
          existing.kind !== kind ||
          existing.qty !== qty ||
          existing.reason !== reason ||
          existing.relatedGiftPointId !== destinationId
        ) {
          throw conflict('This request ID is already in use.');
        }
        return action.kind === 'redeem' ? undoResponse(existing.recordedAt) : { undoUntil: null };
      }
    }

    if (action.kind === 'close') {
      if (!source.point.closedAt) {
        await tx.update(giftPoint).set({ closedAt: now }).where(eq(giftPoint.id, id));
        await audit(tx, { actorId: user.id, action: 'gift.close', target: id });
      }
      return { undoUntil: null };
    }

    if (targets.some((target) => target.point.closedAt))
      throw conflict('This gift point is closed.');
    if (action.kind === 'redeem' && !source.station.active)
      throw conflict('This station is closed.');
    if (destinationId && !locked.get(destinationId)!.station.active)
      throw conflict('The destination station is closed.');

    if ((await readRemaining(tx, id)) + qty < 0) {
      throw conflict('There is not enough stock. Check the remaining quantity and try again.');
    }
    const [movement] = await tx
      .insert(giftMovement)
      .values({
        giftPointId: id,
        clientId: action.clientId,
        kind: action.kind === 'transfer' ? 'transfer_out' : action.kind,
        qty,
        reason,
        relatedGiftPointId: destinationId,
        recordedBy: user.id,
        recordedAt: now,
      })
      .onConflictDoNothing({ target: giftMovement.clientId })
      .returning({ id: giftMovement.id });
    if (!movement) throw conflict('This request ID is already in use.');

    if (destinationId) {
      await tx.insert(giftMovement).values({
        giftPointId: destinationId,
        kind: 'transfer_in',
        qty: -qty,
        relatedGiftPointId: id,
        recordedBy: user.id,
        recordedAt: now,
      });
    }
    if (action.kind !== 'redeem') {
      await audit(tx, {
        actorId: user.id,
        action: 'gift.' + action.kind,
        target: id,
        details: { quantity: action.quantity, reason, destinationId },
      });
    }
    return action.kind === 'redeem' ? undoResponse(now) : { undoUntil: null };
  });
}

export async function undoRedemption({ db, clock }: AppDeps, user: CurrentUser, clientId: string) {
  await db.transaction(async (tx) => {
    const [record] = await tx
      .select()
      .from(giftMovement)
      .where(eq(giftMovement.clientId, clientId));
    if (!record || record.kind !== 'redeem') throw notFound('Redemption');
    if (record.recordedBy !== user.id)
      throw forbidden('Only the person who recorded this can undo it.');
    await lockPoints(tx, [record.giftPointId]);
    const [undo] = await tx
      .select({ id: giftMovement.id })
      .from(giftMovement)
      .where(eq(giftMovement.reversesClientId, clientId));
    if (undo) return;

    const now = clock.now();
    assertUndoable(record, user, now);
    await tx.insert(giftMovement).values({
      giftPointId: record.giftPointId,
      kind: 'undo',
      qty: -record.qty,
      reversesClientId: clientId,
      recordedBy: user.id,
      recordedAt: now,
    });
  });
}
