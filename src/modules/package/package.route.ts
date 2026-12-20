import { Router, type RequestHandler } from 'express';
import validateRequest from '../../middlewares/validateRequest.js';
import type { createAuth } from '../auth/auth.config.js';
import { requireRole, requireUser } from '../auth/auth.middleware.js';
import { createPackageController } from './package.controller.js';
import { createPackageService } from './package.service.js';
import { managedPackageList, packageCreate, packageId, packageList, packagePatch } from './package.validation.js';

const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

export function createPackageRoutes(auth: ReturnType<typeof createAuth>) {
  const catalog = Router();
  const management = Router();
  const controller = createPackageController(createPackageService(auth));
  const verifyUser = requireUser(auth);
  const staff = requireRole('MANAGER', 'ADMIN');

  catalog.use(noStore);
  catalog.get('/', validateRequest(packageList), controller.listPublic);
  catalog.get('/:id', validateRequest(packageId), controller.lookupPublic);
  catalog.post('/', verifyUser, requireRole('MANAGER'), validateRequest(packageCreate), controller.create);
  catalog.patch('/:id', verifyUser, staff, validateRequest(packagePatch), controller.update);
  catalog.delete('/:id', verifyUser, staff, validateRequest(packageId), controller.remove);

  management.use(noStore, verifyUser, staff);
  management.get('/', validateRequest(managedPackageList), controller.listManaged);
  management.get('/:id', validateRequest(packageId), controller.lookupManaged);
  return { catalog, management };
}
