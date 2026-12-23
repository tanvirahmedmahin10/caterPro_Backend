import { Router } from 'express';
import type { createAuth } from '../auth/auth.config.js';
import { requireRole, requireUser } from '../auth/auth.middleware.js';
import validateRequest from '../../middlewares/validateRequest.js';
import { getProfile, updateProfile, changeUserRole, createManager, listUsers, updateManagerActivity } from './user-role.controller.js';
import { createProfileService } from './profile.service.js';
import { profileUpdate } from './profile.validation.js';
import { createUserRoleService } from './user-role.service.js';

export function createUserRoleRoutes(auth: ReturnType<typeof createAuth>) {
  const router = Router();
  const service = createUserRoleService(auth);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  const verifyUser = requireUser(auth);
  const profileGuards = [verifyUser, requireRole('CUSTOMER', 'MANAGER', 'ADMIN')];
  router.get('/me', ...profileGuards, getProfile);
  router.patch('/me', ...profileGuards, validateRequest(profileUpdate), updateProfile(createProfileService(auth)));

  const guards = [verifyUser, requireRole('ADMIN')];
  router.get('/', ...guards, listUsers(service));
  router.patch('/role', ...guards, changeUserRole(service));
  router.post('/managers', ...guards, createManager(service));
  router.patch('/managers/:id/activity', ...guards, updateManagerActivity(service));
  return router;
}
