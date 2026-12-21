import type { RequestHandler } from 'express';
import AppError from '../../errors/AppError.js';
import sendResponse from '../../utils/sendResponse.js';
import { userRoles } from '../auth/auth.config.js';
import type { createUserRoleService } from './user-role.service.js';
import { profileDetails, type createProfileService } from './profile.service.js';
import type { ProfileChanges } from './profile.validation.js';

export const getProfile: RequestHandler = (_req, res) => {
  const user = res.locals.user;
  sendResponse(res, 200, 'Profile retrieved', profileDetails(user, user.role));
};

export function updateProfile(service: ReturnType<typeof createProfileService>): RequestHandler {
  return async (_req, res) => {
    const { id, role } = res.locals.user;
    const changes = res.locals.validated as ProfileChanges;
    sendResponse(res, 200, 'Profile updated', await service.update(id, role, changes));
  };
}

function parseEmail(value: unknown): string {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError(400, 'Enter a valid email address');
  }
  return email;
}

export function listUsers(service: ReturnType<typeof createUserRoleService>): RequestHandler {
  return async (req, res) => {
    const search = req.query.search ?? '';
    const page = req.query.page ?? '1';
    const role = userRoles.find((value) => value === req.query.role);
    if (typeof search !== 'string' || search.length > 100) throw new AppError(400, 'Search must be up to 100 characters');
    if (typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)) throw new AppError(400, 'Invalid page');
    if (req.query.role !== undefined && !role) throw new AppError(400, 'Invalid role filter');
    sendResponse(res, 200, 'Users listed', await service.listUsers(res.locals.user.id, search.trim(), Number(page), role));
  };
}

export function changeUserRole(service: ReturnType<typeof createUserRoleService>): RequestHandler {
  return async (req, res) => {
    const body: { email?: unknown; role?: unknown } = req.body ?? {};
    const email = parseEmail(body.email);
    const role = userRoles.find((value) => value === body.role);
    if (!role) throw new AppError(400, 'Select Customer, Manager, or Admin');
    sendResponse(res, 200, 'User role updated', await service.changeRole(res.locals.user.id, email, role));
  };
}

export function createManager(service: ReturnType<typeof createUserRoleService>): RequestHandler {
  return async (req, res) => {
    const body: { name?: unknown; email?: unknown; phoneNumber?: unknown; password?: unknown } = req.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = parseEmail(body.email);
    const { phoneNumber, password } = body;
    if (!name || name.length > 100) throw new AppError(400, 'Enter a name up to 100 characters');
    if (typeof phoneNumber !== 'string' || !phoneNumber.trim()) throw new AppError(400, 'Enter a phone number');
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      throw new AppError(400, 'Enter a password of 8 to 128 characters');
    }
    sendResponse(res, 201, 'Manager created', await service.createManager(res.locals.user.id, { name, email, phoneNumber, password }));
  };
}

export function updateManagerActivity(service: ReturnType<typeof createUserRoleService>): RequestHandler {
  return async (req, res) => {
    const id = req.params.id;
    const active: unknown = req.body?.active;
    if (typeof id !== 'string' || !id || id.length > 128) throw new AppError(404, 'Manager not found');
    if (typeof active !== 'boolean') throw new AppError(400, 'Provide a boolean activity status');
    sendResponse(res, 200, 'Manager activity updated', await service.setManagerActivity(res.locals.user.id, id, active));
  };
}
