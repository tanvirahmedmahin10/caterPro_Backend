import { raw, Router } from 'express';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import { maxProfileImageSize, uploadProfileImage } from './auth-image.service.js';
import { userRoles, type createAuth } from './auth.config.js';
import { assertActiveUser, requireRole, requireUser } from './auth.middleware.js';
import sendResponse from '../../utils/sendResponse.js';

export function createAuthHandler(auth: ReturnType<typeof createAuth>) {
  const router = Router();
  const handler = toNodeHandler(auth);
  const recentUploads = new Set<string>();
  const verifyUser = requireUser(auth);

  router.use('/api/v1/auth', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/api/v1/auth/me', verifyUser, (_req, res) => {
    const { id, name, email, role, image } = res.locals.user;
    sendResponse(res, 200, 'User verified', { id, name, email, role, image: image ?? undefined });
  });

  for (const role of userRoles) {
    router.get(`/api/v1/auth/access/${role.toLowerCase()}`, verifyUser, requireRole(role), (_req, res) => {
      res.status(204).end();
    });
  }

  router.post('/api/auth/profile-image', async (req, res, next) => {
    if (req.get('origin') !== env.CLIENT_ORIGIN) throw new AppError(403, 'Origin not allowed.');
    const headers = fromNodeHeaders(req.headers);
    const session = await auth.api.getSession({ headers, query: { disableCookieCache: true } });
    if (!session) throw new AppError(401, 'Log in to upload a profile photo.');
    assertActiveUser(session.user);
    res.locals.auth = { headers, userId: session.user.id };
    next();
  }, raw({ type: ['image/jpeg', 'image/png'], limit: maxProfileImageSize, inflate: false }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body)) throw new AppError(400, 'Choose a JPEG or PNG photo.');
    const { headers, userId } = res.locals.auth as { headers: Headers; userId: string };
    if (recentUploads.has(userId)) throw new AppError(429, 'Please wait before trying another upload.');
    recentUploads.add(userId);
    setTimeout(() => recentUploads.delete(userId), 20_000).unref();

    const image = await uploadProfileImage(req.body, req.get('content-type')?.split(';')[0] ?? '');
    await auth.api.updateUser({ headers, body: { image } });
    res.set('Cache-Control', 'no-store').json({ image });
  });

  router.all('/api/auth/*splat', (req, res) => {
    // Replace any client-supplied value with Express's connection-derived IP.
    delete req.headers['x-caterpro-client-ip'];
    if (req.ip) req.headers['x-caterpro-client-ip'] = req.ip;
    return handler(req, res);
  });
  return router;
}
