import { Router, urlencoded } from 'express';
import { handlePaymentNotification, redirectToPaymentResult, returnFromSuccessfulCheckout } from './payment.controller.js';

export function createSslcommerzReturnRoutes() {
  const router = Router();
  const parseGatewayForm = urlencoded({ extended: false, limit: '16kb' });
  router.post('/success', parseGatewayForm, returnFromSuccessfulCheckout);
  router.post('/fail', (_req, res) => redirectToPaymentResult(res, 'failed'));
  router.post('/cancel', (_req, res) => redirectToPaymentResult(res, 'cancelled'));
  router.post('/ipn', parseGatewayForm, handlePaymentNotification);
  return router;
}
