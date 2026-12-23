import type { Request, RequestHandler } from 'express';

type RequestInput = Pick<Request, 'params' | 'query'> & { body: unknown };

// Validators throw a public AppError with the specific correction on failure.
export default function validateRequest<T extends object>(
  parse: (input: RequestInput) => T,
): RequestHandler {
  return (req, res, next) => {
    res.locals.validated = parse({ body: req.body, params: req.params, query: req.query });
    next();
  };
}
