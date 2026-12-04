import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { GiftPointDto } from '@spoh/shared';
import type { Db, Tx } from '../../db/client.js';
import { giftMovement, giftPoint, station } from '../../db/schema/index.js';

function stockQuery(db: Db | Tx, ids?: string[]) {
  return db
    .select({
      id: giftMovement.giftPointId,
      remaining: sql<number>`sum(${giftMovement.qty})`.mapWith(Number).as('remaining'),
      supplied:
        sql<number>`sum(case when ${giftMovement.kind} in ('initial', 'restock', 'transfer_in') then ${giftMovement.qty} else 0 end)`
          .mapWith(Number)
          .as('supplied'),
    })
    .from(giftMovement)
    .where(ids ? inArray(giftMovement.giftPointId, ids) : undefined)
    .groupBy(giftMovement.giftPointId);
}

export async function readRemaining(db: Tx, id: string) {
  const [row] = await stockQuery(db, [id]);
  return row?.remaining ?? 0;
}

export async function giftStock(db: Db, lowStockPct: number): Promise<GiftPointDto[]> {
  // One read keeps stock and point state in the same snapshot.
  const stock = stockQuery(db).as('stock');
  const rows = await db
    .select({
      id: giftPoint.id,
      stationId: station.id,
      stationName: station.name,
      giftName: giftPoint.giftName,
      stationActive: station.active,
      closedAt: giftPoint.closedAt,
      remaining: stock.remaining,
      supplied: stock.supplied,
    })
    .from(giftPoint)
    .innerJoin(station, eq(station.id, giftPoint.stationId))
    .leftJoin(stock, eq(stock.id, giftPoint.id))
    .orderBy(asc(station.sortOrder), asc(station.name), asc(giftPoint.giftName), asc(giftPoint.id));

  return rows.map(({ closedAt, remaining, supplied, ...point }) => {
    const left = remaining ?? 0;
    const total = supplied ?? 0;
    return {
      ...point,
      remaining: left,
      supplied: total,
      closed: closedAt !== null,
      lowStock: closedAt === null && point.stationActive && left * 100 <= total * lowStockPct,
    };
  });
}
