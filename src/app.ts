import express from 'express';
import cors from 'cors';
import env from './config/env.js';
import createRoutes from './routes/index.js';
import type { createAuth } from './modules/auth/auth.config.js';
import { createAuthHandler } from './modules/auth/auth.route.js';
import globalErrorHandler from './middlewares/globalErrorHandler.js';
import AppError from './errors/AppError.js';
import sendResponse from './utils/sendResponse.js';
import { createSslcommerzReturnRoutes } from './modules/payment/payment.route.js';

export default function createApp(auth?: ReturnType<typeof createAuth>) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });
  // SSLCommerz sends cross-site form posts that do not use a customer session.
  if (auth) app.use('/api/v1/payments/sslcommerz', createSslcommerzReturnRoutes());
  app.use(cors({
    credentials: true,
    origin(origin, callback) {
      if (origin && origin !== env.CLIENT_ORIGIN) {
        return callback(new AppError(403, 'Origin not allowed'));
      }
      callback(null, Boolean(origin));
    },
  }));
  if (auth) app.use(createAuthHandler(auth));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.use('/api/v1', createRoutes(auth));
  app.get('/', (_req, res) => {
    sendResponse(res, 200, 'Express TypeScript API is running');
  });
  app.use((_req, _res, next) => next(new AppError(404, 'Route not found')));
  app.use(globalErrorHandler);
  return app;
}
