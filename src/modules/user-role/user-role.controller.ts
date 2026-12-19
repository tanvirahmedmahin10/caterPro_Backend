import type { RequestHandler } from 'express';
import AppError from '../../errors/AppError.js';
import sendResponse from '../../utils/sendResponse.js';
import { userRoles } from '../auth/auth.config.js';
import type { createUserRoleService } from './user-role.service.js';

export function listUsers(service: ReturnType<typeof createUserRoleService>): RequestHandler {
  return async (req, res) => {
    const search = req.query.search ?? '';
    const page = req.query.page ?? '1';
    if (typeof search !== 'string' || search.length > 100) throw new AppError(400, 'Search must be up to 100 characters');
    if (typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)) throw new AppError(400, 'Invalid page');
    sendResponse(res, 200, 'Users listed', await service.listUsers(res.locals.user.id, search.trim(), Number(page)));
  };
}

export function changeUserRole(service: ReturnType<typeof createUserRoleService>): RequestHandler {
  return async (req, res) => {
    const body: { email?: unknown; role?: unknown } = req.body ?? {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError(400, 'Enter a valid email address');
    }
    const role = userRoles.find((value) => value === body.role);
    if (!role) throw new AppError(400, 'Select Customer, Manager, or Admin');
    sendResponse(res, 200, 'User role updated', await service.changeRole(res.locals.user.id, email, role));
  };
}
