import { useState } from 'react';
import type { GiftAction, GiftPointDto } from '@spoh/shared';
import { Button, Card, Meter, Notice, StatusPill } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { UndoToast } from '../counting/UndoToast';
import { GiftActionForm, GIFT_ACTION_LABELS } from './GiftActionForm';
import { saveGiftAction, undoGift, useGiftMutation, type GiftCommand } from './giftsApi';

export function GiftPointCard({
  point,
  canManage,
  destinations,
}: {
  point: GiftPointDto;
  canManage: boolean;
  destinations: GiftPointDto[];
}) {
  const [form, setForm] = useState<GiftAction['kind'] | null>(null);
  const [undo, setUndo] = useState<{ id: string; sentAt: number } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const change = useGiftMutation(({ input }: { input: GiftAction; sentAt: number }) =>
    saveGiftAction(point.id, input),
  );
  const reverse = useGiftMutation(undoGift);
  const pending = change.isPending || reverse.isPending;
  const retry =
    change.error instanceof ApiError && change.error.status === 0 ? change.variables : undefined;

  function run(request: { input: GiftAction; sentAt: number }) {
    setSaved(null);
    reverse.reset();
    change.mutate(request, {
      onSuccess: () => {
        setForm(null);
        if (request.input.kind === 'redeem') {
          setUndo({ id: request.input.clientId, sentAt: request.sentAt });
        } else {
          setSaved(request.input.kind === 'close' ? 'Gift point closed.' : 'Stock updated.');
        }
      },
    });
  }

  function submit(command: GiftCommand) {
    run({ input: { ...command, clientId: crypto.randomUUID() }, sentAt: Date.now() });
  }

  function choose(kind: GiftCommand['kind']) {
    change.reset();
    reverse.reset();
    setSaved(null);
    setForm(kind);
  }

  return (
    <Card className="grid content-start gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold">{point.giftName}</h2>
        {point.closed ? (
          <span className="text-sm text-muted">Closed</span>
        ) : (
          <StatusPill status={point.lowStock ? 'low' : 'ok'} />
        )}
      </div>
      <p className="text-sm text-muted">
        <strong className="font-mono text-3xl text-ink">{point.remaining}</strong> of{' '}
        {point.supplied} supplied
      </p>
      {point.supplied > 0 && (
        <Meter
          percent={(point.remaining * 100) / point.supplied}
          label="Share of supplied stock remaining"
        />
      )}
      {!point.closed && point.remaining === 0 && (
        <p className="text-sm text-muted">Out of stock. Tell your IC.</p>
      )}
      {saved && <Notice tone="ok">{saved}</Notice>}
      {change.isError && (
        <Notice tone="error">
          {retry ? 'Connection lost. Retry to confirm the result.' : change.error.message}
        </Notice>
      )}
      {reverse.isError && (
        <Notice tone="error">
          {reverse.error instanceof ApiError && reverse.error.status === 0
            ? 'Connection lost. Try Undo again.'
            : reverse.error.message}
        </Notice>
      )}
      {retry && (
        <Button variant="secondary" onClick={() => run(retry)}>
          Retry save
        </Button>
      )}
      {undo && (
        <UndoToast
          label={`${point.giftName} redemption`}
          sentAt={undo.sentAt}
          busy={pending || Boolean(retry)}
          onUndo={() =>
            reverse.mutate(undo.id, {
              onSuccess: () => {
                setUndo(null);
                setSaved('Redemption undone.');
              },
            })
          }
          onExpire={() => setUndo(null)}
        />
      )}
      {!point.closed && !retry && (
        <>
          {point.stationActive && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="hero"
                disabled={pending || point.remaining === 0}
                onClick={() => {
                  setForm(null);
                  submit({ kind: 'redeem', quantity: 1 });
                }}
              >
                Redeem 1
              </Button>
              <Button
                variant="secondary"
                disabled={pending || point.remaining === 0}
                onClick={() => choose('redeem')}
              >
                Redeem ×n
              </Button>
            </div>
          )}
          {canManage && (
            <div className="flex flex-wrap gap-2">
              {(['restock', 'correct', 'transfer', 'close'] as const).map((kind) => (
                <Button
                  key={kind}
                  variant="secondary"
                  disabled={
                    pending || (kind === 'transfer' && (!destinations.length || !point.remaining))
                  }
                  onClick={() => choose(kind)}
                >
                  {GIFT_ACTION_LABELS[kind]}
                </Button>
              ))}
            </div>
          )}
          {form && (
            <GiftActionForm
              key={form}
              action={form}
              point={point}
              destinations={destinations}
              pending={pending}
              onSave={submit}
              onCancel={() => {
                change.reset();
                setForm(null);
              }}
            />
          )}
        </>
      )}
    </Card>
  );
}
