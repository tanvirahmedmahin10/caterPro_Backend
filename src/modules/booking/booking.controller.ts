import type { RequestHandler } from 'express';
import sendResponse from '../../utils/sendResponse.js';
import type { BookingActor, BookingInput } from './booking.interface.js';
import type { createBookingService } from './booking.service.js';
import type { BookingLookup } from './booking.validation.js';

export function createBookingController(service: ReturnType<typeof createBookingService>) {
  const listBookings: RequestHandler = async (_req, res) => {
    const actor = res.locals.user as BookingActor;
    sendResponse(res, 200, 'Bookings retrieved', await service.listBookings(actor));
  };

  const createBooking: RequestHandler = async (_req, res) => {
    const { id } = res.locals.user as BookingActor;
    const input = res.locals.validated as BookingInput;
    sendResponse(res, 201, 'Booking created', await service.createBooking(id, input));
  };

  const getBookingById: RequestHandler = async (_req, res) => {
    const actor = res.locals.user as BookingActor;
    const { params: { id } } = res.locals.validated as BookingLookup;
    sendResponse(res, 200, 'Booking retrieved', await service.getBookingById(actor, id));
  };

  return { listBookings, createBooking, getBookingById };
}
