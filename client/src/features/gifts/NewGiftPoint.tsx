import type { FormEvent } from 'react';
import { Button, Card, Notice, TextField } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { createGift, useGiftMutation } from './giftsApi';

export function NewGiftPoint({ stationId, onClose }: { stationId: string; onClose: () => void }) {
  const create = useGiftMutation(createGift);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    create.mutate(
      {
        stationId,
        giftName: String(data.get('giftName')),
        initial: Number(data.get('initial')),
        clientId: crypto.randomUUID(),
      },
      { onSuccess: onClose },
    );
  }

  const retry = create.error instanceof ApiError && create.error.status === 0 && create.variables;
  return (
    <Card>
      <form onSubmit={submit} className="grid gap-3">
        <h2 className="font-display text-lg font-bold">New gift point</h2>
        {create.isError && (
          <Notice tone="error">
            {retry ? 'Connection lost. Retry to confirm the result.' : create.error.message}
          </Notice>
        )}
        <TextField
          label="Gift name"
          name="giftName"
          required
          maxLength={80}
          disabled={create.isPending || Boolean(retry)}
        />
        <TextField
          label="Starting stock"
          name="initial"
          type="number"
          min={0}
          max={1_000_000}
          step={1}
          required
          disabled={create.isPending || Boolean(retry)}
        />
        <div className="flex flex-wrap gap-2">
          {retry ? (
            <Button onClick={() => create.mutate(retry, { onSuccess: onClose })}>Retry save</Button>
          ) : (
            <Button type="submit" disabled={create.isPending}>
              Create gift point
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
