import type { RequestHandler } from 'express';
import sendResponse from '../../utils/sendResponse.js';
import { getDashboardAnalytics } from './analytics.service.js';

export const getOverview: RequestHandler = async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  sendResponse(res, 200, 'Dashboard analytics retrieved', await getDashboardAnalytics(res.locals.user));
};
