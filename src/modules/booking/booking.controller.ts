import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { BookingService } from './booking.service.js';
import type { BookingLookup } from './booking.validation.js';

const getAllBookings = catchAsync(async (_req, res) => {
  const result = await BookingService.getAllBookings();
  sendResponse(res, 200, 'Bookings retrieved', result);
});

const createBooking = catchAsync(async (req, res) => {
  const result = await BookingService.createBookings(req.body);
  sendResponse(res, 200, 'Booking created', result);
});

const getBookingById = catchAsync<BookingLookup>(async (_req, res) => {
  const { id } = res.locals.validated.params;
  const result = await BookingService.getBookingById(id);
  sendResponse(res, 200, 'Booking retrieved', result);
});

export const bookingController = { getAllBookings, createBooking, getBookingById };
