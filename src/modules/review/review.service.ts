import mongoose, { type Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { Booking } from '../booking/booking.model.js';
import { isCategoryImageUrl } from '../category/category.validation.js';
import { Review } from './review.model.js';
import type { reviewCreate } from './review.validation.js';

type Customer = { id: string; name: string; image?: string | null };

export async function createReview(customer: Customer, input: NonNullable<ReturnType<typeof reviewCreate>>) {
  const booking = await Booking.findOne({ _id: input.bookingId, customerId: customer.id }).lean();
  if (!booking) throw new AppError(404, 'Booking not found');
  if (booking.bookingStatus !== 'COMPLETED' || booking.paymentStatus !== 'PAID') {
    throw new AppError(409, 'Only completed, paid bookings can be reviewed.');
  }

  try {
    await Review.create({
      bookingId: booking._id,
      customerId: booking.customerId,
      customerName: customer.name,
      customerImage: customer.image && isCategoryImageUrl(customer.image) ? customer.image : undefined,
      packageId: booking.packageId,
      packageName: booking.packageSnapshot.name,
      rating: input.rating,
      comment: input.comment,
    });
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
      throw new AppError(409, 'You’ve already reviewed this booking.');
    }
    throw error;
  }
  return { hasReview: true };
}

export async function reviewedBookingIds(bookingIds: Types.ObjectId[]) {
  if (!bookingIds.length) return new Set<string>();
  const ids = await Review.distinct('bookingId', { bookingId: { $in: bookingIds } });
  return new Set(ids.map(String));
}

export function listLatestReviews() {
  return Review.find().sort({ createdAt: -1, _id: -1 }).limit(6)
    .select('_id customerName customerImage rating comment').lean();
}
