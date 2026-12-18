import { Router } from 'express';
import mongoose from 'mongoose';
import AppError from '../errors/AppError.js';
import sendResponse from '../utils/sendResponse.js';
import catchAsync from '../utils/catchAsync.js';
import { BookingRoutes } from '../modules/booking/booking.route.js';

const router = Router();

router.get('/health', catchAsync(async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const { db, readyState } = mongoose.connection;
  const unavailable = new AppError(503, 'Service unavailable');
  if (!db || readyState !== 1) throw unavailable;
  try {
    await db.command({ ping: 1 }, { timeoutMS: 2000 });
  } catch {
    throw unavailable;
  }
  sendResponse(res, 200, 'Service ready', { status: 'ok' });
}));

const moduleRoutes = [
  {
    path: '/bookings',
    route: BookingRoutes,
  },
];
moduleRoutes.forEach((route) => {
  router.use(route.path, route.route);
});
export default router;
