import { getTableColumns } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { footfall, registration } from '../src/db/schema/index.js';

it('stores only anonymous visitor counts and committee-side tracking fields (T-06)', () => {
  const tracking = [
    'id',
    'clientId',
    'stationId',
    'recordedBy',
    'deviceId',
    'recordedAt',
    'voidedAt',
    'voidedBy',
  ];
  expect(Object.keys(getTableColumns(registration)).sort()).toEqual(
    [...tracking, 'category', 'groupId'].sort(),
  );
  expect(Object.keys(getTableColumns(footfall)).sort()).toEqual(
    [...tracking, 'variant', 'count', 'course'].sort(),
  );
});
