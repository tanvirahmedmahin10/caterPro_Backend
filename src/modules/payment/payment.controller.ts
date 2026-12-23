import type { RequestHandler, Response } from 'express';
import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import sendResponse from '../../utils/sendResponse.js';
import type { BookingActor } from '../booking/booking.interface.js';
import type { BookingLookup } from '../booking/booking.validation.js';
import { paymentPageSize, type createPaymentHistoryService } from './payment-history.service.js';
import { paymentStatuses } from './payment.model.js';
import { initializePayment, verifySandboxRefund, verifySslcommerzFailure, verifySslcommerzPayment } from './payment.service.js';

function paymentPage(value: unknown) {
  if (value === undefined) return 1;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value) * paymentPageSize)) {
    throw new AppError(400, 'Invalid payment page');
  }
  return Number(value);
}

export function createPaymentHistoryController(history: ReturnType<typeof createPaymentHistoryService>) {
  const list: RequestHandler = async (req, res) => {
    const { status, bookingId, page } = req.query;
    const paymentStatus = paymentStatuses.find(value => value === status);
    if (status !== undefined && !paymentStatus) throw new AppError(400, 'Invalid payment status');
    if (bookingId !== undefined && (typeof bookingId !== 'string' || !/^[a-f\d]{24}$/i.test(bookingId))) {
      throw new AppError(400, 'Invalid booking ID');
    }
    const data = await history.list(res.locals.user as BookingActor, { page: paymentPage(page), status: paymentStatus, bookingId });
    sendResponse(res, 200, 'Payments retrieved', data);
  };

  const detail: RequestHandler = async (req, res) => {
    const { id } = req.params;
    if (typeof id !== 'string' || !/^[a-f\d]{24}$/i.test(id)) throw new AppError(400, 'Invalid payment ID');
    sendResponse(res, 200, 'Payment retrieved', await history.detail(res.locals.user as BookingActor, id));
  };

  const listAwaiting: RequestHandler = async (req, res) => {
    const data = await history.listAwaiting(res.locals.user as BookingActor, paymentPage(req.query.page));
    sendResponse(res, 200, 'Awaiting payments retrieved', data);
  };

  return { list, detail, listAwaiting };
}

export const startCheckout: RequestHandler = async (req, res) => {
  if (req.body !== undefined && (
    !req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).length
  )) throw new AppError(400, 'Checkout does not accept a request body.');

  const { params: { id } } = res.locals.validated as BookingLookup;
  const { id: customerId, name, email } = res.locals.user;
  const data = await initializePayment(id, { id: customerId, name, email });
  sendResponse(res, 200, 'Checkout initialized', data);
};

export const checkSandboxRefundStatus: RequestHandler = async (req, res) => {
  const { id } = req.params;
  if (typeof id !== 'string' || !/^[a-f\d]{24}$/i.test(id)) throw new AppError(400, 'Invalid payment ID');
  if (req.body !== undefined && (
    !req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
    Object.keys(req.body).some(key => key !== 'refundReference' && key !== 'portalAmountMinor')
  )) throw new AppError(400, 'Invalid refund verification input.');
  const { refundReference, portalAmountMinor } = req.body ?? {};
  if (refundReference !== undefined && (typeof refundReference !== 'string' || !/^[a-z\d_-]{1,50}$/i.test(refundReference))) {
    throw new AppError(400, 'Invalid SSLCommerz refund reference.');
  }
  if (portalAmountMinor !== undefined && (!Number.isSafeInteger(portalAmountMinor) || portalAmountMinor < 1)) {
    throw new AppError(400, 'Enter the SSLCommerz portal amount in minor units.');
  }
  const data = await verifySandboxRefund(id, refundReference, portalAmountMinor);
  sendResponse(res, 200, 'Sandbox refund status checked', data);
};

function verifyNotification(body: { status?: unknown; tran_id?: unknown; val_id?: unknown } | undefined) {
  if (body?.status !== 'VALID' && body?.status !== 'VALIDATED') return Promise.resolve(false);
  return verifySslcommerzPayment(body.tran_id, body.val_id);
}

export function redirectToPaymentResult(res: Response, page: 'pending' | 'failed' | 'cancelled') {
  res.set('Cache-Control', 'no-store');
  res.redirect(303, new URL(`/payments/${page}`, env.CLIENT_ORIGIN).href);
}

export const returnFromSuccessfulCheckout: RequestHandler = async (req, res) => {
  const verified = await verifyNotification(req.body).catch(() => false);
  if (typeof verified !== 'string') return redirectToPaymentResult(res, 'pending');
  const destination = new URL('/payments/success', env.CLIENT_ORIGIN);
  destination.searchParams.set('paymentId', verified);
  res.set('Cache-Control', 'no-store');
  res.redirect(303, destination.href);
};

export function returnFromUnsuccessfulCheckout(page: 'failed' | 'cancelled'): RequestHandler {
  return async (req, res) => {
    const verified = await verifySslcommerzFailure(req.body?.tran_id).catch(() => false);
    redirectToPaymentResult(res, verified || page === 'cancelled' ? page : 'pending');
  };
}

export const handlePaymentNotification: RequestHandler = async (req, res) => {
  if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(req.body?.status)) {
    await verifySslcommerzFailure(req.body.tran_id);
  } else {
    await verifyNotification(req.body);
  }
  res.sendStatus(200);
};
