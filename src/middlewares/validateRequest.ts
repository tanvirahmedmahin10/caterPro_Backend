import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import AppError from '../errors/AppError.js';

export default function validateRequest(schema: ZodType): RequestHandler {
  return async (req, res, next) => {
    const result = await schema.safeParseAsync({
      body: req.body,
      params: req.params,
      query: req.query,
    });
    if (!result.success) return next(new AppError(400, 'Invalid request data'));

    // Express 5 exposes query as a getter. Keep the parsed values together.
    res.locals.validated = result.data;
    next();
  };
}
