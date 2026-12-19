import AppError from '../../errors/AppError.js';
import type { createAuth, UserRole } from '../auth/auth.config.js';

type ListedUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phoneNumber?: string;
  active?: boolean;
  createdAt: Date;
};

export function createUserRoleService(auth: ReturnType<typeof createAuth>) {
  let previousChange = Promise.resolve();

  async function listUsers(actorId: string, search: string, page: number) {
    const { adapter } = await auth.$context;
    const pageSize = 25;
    const users = await adapter.findMany<ListedUser>({
      model: 'user',
      where: search ? [
        { field: 'name', operator: 'contains', value: search, mode: 'insensitive', connector: 'OR' },
        { field: 'email', operator: 'contains', value: search, mode: 'insensitive', connector: 'OR' },
      ] : undefined,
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

  function changeRole(actorId: string, email: string, role: UserRole) {
    // Recheck the actor inside the queue so concurrent requests on this server
    // cannot let two admins remove each other's access.
    const change = previousChange.then(async () => {
      const { adapter } = await auth.$context;
      const actor = await adapter.findOne<{ id: string }>({
        model: 'user',
        where: [{ field: 'id', value: actorId }, { field: 'role', value: 'ADMIN' }, { field: 'active', operator: 'ne', value: false }],
        select: ['id'],
      });
      if (!actor) throw new AppError(403, 'Only an active admin can change user roles');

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
    previousChange = change.then(() => undefined, () => undefined);
    return change;
  }

  return { listUsers, changeRole };
}
