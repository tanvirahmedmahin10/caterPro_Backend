import { Router } from 'express';
import type { createAuth } from '../auth/auth.config.js';
import { requireRole, requireUser } from '../auth/auth.middleware.js';
import { changeUserRole, listUsers } from './user-role.controller.js';
import { createUserRoleService } from './user-role.service.js';

export function createUserRoleRoutes(auth: ReturnType<typeof createAuth>) {
  const router = Router();
  const service = createUserRoleService(auth);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  const guards = [requireUser(auth), requireRole('ADMIN')];
  router.get('/', ...guards, listUsers(service));
  router.patch('/role', ...guards, changeUserRole(service));
  return router;
}
