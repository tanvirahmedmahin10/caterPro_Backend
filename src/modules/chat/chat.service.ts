import type { BookingActor } from '../booking/booking.interface.js';
import { Booking } from '../booking/booking.model.js';
import { bookingScope } from '../booking/booking.service.js';
import { Payment, verifiedPaymentFilter } from '../payment/payment.model.js';

export async function latestBookingReply(actor: BookingActor) {
  const booking = await Booking.findOne(bookingScope(actor))
    .sort({ createdAt: -1, _id: -1 })
    .select('bookingId bookingStatus -_id')
    .lean();
  const link = '[My Bookings](/dashboard/customer/bookings)';
  if (!booking) return `You have no bookings yet. Open ${link} to check your dashboard.`;

  const status = booking.bookingStatus.toLowerCase().replaceAll('_', ' ');
  return `Your latest booking reference is **${booking.bookingId}**. Its current status is **${status}**. Open ${link} for details.`;
}

export async function latestPaymentReply(actor: BookingActor) {
  const [payment] = await Payment.aggregate<{ transactionId: string; bookingReference: string }>([
    { $match: verifiedPaymentFilter },
    { $lookup: {
      from: Booking.collection.name, localField: 'bookingId', foreignField: '_id', as: 'booking',
      pipeline: [{ $match: bookingScope(actor) }, { $project: { _id: 0, bookingId: 1 } }],
    } },
    { $unwind: '$booking' },
    { $sort: { paidAt: -1, _id: -1 } },
    { $limit: 1 },
    { $project: { _id: 0, transactionId: 1, bookingReference: '$booking.bookingId' } },
  ]).exec();

  if (!payment) return 'There are no verified payments for the bookings you can access.';
  return `The latest verified payment transaction ID is **${payment.transactionId}** for booking **${payment.bookingReference}**.`;
}
