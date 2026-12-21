import { Router, type RequestHandler } from 'express';
import AppError from '../../errors/AppError.js';
import validateRequest from '../../middlewares/validateRequest.js';
import type { createAuth } from '../auth/auth.config.js';
import { requireRole, requireUser } from '../auth/auth.middleware.js';
import { categoryController } from './category.controller.js';
import { categoryCreate, categoryId, categoryList, categoryLookup, categoryOptions, categoryPatch } from './category.validation.js';

const publicOnly: RequestHandler = (_req, res, next) => {
  if (res.locals.validated.includeInactive) return next('route');
  next();
};

const signInRequired: RequestHandler = () => {
  throw new AppError(401, 'Sign in to continue');
};

export function createCategoryRoutes(auth?: ReturnType<typeof createAuth>) {
  const router = Router();
  const admin = auth ? [requireUser(auth), requireRole('ADMIN')] : [signInRequired];

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', validateRequest(categoryList), publicOnly, categoryController.list);
  router.get('/', ...admin, categoryController.list);
  router.get('/options', validateRequest(categoryOptions), publicOnly, categoryController.listOptions);
  router.get('/options', ...admin, categoryController.listOptions);
  router.get('/:id', validateRequest(categoryLookup), publicOnly, categoryController.lookup);
  router.get('/:id', ...admin, categoryController.lookup);

  router.post('/', ...admin, validateRequest(categoryCreate), categoryController.create);
  router.patch('/:id', ...admin, validateRequest(categoryPatch), categoryController.update);
  router.delete('/:id', ...admin, validateRequest(categoryId), categoryController.remove);
  return router;
}
