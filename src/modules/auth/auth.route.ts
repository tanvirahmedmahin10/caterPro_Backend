import type { RequestHandler } from 'express';
import { toNodeHandler } from 'better-auth/node';
import { createAuth } from './auth.config.js';

export function createAuthHandler(auth: ReturnType<typeof createAuth>): RequestHandler {
  const handler = toNodeHandler(auth);
  return (req, res) => {
    // Replace any client-supplied value with Express's connection-derived IP.
    delete req.headers['x-caterpro-client-ip'];
    if (req.ip) req.headers['x-caterpro-client-ip'] = req.ip;
    return handler(req, res);
  };
}
