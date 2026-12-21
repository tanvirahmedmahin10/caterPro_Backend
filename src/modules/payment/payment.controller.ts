import type { RequestHandler, Response } from 'express';
import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import sendResponse from '../../utils/sendResponse.js';
import type { BookingLookup } from '../booking/booking.validation.js';
import { initializePayment, verifySslcommerzPayment } from './payment.service.js';

export const startCheckout: RequestHandler = async (req, res) => {
  if (req.body !== undefined && (
    !req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).length
  )) throw new AppError(400, 'Checkout does not accept a request body.');

  const { params: { id } } = res.locals.validated as BookingLookup;
  const { id: customerId, name, email } = res.locals.user;
  const data = await initializePayment(id, { id: customerId, name, email });
  sendResponse(res, 200, 'Checkout initialized', data);
};

function verifyNotification(body: { status?: unknown; tran_id?: unknown; val_id?: unknown } | undefined) {
  if (body?.status !== 'VALID' && body?.status !== 'VALIDATED') return Promise.resolve(false);
  return verifySslcommerzPayment(body.tran_id, body.val_id);
}

export function redirectToPaymentResult(res: Response, page: 'success' | 'pending' | 'failed' | 'cancelled') {
  res.set('Cache-Control', 'no-store');
  res.redirect(303, new URL(`/payments/${page}`, env.CLIENT_ORIGIN).href);
}

export const returnFromSuccessfulCheckout: RequestHandler = async (req, res) => {
  const verified = await verifyNotification(req.body).catch(() => false);
  redirectToPaymentResult(res, verified ? 'success' : 'pending');
};

export const handlePaymentNotification: RequestHandler = async (req, res) => {
  await verifyNotification(req.body);
  res.sendStatus(200);
};
