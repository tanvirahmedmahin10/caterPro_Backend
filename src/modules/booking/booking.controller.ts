import type { RequestHandler } from 'express';
import sendResponse from '../../utils/sendResponse.js';
import type { AdminBookingFilters, BookingActor, BookingInput } from './booking.interface.js';
import type { createBookingService } from './booking.service.js';
import type { BookingIssueUpdate, BookingLookup, BookingStatusUpdate } from './booking.validation.js';

export function createBookingController(service: ReturnType<typeof createBookingService>) {
  const listBookings: RequestHandler = async (_req, res) => {
    const actor = res.locals.user as BookingActor;
    const filters = res.locals.validated as AdminBookingFilters | undefined;
    sendResponse(res, 200, 'Bookings retrieved', await service.listBookings(actor, filters));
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

  const updateStatus: RequestHandler = async (_req, res) => {
    const actor = res.locals.user as BookingActor;
    const { params: { id }, status, reason } = res.locals.validated as BookingStatusUpdate;
    sendResponse(res, 200, 'Booking status updated', await service.updateStatus(actor, id, { status, reason }));
  };

  const updateIssue: RequestHandler = async (_req, res) => {
    const actor = res.locals.user as BookingActor;
    const { params: { id }, ...input } = res.locals.validated as BookingIssueUpdate;
    sendResponse(res, 200, 'Booking issue updated', await service.updateIssue(actor, id, input));
  };

  return { listBookings, createBooking, getBookingById, updateStatus, updateIssue };
}
