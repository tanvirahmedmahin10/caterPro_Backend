import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { HealthService } from './health.service.js';

const checkHealth = catchAsync(async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const result = await HealthService.checkHealth();
  sendResponse(res, 200, 'Service ready', result);
});

export const healthController = { checkHealth };
