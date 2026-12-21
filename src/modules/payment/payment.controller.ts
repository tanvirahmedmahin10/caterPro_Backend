import type { RequestHandler } from 'express';
import AppError from '../../errors/AppError.js';
import sendResponse from '../../utils/sendResponse.js';
import type { BookingLookup } from '../booking/booking.validation.js';
import { initializePayment } from './payment.service.js';

export const startCheckout: RequestHandler = async (req, res) => {
  if (req.body !== undefined && (
    !req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).length
  )) throw new AppError(400, 'Checkout does not accept a request body.');

  const { params: { id } } = res.locals.validated as BookingLookup;
  const { id: customerId, name, email } = res.locals.user;
  const data = await initializePayment(id, { id: customerId, name, email });
  sendResponse(res, 200, 'Checkout initialized', data);
};
