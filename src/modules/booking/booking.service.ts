import { Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import type { createAuth } from '../auth/auth.config.js';
import { createPackageService } from '../package/package.service.js';
import type { BookingActor, BookingInput } from './booking.interface.js';
import { Booking } from './booking.model.js';

function bookingScope(actor: BookingActor) {
  if (actor.role === 'CUSTOMER') return { customerId: actor.id };
  if (actor.role === 'MANAGER') return { managerId: actor.id };
  if (actor.role === 'ADMIN') return {};
  throw new AppError(403, 'Access denied for this role');
}

export function createBookingService(auth: ReturnType<typeof createAuth>) {
  const packages = createPackageService(auth);

  return {
    async createBooking(customerId: string, input: BookingInput) {
      const { item, categoryName } = await packages.lookupBookable(input.packageId);
      const { name, description, image, minimumGuestCount, menuItems, pricePerPerson } = item;
      if (!Number.isSafeInteger(minimumGuestCount) || minimumGuestCount < 1 ||
          !Array.isArray(menuItems) || !menuItems.length) {
        throw new AppError(409, 'This package has incomplete booking details');
      }
      if (input.guestCount < minimumGuestCount) {
        throw new AppError(400, `This package requires at least ${minimumGuestCount} guests`);
      }
      if (!Number.isSafeInteger(pricePerPerson) || pricePerPerson < 1) {
        throw new AppError(409, 'This package has an invalid price');
      }
      const totalAmount = pricePerPerson * input.guestCount;
      if (!Number.isSafeInteger(totalAmount)) {
        throw new AppError(400, 'The booking total is too large');
      }

      const id = new Types.ObjectId();
      return Booking.create({
        ...input,
        _id: id,
        bookingId: `BK-${id.toHexString().toUpperCase()}`,
        customerId,
        managerId: item.managerId,
        packageId: item._id,
        packageSnapshot: { name, description, image, category: categoryName, minimumGuestCount, menuItems },
        pricePerPerson,
        totalAmount,
        bookingStatus: 'PENDING',
        paymentStatus: 'PENDING',
        statusHistory: [{ status: 'PENDING', updatedBy: customerId, updatedAt: new Date() }],
      });
    },

    listBookings(actor: BookingActor) {
      return Booking.find(bookingScope(actor)).sort({ createdAt: -1, _id: -1 }).lean();
    },

    async getBookingById(actor: BookingActor, id: string) {
      const booking = await Booking.findOne({ _id: id, ...bookingScope(actor) }).lean();
      if (!booking) throw new AppError(404, 'Booking not found');
      return booking;
    },
  };
}
