import mongoose, { Types, type QueryFilter } from 'mongoose';
import { sslcommerzConfig } from '../../config/sslcommerz.js';
import AppError from '../../errors/AppError.js';
import type { IBooking } from '../booking/booking.interface.js';
import { Booking } from '../booking/booking.model.js';
import { Payment, verifiedPaymentFilter, type IPayment } from './payment.model.js';

type Customer = { id: string; name: string; email: string };
type SavedPayment = IPayment & { _id: Types.ObjectId };

function toGatewayAmount(minorUnits: number) {
  const amount = String(minorUnits).padStart(3, '0');
  return `${amount.slice(0, -2)}.${amount.slice(-2)}`;
}

function matchesAmount(value: unknown, minorUnits: number) {
  const amount = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) return false;
  const [whole, fraction = ''] = amount.split('.');
  return Number(whole + fraction.padEnd(2, '0')) === minorUnits;
}

function readGatewayId(value: unknown, maxLength: number) {
  return typeof value === 'string' && value.length <= maxLength && /^[a-z\d_-]+$/i.test(value) ? value : undefined;
}

export async function withPaymentRecordStatus<T extends { _id: Types.ObjectId; paymentStatus: string }>(bookings: T[]) {
  const paidBookingIds = bookings.filter(({ paymentStatus }) => paymentStatus === 'PAID').map(({ _id }) => _id);
  if (!paidBookingIds.length) return bookings;

  const verifiedIds = await Payment.distinct('bookingId', {
    ...verifiedPaymentFilter, bookingId: { $in: paidBookingIds },
  });
  const verified = new Set(verifiedIds.map(String));
  return bookings.map((booking) => (
    booking.paymentStatus === 'PAID' && !verified.has(String(booking._id))
      ? { ...booking, paymentRecordMissing: true }
      : booking
  ));
}

function returnCheckout(payment: IPayment) {
  if (payment.status !== 'PENDING') throw new AppError(409, 'This booking already has a payment.');
  if (!payment.checkoutUrl) throw new AppError(409, 'Checkout is being initialized or awaiting confirmation.');
  return { checkoutUrl: payment.checkoutUrl };
}

async function requestGatewaySession(booking: IBooking, transactionId: string, customer: Customer) {
  const config = sslcommerzConfig;
  const body = new URLSearchParams({
    store_id: config.storeId ?? '',
    store_passwd: config.storePassword ?? '',
    total_amount: toGatewayAmount(booking.totalAmount),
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
  if (config.ipnUrl) body.set('ipn_url', config.ipnUrl);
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
    throw new AppError(502, 'Couldn’t start SSLCommerz checkout. Try again in one minute.');
  }
}

export async function initializePayment(id: string, customer: Customer) {
  const booking = await Booking.findOne({ _id: id, customerId: customer.id }).lean();
  if (!booking) throw new AppError(404, 'Booking not found');
  if (booking.bookingStatus !== 'COMPLETED' || !['PENDING', 'FAILED'].includes(booking.paymentStatus)) {
    throw new AppError(409, 'Only completed, unpaid bookings can be paid.');
  }
  if (booking.eventDate > new Date()) {
    throw new AppError(409, 'Payment is unavailable before the scheduled event time.');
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
  if (existing) {
    if (existing.status !== 'PENDING' || existing.checkoutUrl || existing.sessionKey) {
      return returnCheckout(existing);
    }
    // A URL is handed out only after the session is saved. Never replace a published session.
    // Allow the 12s gateway call and database write to finish before reclaiming a stalled attempt.
    const released = await Payment.updateOne({
      _id: existing._id, status: 'PENDING',
      checkoutUrl: { $exists: false }, sessionKey: { $exists: false },
      createdAt: { $lte: new Date(Date.now() - 60_000) },
    }, { $set: { status: 'FAILED' } });
    if (!released.matchedCount) throw new AppError(409, 'Checkout is starting. Try again in one minute.');
  }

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

type GatewayValidation = {
  status?: unknown;
  tran_id?: unknown;
  val_id?: unknown;
  amount?: unknown;
  currency?: unknown;
  currency_type?: unknown;
  risk_level?: unknown;
  card_type?: unknown;
  bank_tran_id?: unknown;
};

type GatewayQuery = GatewayValidation & {
  APIConnect?: unknown;
  sessionkey?: unknown;
  element?: GatewayValidation[];
  refund_ref_id?: unknown;
  refund_amount?: unknown;
};

function matchesSettlement(data: GatewayValidation, attempt: IPayment, validationId: string) {
  return (data.status === 'VALID' || data.status === 'VALIDATED') &&
    data.tran_id === attempt.transactionId && data.val_id === validationId &&
    data.currency === attempt.currency && data.currency_type === attempt.currency &&
    matchesAmount(data.amount, attempt.amount) && (data.risk_level === '0' || data.risk_level === 0);
}

async function requestGatewayQuery(parameters: { tran_id: string } | { sessionkey: string } | { refund_ref_id: string }): Promise<GatewayQuery> {
  const { transactionApiUrl, storeId, storePassword } = sslcommerzConfig;
  if (!storeId || !storePassword) throw new AppError(503, 'SSLCommerz verification is not configured.');
  const url = new URL(transactionApiUrl);
  url.search = new URLSearchParams({ ...parameters, store_id: storeId, store_passwd: storePassword, format: 'json' }).toString();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: 'error' });
    if (!response.ok) throw new Error('Gateway response unavailable');
    const data: unknown = await response.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid gateway response');
    return data;
  } catch {
    throw new AppError(502, 'Couldn’t confirm the payment status with SSLCommerz.');
  }
}

async function requestGatewayValidation(validationId: string): Promise<GatewayValidation> {
  const { validationApiUrl, storeId, storePassword } = sslcommerzConfig;
  if (!storeId || !storePassword) throw new AppError(503, 'SSLCommerz verification is not configured.');

  const url = new URL(validationApiUrl);
  url.search = new URLSearchParams({
    val_id: validationId, store_id: storeId, store_passwd: storePassword, format: 'json',
  }).toString();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: 'error' });
    if (!response.ok) throw new Error('Gateway response unavailable');
    const data: unknown = await response.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid gateway response');
    return data;
  } catch {
    throw new AppError(502, 'Couldn’t verify payment with SSLCommerz.');
  }
}

export async function verifySslcommerzPayment(transactionId: unknown, validationId: unknown) {
  if (typeof transactionId !== 'string' || !/^CP-[a-f0-9]{24}$/.test(transactionId) ||
      typeof validationId !== 'string' || !/^[A-Za-z0-9_-]{1,50}$/.test(validationId)) return false;

  const attempt = await Payment.findOne({ transactionId }).lean();
  if (!attempt) return false;
  if (attempt.status === 'PAID') return attempt.validationId === validationId && attempt.paidAt ? String(attempt._id) : false;
  if (attempt.status !== 'PENDING') return false;

  const data = await requestGatewayValidation(validationId);
  if (!matchesSettlement(data, attempt, validationId)) return false;

  const paidAt = new Date();
  const gatewayMethod = typeof data.card_type === 'string' ? data.card_type.trim() : '';
  const method = /^[a-z][a-z .&()/_-]{0,49}$/i.test(gatewayMethod) ? gatewayMethod : undefined;
  const bankTransactionId = readGatewayId(data.bank_tran_id, 80);
  const settled = await Booking.db.transaction(async (session) => {
    const payment = await Payment.updateOne(
      { _id: attempt._id, status: 'PENDING' },
      { $set: { status: 'PAID', paidAt, validationId, ...(method && { method }), ...(bankTransactionId && { bankTransactionId }) } },
      { session },
    );
    if (!payment.matchedCount) {
      return Boolean(await Payment.exists({ _id: attempt._id, status: 'PAID', validationId }).session(session));
    }

    const booking = await Booking.updateOne(
      { _id: attempt.bookingId, bookingStatus: 'COMPLETED', paymentStatus: { $in: ['PENDING', 'FAILED'] },
        totalAmount: attempt.amount },
      { $set: { paymentStatus: 'PAID', paidAt } },
      { session },
    );
    if (!booking.matchedCount) throw new AppError(409, 'The payment no longer matches an unpaid booking.');
    return true;
  });
  return settled ? String(attempt._id) : false;
}

async function recordConfirmedOutcome(attempt: SavedPayment, refundReference?: string) {
  const status = refundReference ? 'REFUNDED' : 'FAILED';
  const before = refundReference ? 'PAID' : 'PENDING';
  return Booking.db.transaction(async (session) => {
    const payment = await Payment.updateOne(
      { _id: attempt._id, status: before,
        ...(refundReference && { refundReference: attempt.refundReference ?? { $exists: false } }) },
      { $set: { status, ...(refundReference && { refundReference, refundedAt: new Date() }) } },
      { session },
    );
    if (!payment.matchedCount) {
      return Boolean(await Payment.exists({ _id: attempt._id, status, ...(refundReference && { refundReference }) }).session(session));
    }

    const booking = await Booking.updateOne(
      { _id: attempt.bookingId, bookingStatus: 'COMPLETED', totalAmount: attempt.amount,
        paymentStatus: refundReference ? 'PAID' : { $in: ['PENDING', 'FAILED'] } },
      { $set: { paymentStatus: status } },
      { session },
    );
    if (!booking.matchedCount) throw new AppError(409, 'The payment no longer matches its booking.');
    return true;
  });
}

export async function verifySslcommerzFailure(transactionId: unknown) {
  if (typeof transactionId !== 'string' || !/^CP-[a-f0-9]{24}$/.test(transactionId)) return false;
  const attempt = await Payment.findOne({ transactionId }).lean();
  if (attempt?.status === 'FAILED') return true;
  if (attempt?.status !== 'PENDING') return false;

  const matchesFailure = (entry: GatewayValidation | null) => entry?.tran_id === transactionId &&
    (entry.status === 'FAILED' || entry.status === 'CANCELLED' || entry.status === 'EXPIRED') &&
    (entry.currency_type || entry.currency) === attempt.currency && matchesAmount(entry.amount, attempt.amount);

  // One transaction ID can have several provider entries. A pending or paid entry blocks release.
  const order = await requestGatewayQuery({ tran_id: transactionId });
  if (order.APIConnect !== 'DONE') return false;
  if (Array.isArray(order.element) && order.element.length) {
    if (!order.element.every(matchesFailure)) return false;
  } else if (!matchesFailure(order)) {
    if (order.status !== undefined || (order.element !== undefined && !Array.isArray(order.element))) return false;
    if (!attempt.sessionKey) return false;
    const checkout = await requestGatewayQuery({ sessionkey: attempt.sessionKey });
    if (checkout.APIConnect !== 'DONE' || checkout.sessionkey !== attempt.sessionKey || !matchesFailure(checkout)) return false;
  }
  return recordConfirmedOutcome(attempt);
}

export async function verifySandboxRefund(id: string, reference?: string, portalAmountMinor?: number) {
  if (!sslcommerzConfig.isSandbox) throw new AppError(403, 'Refund verification is available only in sandbox.');
  const attempt = await Payment.findById(id).lean();
  if (!attempt) throw new AppError(404, 'Payment not found.');
  if (reference && attempt.refundReference && reference !== attempt.refundReference) {
    throw new AppError(409, 'The refund reference does not match the saved refund.');
  }
  if (attempt.status === 'REFUNDED') return { status: 'REFUNDED' };
  if (attempt.status !== 'PAID' || !attempt.paidAt || !attempt.validationId ||
      !Number.isSafeInteger(attempt.amount) || attempt.amount < 1) {
    throw new AppError(409, 'A verified payment is required.');
  }

  const refundReference = reference ?? attempt.refundReference;
  if (!refundReference) throw new AppError(400, 'Provide the refund reference from SSLCommerz.');
  let bankTransactionId = attempt.bankTransactionId;
  if (!bankTransactionId) {
    const original = await requestGatewayValidation(attempt.validationId);
    if (matchesSettlement(original, attempt, attempt.validationId)) bankTransactionId = readGatewayId(original.bank_tran_id, 80);
    if (!bankTransactionId) throw new AppError(409, 'SSLCommerz has not confirmed the original bank transaction ID.');
  }
  const result = await requestGatewayQuery({ refund_ref_id: refundReference });
  if (result.APIConnect !== 'DONE' || result.refund_ref_id !== refundReference ||
      result.tran_id !== attempt.transactionId || result.bank_tran_id !== bankTransactionId) {
    throw new AppError(502, 'SSLCommerz did not confirm the refund status.');
  }
  if (result.status === 'processing' || result.status === 'cancelled') {
    return { status: 'PAID', refundStatus: result.status };
  }
  if (result.status !== 'refunded') {
    throw new AppError(502, 'SSLCommerz did not confirm the completed refund.');
  }
  // The status API can omit the amount. Older tracked requests always used the full payment amount.
  const trackedFullRefund = attempt.refundReference === refundReference && Boolean(attempt.refundRequestedAt);
  const isFullRefund = result.refund_amount !== undefined
    ? matchesAmount(result.refund_amount, attempt.amount)
    : trackedFullRefund || portalAmountMinor === attempt.amount;
  if (!isFullRefund) throw new AppError(409, 'A full refund amount from SSLCommerz is required.');
  if (!await recordConfirmedOutcome(attempt, refundReference)) throw new AppError(409, 'The refund no longer matches its payment.');
  return { status: 'REFUNDED' };
}
