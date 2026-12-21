import { Router } from 'express';
import AppError from '../../errors/AppError.js';
import validateRequest from '../../middlewares/validateRequest.js';
import type { createAuth } from '../auth/auth.config.js';
import { requireRole, requireUser } from '../auth/auth.middleware.js';
import { startCheckout } from '../payment/payment.controller.js';
import { submitReview } from '../review/review.controller.js';
import { reviewCreate } from '../review/review.validation.js';
import { createBookingController } from './booking.controller.js';
import { createBookingService } from './booking.service.js';
import { adminBookingFilters, bookingCreate, bookingIssueUpdate, bookingLookup, bookingStatusUpdate } from './booking.validation.js';

export function createBookingRoutes(auth?: ReturnType<typeof createAuth>) {
  const router = Router();
  if (!auth) {
    router.use((_req, _res, next) => next(new AppError(403, 'Booking access is temporarily disabled')));
    return router;
  }

  const controller = createBookingController(createBookingService(auth));
  const readers = requireRole('CUSTOMER', 'MANAGER', 'ADMIN');
  const validateAdminFilters = validateRequest(adminBookingFilters);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(requireUser(auth));

  router.post('/', requireRole('CUSTOMER'), validateRequest(bookingCreate), controller.createBooking);
  router.post('/:id/payments', requireRole('CUSTOMER'), validateRequest(bookingLookup), startCheckout);
  router.post('/:id/reviews', requireRole('CUSTOMER'), validateRequest(reviewCreate), submitReview);
  router.get('/', readers, (req, res, next) => {
    if (res.locals.user.role === 'ADMIN') return validateAdminFilters(req, res, next);
    return next();
  }, controller.listBookings);
  router.get('/:id', readers, validateRequest(bookingLookup), controller.getBookingById);
  router.patch('/:id/status', requireRole('CUSTOMER', 'MANAGER'), validateRequest(bookingStatusUpdate), controller.updateStatus);
  router.patch('/:id/issue', requireRole('ADMIN'), validateRequest(bookingIssueUpdate), controller.updateIssue);
  return router;
}
