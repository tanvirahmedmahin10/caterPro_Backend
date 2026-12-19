import type { RequestHandler } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import { jwtAlgorithm, jwtAudience, type createAuth } from './auth.config.js';

type Auth = ReturnType<typeof createAuth>;
type AuthLocals = { user: NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>['user'] };

export function requireUser(auth: Auth): RequestHandler<unknown, unknown, unknown, unknown, AuthLocals> {
  const jwks = createRemoteJWKSet(new URL('/api/auth/jwks', env.BETTER_AUTH_URL), {
    timeoutDuration: 2000,
  });

  return async (req, res, next) => {
    const unauthorized = new AppError(401, 'Sign in to continue');
    const token = req.get('authorization')?.match(/^Bearer ([\w.-]+)$/i)?.[1];
    if (!token) throw unauthorized;

    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, jwks, {
        issuer: env.BETTER_AUTH_URL,
        audience: jwtAudience,
        algorithms: [jwtAlgorithm],
        requiredClaims: ['sub', 'sid', 'iat', 'exp'],
        maxTokenAge: '5m',
      }));
    } catch {
      throw unauthorized;
    }

    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
      query: { disableCookieCache: true, disableRefresh: true },
    });
    if (!session || session.user.id !== payload.sub || session.session.id !== payload.sid) {
      throw unauthorized;
    }

    res.locals.user = session.user;
    next();
  };
}
