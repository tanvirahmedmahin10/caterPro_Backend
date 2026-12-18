import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import AppError from '../errors/AppError.js';

function publicError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) return new AppError(400, 'Invalid request data');
  if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
    return new AppError(409, 'Record already exists');
  }
  if (error instanceof mongoose.Error.ValidationError ||
      error instanceof mongoose.Error.CastError) {
    return new AppError(400, 'Invalid data');
  }
  if (error instanceof URIError) return new AppError(400, 'Invalid URL');
  if (error instanceof Error && 'type' in error) {
    switch (error.type) {
      case 'entity.parse.failed':
      case 'request.size.invalid':
        return new AppError(400, 'Invalid request body');
      case 'entity.too.large':
      case 'parameters.too.many':
        return new AppError(413, 'Request body too large');
      case 'encoding.unsupported':
      case 'charset.unsupported':
        return new AppError(415, 'Unsupported request encoding');
    }
  }
  return new AppError(500, 'Internal server error');
}

const globalErrorHandler = (error: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(error);

  const { statusCode, message } = publicError(error);
  res.status(statusCode).json({ success: false, message });
};

export default globalErrorHandler;
