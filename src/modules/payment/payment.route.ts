import { Router, urlencoded } from 'express';
import type { createAuth } from '../auth/auth.config.js';
import { requireRole, requireUser } from '../auth/auth.middleware.js';
import { createPaymentHistoryService } from './payment-history.service.js';
import { createPaymentHistoryController, handlePaymentNotification, redirectToPaymentResult, returnFromSuccessfulCheckout } from './payment.controller.js';

export function createPaymentHistoryRoutes(auth: ReturnType<typeof createAuth>) {
  const router = Router();
  const controller = createPaymentHistoryController(createPaymentHistoryService(auth));
  const reader = requireRole('CUSTOMER', 'MANAGER', 'ADMIN');
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(requireUser(auth));
  router.get('/', reader, controller.list);
  router.get('/awaiting', requireRole('MANAGER', 'ADMIN'), controller.listAwaiting);
  router.get('/:id', reader, controller.detail);
  return router;
}

export function createSslcommerzReturnRoutes() {
  const router = Router();
  const parseGatewayForm = urlencoded({ extended: false, limit: '16kb' });
  router.post('/success', parseGatewayForm, returnFromSuccessfulCheckout);
  router.post('/fail', (_req, res) => redirectToPaymentResult(res, 'failed'));
  router.post('/cancel', (_req, res) => redirectToPaymentResult(res, 'cancelled'));
  router.post('/ipn', parseGatewayForm, handlePaymentNotification);
  return router;
}
