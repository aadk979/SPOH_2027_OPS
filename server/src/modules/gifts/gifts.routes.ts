import { z } from 'zod';
import {
  GiftAction,
  GiftActionResponse,
  GiftPointInput,
  GiftPointParams,
  GiftsResponse,
} from '@spoh/shared';
import type { AppPlugin } from '../../types.js';
import { currentUser, requireUser } from '../../plugins/auth.js';
import { applyGiftAction, createPoint, listGifts, undoRedemption } from './gifts.service.js';

export const giftsRoutes: AppPlugin = async (app, { deps }) => {
  app.get(
    '/gifts',
    {
      preHandler: requireUser,
      schema: { response: { 200: GiftsResponse } },
    },
    (request) => listGifts(deps, currentUser(request)),
  );

  app.post(
    '/gifts',
    {
      preHandler: requireUser,
      schema: { body: GiftPointInput, response: { 200: GiftPointParams } },
    },
    (request) => createPoint(deps, currentUser(request), request.body),
  );

  app.post(
    '/gifts/:id/actions',
    {
      preHandler: requireUser,
      schema: { params: GiftPointParams, body: GiftAction, response: { 200: GiftActionResponse } },
    },
    (request) => applyGiftAction(deps, currentUser(request), request.params.id, request.body),
  );

  app.post(
    '/gifts/redemptions/:clientId/undo',
    {
      preHandler: requireUser,
      schema: { params: z.object({ clientId: z.uuid() }) },
    },
    async (request, reply) => {
      await undoRedemption(deps, currentUser(request), request.params.clientId);
      return reply.code(204).send();
    },
  );
};
