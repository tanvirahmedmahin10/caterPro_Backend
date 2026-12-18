import type { Request, RequestHandler } from 'express';
import AppError from '../errors/AppError.js';

type RequestInput = Pick<Request, 'params' | 'query'> & { body: unknown };

export default function validateRequest<T>(
  parse: (input: RequestInput) => T | null,
): RequestHandler {
  return (req, res, next) => {
    const data = parse({ body: req.body, params: req.params, query: req.query });
    if (data === null) return next(new AppError(400, 'Invalid request data'));

    res.locals.validated = data;
    next();
  };
}
