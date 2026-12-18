import { Router } from 'express';
import { bookingLookup } from './booking.validation.js';
import AppError from '../../errors/AppError.js';
import validateRequest from '../../middlewares/validateRequest.js';
import { bookingController } from './booking.controller.js';

const router = Router();

// Keep closed until identity, ownership and server-built booking data are enforced.
router.use((_req, _res, next) => {
  next(new AppError(403, 'Booking access is temporarily disabled'));
});

router.get('/', bookingController.getAllBookings);
router.post('/', bookingController.createBooking);
router.get('/:id', validateRequest(bookingLookup), bookingController.getBookingById);

export const BookingRoutes = router;
