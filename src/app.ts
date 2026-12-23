import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import env from './config/env.js';
import connectDB from './config/db.js';
import createRoutes from './routes/index.js';
import { createAuth } from './modules/auth/auth.config.js';
import { createAuthHandler } from './modules/auth/auth.route.js';
import { Booking } from './modules/booking/booking.model.js';
import { Category } from './modules/category/category.model.js';
import { Payment } from './modules/payment/payment.model.js';
import { Review } from './modules/review/review.model.js';
import globalErrorHandler from './middlewares/globalErrorHandler.js';
import AppError from './errors/AppError.js';
import sendResponse from './utils/sendResponse.js';
import { createSslcommerzReturnRoutes } from './modules/payment/payment.route.js';

export function createApp(auth?: ReturnType<typeof createAuth>) {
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

async function connectApp() {
  await connectDB();
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB database unavailable');

  const topology = await db.command({ hello: 1 }, { timeoutMS: 5000 });
  await Promise.all([Category.init(), Booking.init(), Payment.init(), Review.init()]);
  const client = topology.setName || topology.msg === 'isdbgrid'
    ? mongoose.connection.getClient()
    : undefined;
  return createApp(createAuth(mongodbAdapter(db, { client })));
}

let appPromise: ReturnType<typeof connectApp> | undefined;

export function initializeApp() {
  appPromise ??= connectApp().catch(async (error: unknown) => {
    console.error('Backend initialization failed:', error instanceof Error ? error.name : 'Unknown error');
    try {
      await mongoose.disconnect();
    } catch {
      console.error('Could not close the failed database connection');
    } finally {
      appPromise = undefined;
    }
    throw error;
  });
  return appPromise;
}

// Vercel invokes this Express instance directly. The standalone server owns its listener.
const app = express();
app.disable('x-powered-by');
app.use(async (req, res, next) => {
  let readyApp: Awaited<ReturnType<typeof initializeApp>>;
  try {
    readyApp = await initializeApp();
  } catch {
    res.set('Cache-Control', 'no-store');
    next(new AppError(503, 'Service unavailable'));
    return;
  }
  readyApp(req, res, next);
});
app.use(globalErrorHandler);

export default app;
