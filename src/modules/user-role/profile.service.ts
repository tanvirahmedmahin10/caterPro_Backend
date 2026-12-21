import type { Where } from 'better-auth';
import AppError from '../../errors/AppError.js';
import type { createAuth, UserRole } from '../auth/auth.config.js';
import { businessProfileFields, type ProfileChanges } from './profile.validation.js';

type ProfileRole = Extract<UserRole, 'CUSTOMER' | 'MANAGER'>;

type ProfileRecord = Omit<ProfileChanges, 'image'> & {
  name: string;
  email: string;
  image?: string | null;
};

export function profileDetails(user: ProfileRecord, role: ProfileRole) {
  const personal = {
    name: user.name,
    email: user.email,
    phoneNumber: user.phoneNumber ?? '',
    image: user.image ?? '',
  };
  if (role !== 'MANAGER') return personal;

  return {
    ...personal,
    businessName: user.businessName ?? '',
    businessDescription: user.businessDescription ?? '',
    businessPhone: user.businessPhone ?? '',
    businessAddress: user.businessAddress ?? '',
    businessImage: user.businessImage ?? '',
  };
}

export function createProfileService(auth: ReturnType<typeof createAuth>) {
  return {
    async update(id: string, role: ProfileRole, changes: ProfileChanges) {
      if (role !== 'MANAGER' && businessProfileFields.some((field) => field in changes)) {
        throw new AppError(403, 'Only managers can update business information.');
      }

      const { adapter } = await auth.$context;
      const where: Where[] = [
        { field: 'id', value: id },
        { field: 'role', value: role },
        { field: 'active', operator: 'ne', value: false },
      ];
      const updated = await adapter.update<ProfileRecord>({
        model: 'user',
        where,
        update: { ...changes, updatedAt: new Date() },
      });
      if (!updated) throw new AppError(403, 'Your account no longer has access. Sign in again.');
      return profileDetails(updated, role);
    },
  };
}
