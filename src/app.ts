import express, { type RequestHandler } from 'express';
import cors from 'cors';
import env from './config/env.js';
import router from './routes/index.js';
import globalErrorHandler from './middlewares/globalErrorHandler.js';
import AppError from './errors/AppError.js';
import sendResponse from './utils/sendResponse.js';

export default function createApp(authHandler?: RequestHandler) {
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
  app.use(cors({
    credentials: true,
    origin(origin, callback) {
      if (origin && origin !== env.CLIENT_ORIGIN) {
        return callback(new AppError(403, 'Origin not allowed'));
      }
      callback(null, Boolean(origin));
    },
  }));
  if (authHandler) app.all('/api/auth/*splat', authHandler);
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.use('/api/v1', router);
  app.get('/', (_req, res) => {
    sendResponse(res, 200, 'Express TypeScript API is running');
  });
  app.use((_req, _res, next) => next(new AppError(404, 'Route not found')));
  app.use(globalErrorHandler);
  return app;
}
