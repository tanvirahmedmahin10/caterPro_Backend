import type { RequestHandler } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import { jwtAlgorithm, jwtAudience, type UserRole, type createAuth } from './auth.config.js';

type Auth = ReturnType<typeof createAuth>;
type AuthLocals = { user: NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>['user'] };
type AuthGuard = RequestHandler<unknown, unknown, unknown, unknown, AuthLocals>;

export function assertActiveUser(user: AuthLocals['user']): void {
  if (user.active === false) throw new AppError(403, 'This account is deactivated');
}

export function requireRole(role: UserRole, ...otherRoles: UserRole[]): AuthGuard {
  const allowedRoles = [role, ...otherRoles];
  return (_req, res, next) => {
    if (!res.locals.user) throw new AppError(401, 'Sign in to continue');
    if (!allowedRoles.some((allowed) => res.locals.user.role === allowed)) {
      throw new AppError(403, 'Access denied for this role');
    }
    next();
  };
}

export function requireUser(auth: Auth): AuthGuard {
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

    assertActiveUser(session.user);
    res.locals.user = session.user;
    next();
  };
}
