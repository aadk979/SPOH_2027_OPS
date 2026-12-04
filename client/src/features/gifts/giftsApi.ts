import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GiftAction, GiftActionResponse, GiftPointInput, GiftsResponse } from '@spoh/shared';
import { api, ApiError } from '../../lib/api';

type WithoutClientId<Action> = Action extends GiftAction ? Omit<Action, 'clientId'> : never;
export type GiftCommand = WithoutClientId<GiftAction>;

const giftsKey = ['gifts'] as const;
export const dashboardKey = ['dashboard'] as const;

export function useGifts() {
  return useQuery({
    queryKey: giftsKey,
    queryFn: () => api<GiftsResponse>('/gifts'),
    refetchInterval: 10_000,
  });
}

export function useGiftMutation<Input, Result>(mutationFn: (input: Input) => Promise<Result>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn,
    retry: (count, error) => count < 1 && error instanceof ApiError && error.status === 0,
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: giftsKey });
      void cache.invalidateQueries({ queryKey: dashboardKey });
    },
  });
}

export function createGift(input: GiftPointInput) {
  return api<{ id: string }>('/gifts', { method: 'POST', body: JSON.stringify(input) });
}

export function saveGiftAction(id: string, input: GiftAction) {
  return api<GiftActionResponse>(`/gifts/${id}/actions`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function undoGift(clientId: string) {
  return api<void>(`/gifts/redemptions/${clientId}/undo`, { method: 'POST' });
}
