import { Router } from 'express';
import type { createAuth } from '../auth/auth.config.js';
import { requireRole, requireUser } from '../auth/auth.middleware.js';
import { getOverview } from './analytics.controller.js';

export function createAnalyticsRoutes(auth: ReturnType<typeof createAuth>) {
  const router = Router();
  router.get('/overview', requireUser(auth), requireRole('CUSTOMER', 'MANAGER', 'ADMIN'), getOverview);
  return router;
}
