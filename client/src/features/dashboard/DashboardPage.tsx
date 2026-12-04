import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  formatDayShort,
  REG_CATEGORIES,
  REG_CATEGORY_LABELS,
  type DashboardResponse,
} from '@spoh/shared';
import { Card, Notice, PageHeader, SelectField, Stat, StatusPill } from '../../components/ui';
import { api } from '../../lib/api';
import { sgtClock } from '../../lib/timeAgo';
import { dashboardKey } from '../gifts/giftsApi';

export function DashboardPage() {
  const [dayId, setDayId] = useState('');
  const query = useQuery({
    queryKey: [...dashboardKey, dayId],
    queryFn: () =>
      api<DashboardResponse>(
        dayId ? `/dashboard?dayId=${encodeURIComponent(dayId)}` : '/dashboard',
      ),
    refetchInterval: 10_000,
    placeholderData: (previous) => previous,
  });
  const data = query.data;
  const staffingDay = data?.days.find((day) => day.id === data.staffingDayId);
  const staffingLabel =
    staffingDay && staffingDay.date !== data?.today
      ? `Staffing preview for ${formatDayShort(staffingDay.date)}`
      : 'Staffing now';

  return (
    <div className="grid gap-4">
      <PageHeader
        title="Live dashboard"
        subtitle={data && `${formatDayShort(data.today)} · Updated ${sgtClock(data.updatedAt)} SGT`}
      />
      {query.isPending && <p className="text-sm text-muted">Loading dashboard…</p>}
      {query.isError && (
        <Notice tone="error">
          {data
            ? 'Refresh failed. The dashboard may be out of date.'
            : "Couldn't load the dashboard."}
        </Notice>
      )}
      {data && (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <Stat
              label="Registrations today"
              value={data.registrations.total}
              footer={
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 pt-2">
                  {REG_CATEGORIES.map((category) => (
                    <div key={category} className="flex justify-between gap-2">
                      <dt>{REG_CATEGORY_LABELS[category]}</dt>
                      <dd className="font-mono">{data.registrations.byCategory[category]}</dd>
                    </div>
                  ))}
                </dl>
              }
            />
            <Card>
              <h2 className="font-display text-lg font-bold">Gift stock</h2>
              {data.gifts.length === 0 ? (
                <p className="text-sm text-muted">No gift points yet.</p>
              ) : (
                <ul className="mt-2 divide-y divide-line">
                  {data.gifts.map((gift) => (
                    <li
                      key={gift.id}
                      className="flex items-start justify-between gap-2 py-2 text-sm"
                    >
                      <div>
                        <p className="font-semibold">{gift.giftName}</p>
                        <p className="text-xs text-muted">
                          {gift.stationName}
                          {gift.closed
                            ? ' · Closed'
                            : !gift.stationActive
                              ? ' · Inactive station'
                              : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap justify-end gap-2">
                        <span className="font-mono">
                          {gift.remaining} / {gift.supplied}
                        </span>
                        {gift.lowStock && <StatusPill status="low" />}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <section className="grid gap-3" aria-label="Station activity">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold">Station activity</h2>
                <p className="text-sm text-muted">
                  Footfall during the last {data.windowMin} min · {staffingLabel}
                </p>
              </div>
              {data.days.length > 0 && (
                <SelectField
                  label="Staffing day"
                  value={dayId}
                  onChange={(event) => setDayId(event.target.value)}
                  options={[
                    { value: '', label: 'Automatic' },
                    ...data.days.map((day) => ({ value: day.id, label: formatDayShort(day.date) })),
                  ]}
                />
              )}
            </div>
            {data.onBreakWithoutStation.length > 0 && (
              <Card>
                <h3 className="font-semibold">On break without an active station</h3>
                <ul className="mt-1 text-sm text-muted">
                  {data.onBreakWithoutStation.map((person) => (
                    <li key={person.id}>
                      {person.name} until {person.until}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            {data.stations.length === 0 && <Notice>No active stations.</Notice>}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {data.stations.map((station) => (
                <Card key={station.id} className="grid content-start gap-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{station.name}</h3>
                      {station.room && <p className="text-xs text-muted">{station.room}</p>}
                    </div>
                    {station.status && <StatusPill status={station.status} />}
                  </div>
                  {station.entries !== null && (
                    <p className="text-sm">
                      {station.entries} entries
                      {station.capacity !== null && ` · Capacity ${station.capacity}`}
                    </p>
                  )}
                  {staffingDay && (
                    <div>
                      <p className="text-sm">
                        {station.onDuty} on duty · {station.onBreak.length} on break
                      </p>
                      {station.onBreak.length > 0 && (
                        <ul className="mt-1 text-xs text-muted">
                          {station.onBreak.map((person) => (
                            <li key={person.id}>
                              {person.name} until {person.until}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
