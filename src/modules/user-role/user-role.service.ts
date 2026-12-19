import { APIError } from 'better-auth/api';
import type { Where } from 'better-auth';
import AppError from '../../errors/AppError.js';
import type { createAuth, UserRole } from '../auth/auth.config.js';

type Auth = ReturnType<typeof createAuth>;

type ListedUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phoneNumber?: string;
  active?: boolean;
  createdAt: Date;
};

export function createUserRoleService(auth: Auth) {
  let previousChange = Promise.resolve();

  async function listUsers(actorId: string, search: string, page: number, role?: UserRole) {
    const { adapter } = await auth.$context;
    const pageSize = 25;
    const where: Where[] = role ? [{ field: 'role', value: role }] : [];
    if (search) where.push(
      { field: 'name', operator: 'contains', value: search, mode: 'insensitive', connector: 'OR' },
      { field: 'email', operator: 'contains', value: search, mode: 'insensitive', connector: 'OR' },
    );
    const users = await adapter.findMany<ListedUser>({
      model: 'user',
      where,
      select: ['id', 'name', 'email', 'role', 'phoneNumber', 'active', 'createdAt'],
      sortBy: { field: 'email', direction: 'asc' },
      offset: (page - 1) * pageSize,
      limit: pageSize + 1,
    });

    return {
      users: users.slice(0, pageSize).map(({ id, name, email, role, phoneNumber, active, createdAt }) => ({
        id, name, email, role, phoneNumber, active: active !== false, createdAt, isSelf: id === actorId,
      })),
      hasMore: users.length > pageSize,
    };
  }

  function changeAsAdmin<T>(actorId: string, applyChange: (context: Awaited<Auth['$context']>) => Promise<T>) {
    // Recheck the actor inside the queue so concurrent requests on this server
    // cannot let two admins remove each other's access.
    const change = previousChange.then(async () => {
      const context = await auth.$context;
      const actor = await context.adapter.findOne<{ id: string }>({
        model: 'user',
        where: [{ field: 'id', value: actorId }, { field: 'role', value: 'ADMIN' }, { field: 'active', operator: 'ne', value: false }],
        select: ['id'],
      });
      if (!actor) throw new AppError(403, 'Only an active admin can manage accounts');
      return applyChange(context);
    });
    previousChange = change.then(() => undefined, () => undefined);
    return change;
  }

  function changeRole(actorId: string, email: string, role: UserRole) {
    return changeAsAdmin(actorId, async ({ adapter }) => {
      const target = await adapter.findOne<{ id: string; email: string; role: string }>({
        model: 'user', where: [{ field: 'email', value: email }], select: ['id', 'email', 'role'],
      });
      if (!target) throw new AppError(404, 'No account matched that email');
      if (target.id === actorId) throw new AppError(403, 'You cannot change your own role');

      if (target.role !== role) {
        const updated = await adapter.update({
          model: 'user', where: [{ field: 'id', value: target.id }], update: { role, updatedAt: new Date() },
        });
        if (!updated) throw new AppError(404, 'No account matched that email');
      }
      return { email: target.email, role };
    });
  }

  function createManager(actorId: string, account: { name: string; email: string; phoneNumber: string; password: string }) {
    return changeAsAdmin(actorId, async () => {
      try {
        const { user } = await auth.api.createUser({
          body: {
            name: account.name, email: account.email, password: account.password,
            role: 'MANAGER', data: { phoneNumber: account.phoneNumber, active: true },
          },
        });
        return { email: user.email };
      } catch (error) {
        if (error instanceof APIError) {
          if (error.body?.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') {
            throw new AppError(409, 'An account with that email already exists');
          }
          if (error.status === 'BAD_REQUEST') {
            throw new AppError(400, error.body?.message ?? 'Check the account details and try again');
          }
        }
        throw error;
      }
    });
  }

  function setManagerActivity(actorId: string, id: string, active: boolean) {
    return changeAsAdmin(actorId, async ({ adapter, internalAdapter }) => {
      const where = [{ field: 'id', value: id }, { field: 'role', value: 'MANAGER' }];
      const manager = await adapter.findOne<Pick<ListedUser, 'id' | 'active'>>({
        model: 'user', where, select: ['id', 'active'],
      });
      if (!manager) throw new AppError(404, 'Manager not found');

      if (active && manager.active === false) {
        await internalAdapter.deleteUserSessions(id);
      }
      const updated = await adapter.update({ model: 'user', where, update: { active, updatedAt: new Date() } });
      if (!updated) throw new AppError(404, 'Manager not found');
      if (!active) await internalAdapter.deleteUserSessions(id);
      return { id, active };
    });
  }

  return { listUsers, changeRole, createManager, setManagerActivity };
}
