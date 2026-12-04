import type { FormEvent } from 'react';
import type { GiftPointDto } from '@spoh/shared';
import { Button, SelectField, TextField } from '../../components/ui';
import type { GiftCommand } from './giftsApi';

export const GIFT_ACTION_LABELS = {
  redeem: 'Redeem multiple',
  restock: 'Restock',
  correct: 'Correct',
  transfer: 'Transfer',
  close: 'Close point',
} satisfies Record<GiftCommand['kind'], string>;

export function GiftActionForm({
  action,
  point,
  destinations,
  pending,
  onSave,
  onCancel,
}: {
  action: GiftCommand['kind'];
  point: GiftPointDto;
  destinations: GiftPointDto[];
  pending: boolean;
  onSave: (command: GiftCommand) => void;
  onCancel: () => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const quantity = Number(data.get('quantity'));
    switch (action) {
      case 'close':
        onSave({ kind: action });
        break;
      case 'correct':
        onSave({ kind: action, quantity, reason: String(data.get('reason')) });
        break;
      case 'transfer':
        onSave({ kind: action, quantity, destinationId: String(data.get('destination')) });
        break;
      default:
        onSave({ kind: action, quantity });
    }
  }

  const correction = action === 'correct';
  const max =
    action === 'redeem' || action === 'transfer' ? Math.min(point.remaining, 1_000_000) : 1_000_000;
  return (
    <form onSubmit={submit} className="grid gap-3 border-t border-line pt-3">
      <h3 className="text-sm font-bold">{GIFT_ACTION_LABELS[action]}</h3>
      {action === 'close' ? (
        <p className="text-sm text-muted">
          Closing disables future redemptions and stock changes. Transfer any stock you still need
          before closing.
        </p>
      ) : (
        <TextField
          label={correction ? 'Stock adjustment' : 'Quantity'}
          name="quantity"
          type="number"
          required
          step={1}
          min={correction ? -Math.min(point.remaining, 1_000_000) : 1}
          max={max}
          hint={correction ? 'Use a negative number to remove stock.' : undefined}
          disabled={pending}
        />
      )}
      {correction && (
        <TextField label="Reason" name="reason" required maxLength={240} disabled={pending} />
      )}
      {action === 'transfer' && (
        <SelectField
          label="Destination gift point"
          name="destination"
          required
          placeholder="Choose a gift point"
          disabled={pending}
          options={destinations.map((item) => ({
            value: item.id,
            label: `${item.stationName} · ${item.giftName}`,
          }))}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant={action === 'close' ? 'danger' : 'primary'}
          disabled={pending}
        >
          {action === 'close' ? 'Confirm close' : 'Save'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
