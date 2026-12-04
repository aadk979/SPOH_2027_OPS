import { DashboardQuery, DashboardResponse } from '@spoh/shared';
import type { AppPlugin } from '../../types.js';
import { requireTier } from '../../plugins/auth.js';
import { dashboard } from './dashboard.service.js';

export const dashboardRoutes: AppPlugin = async (app, { deps }) => {
  app.get(
    '/dashboard',
    {
      preHandler: requireTier('admin'),
      schema: { querystring: DashboardQuery, response: { 200: DashboardResponse } },
    },
    (request) => dashboard(deps, request.query.dayId),
  );
};
