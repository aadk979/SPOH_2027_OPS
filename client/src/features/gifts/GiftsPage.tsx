import { useState } from 'react';
import { Button, Notice, PageHeader, SelectField } from '../../components/ui';
import { GiftPointCard } from './GiftPointCard';
import { NewGiftPoint } from './NewGiftPoint';
import { useGifts } from './giftsApi';

export function GiftsPage() {
  const gifts = useGifts();
  const [stationId, setStationId] = useState('');
  const [creating, setCreating] = useState(false);
  const data = gifts.data;
  const selected = data?.stations.find((station) => station.id === stationId);
  const manageable = new Set(
    data?.stations.filter((station) => station.canManage).map((station) => station.id),
  );
  const points =
    data?.points.filter(
      (point) => point.stationId === selected?.id && (!point.closed || selected.canManage),
    ) ?? [];
  const destinations =
    data?.points.filter((point) => !point.closed && manageable.has(point.stationId)) ?? [];

  return (
    <div className="grid gap-4">
      <PageHeader
        title="Gifts"
        actions={
          selected?.canManage &&
          !creating && <Button onClick={() => setCreating(true)}>New gift point</Button>
        }
      />
      {gifts.isPending && <p className="text-sm text-muted">Loading gift points…</p>}
      {gifts.isError && (
        <Notice tone="error">
          {data ? 'Stock may be out of date.' : "Couldn't load gift points."}
        </Notice>
      )}
      {data && (
        <>
          <SelectField
            label="Station"
            placeholder="Choose your station"
            value={selected?.id ?? ''}
            onChange={(event) => {
              setStationId(event.target.value);
              setCreating(false);
            }}
            options={data.stations.map((station) => ({ value: station.id, label: station.name }))}
          />
          {selected && creating && (
            <NewGiftPoint stationId={selected.id} onClose={() => setCreating(false)} />
          )}
          {selected && points.length === 0 && !creating && (
            <Notice>No gift points at {selected.name}.</Notice>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {points.map((point) => (
              <GiftPointCard
                key={point.id}
                point={point}
                canManage={selected?.canManage ?? false}
                destinations={destinations.filter((destination) => destination.id !== point.id)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
