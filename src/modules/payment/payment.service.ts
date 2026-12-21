import mongoose, { Types, type QueryFilter } from 'mongoose';
import { sslcommerzConfig } from '../../config/sslcommerz.js';
import AppError from '../../errors/AppError.js';
import type { IBooking } from '../booking/booking.interface.js';
import { Booking } from '../booking/booking.model.js';
import { Payment, type IPayment } from './payment.model.js';

type Customer = { id: string; name: string; email: string };

function returnCheckout(payment: IPayment) {
  if (payment.status !== 'PENDING') throw new AppError(409, 'This booking already has a payment.');
  if (!payment.checkoutUrl) throw new AppError(409, 'Checkout is being initialized or awaiting confirmation.');
  return { checkoutUrl: payment.checkoutUrl };
}

async function requestGatewaySession(booking: IBooking, transactionId: string, customer: Customer) {
  const config = sslcommerzConfig;
  // Render the saved integer minor units as an exact BDT decimal string.
  const amount = String(booking.totalAmount).padStart(3, '0');
  const body = new URLSearchParams({
    store_id: config.storeId ?? '',
    store_passwd: config.storePassword ?? '',
    total_amount: `${amount.slice(0, -2)}.${amount.slice(-2)}`,
    currency: 'BDT',
    tran_id: transactionId,
    success_url: config.successUrl,
    fail_url: config.failUrl,
    cancel_url: config.cancelUrl,
    cus_name: customer.name.slice(0, 50),
    cus_email: customer.email,
    cus_add1: booking.eventLocation.slice(0, 50),
    // Checkout is sandbox-only and bookings do not collect a billing postcode.
    cus_city: 'Dhaka',
    cus_postcode: '1000',
    cus_country: 'Bangladesh',
    cus_phone: booking.contactNumber,
    shipping_method: 'NO',
    num_of_item: '1',
    product_name: booking.packageSnapshot.name,
    product_category: booking.packageSnapshot.category,
    product_profile: 'non-physical-goods',
  });
  try {
    const response = await fetch(config.sessionApiUrl, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Gateway response unavailable');
    const data = await response.json() as {
      status?: unknown; sessionkey?: unknown; GatewayPageURL?: unknown;
    };
    if (data.status === 'FAILED' && !data.sessionkey && !data.GatewayPageURL) return null;
    const url = typeof data.GatewayPageURL === 'string' ? URL.parse(data.GatewayPageURL) : null;
    if (data.status !== 'SUCCESS' || typeof data.sessionkey !== 'string' || !data.sessionkey ||
        !url || url.origin !== new URL(config.sessionApiUrl).origin || url.username || url.password) {
      throw new Error('Invalid gateway session');
    }
    return { sessionKey: data.sessionkey, checkoutUrl: url.href };
  } catch {
    // An unknown outcome might have created a session. Keep the reservation.
    throw new AppError(502, 'Couldn’t confirm checkout initialization with SSLCommerz.');
  }
}

export async function initializePayment(id: string, customer: Customer) {
  const booking = await Booking.findOne({ _id: id, customerId: customer.id }).lean();
  if (!booking) throw new AppError(404, 'Booking not found');
  if (booking.bookingStatus !== 'COMPLETED' || !['PENDING', 'FAILED'].includes(booking.paymentStatus)) {
    throw new AppError(409, 'Only completed, unpaid bookings can be paid.');
  }
  if (!Number.isSafeInteger(booking.totalAmount) || booking.totalAmount < 1) {
    throw new AppError(409, 'This booking has an invalid total.');
  }
  if (!sslcommerzConfig.isSandbox || !sslcommerzConfig.storeId || !sslcommerzConfig.storePassword) {
    throw new AppError(503, 'SSLCommerz sandbox checkout is not configured.');
  }

  const activeCheckout: QueryFilter<IPayment> = {
    bookingId: booking._id,
    status: { $in: ['PENDING', 'PAID', 'REFUNDED'] },
  };
  const existing = await Payment.findOne(activeCheckout).lean();
  if (existing) return returnCheckout(existing);

  const transactionId = `CP-${new Types.ObjectId().toHexString()}`;
  try {
    await Payment.create({ bookingId: booking._id, transactionId, amount: booking.totalAmount, currency: 'BDT', status: 'PENDING' });
  } catch (error) {
    if (!(error instanceof mongoose.mongo.MongoServerError) || error.code !== 11000) throw error;
    const current = await Payment.findOne(activeCheckout).lean();
    if (current) return returnCheckout(current);
    throw new AppError(409, 'Another checkout attempt was started. Try again.');
  }

  const reservation = { transactionId, status: 'PENDING' as const };
  const session = await requestGatewaySession(booking, transactionId, customer);
  if (!session) {
    await Payment.updateOne(reservation, { $set: { status: 'FAILED' } });
    throw new AppError(502, 'SSLCommerz declined to start checkout. Try again.');
  }
  const saved = await Payment.updateOne(reservation, { $set: session });
  if (!saved.matchedCount) throw new AppError(409, 'The checkout attempt is no longer pending.');
  return { checkoutUrl: session.checkoutUrl };
}
