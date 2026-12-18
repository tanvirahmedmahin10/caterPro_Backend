import AppError from '../../errors/AppError.js';
import type { IBooking } from './booking.interface.js';
import { Booking } from './booking.model.js';

const getAllBookings = async () => Booking.find();

const createBookings = async (payload: IBooking) => {
  // The unique index handles concurrent inserts. Map duplicate keys centrally.
  return Booking.create(payload);
};

const getBookingById = async (id: string) => {
  const booking = await Booking.findById(id);
  if (!booking) throw new AppError(404, 'Booking not found');
  return booking;
};

export const BookingService = { getAllBookings, createBookings, getBookingById };
