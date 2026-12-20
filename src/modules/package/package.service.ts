import AppError from '../../errors/AppError.js';
import type { createAuth } from '../auth/auth.config.js';
import { Category } from '../category/category.model.js';
import { categoryService } from '../category/category.service.js';
import type { PackageActor, PackageInput, PackageUpdate } from './package.interface.js';
import { Package } from './package.model.js';

function managedBy(actor: PackageActor) {
  return actor.role === 'MANAGER' ? { managerId: actor.id } : {};
}

function checkPublicationFields(actor: PackageActor, changes: PackageUpdate): void {
  if (actor.role === 'MANAGER' && (changes.isVisible !== undefined || changes.isFeatured !== undefined)) {
    throw new AppError(403, 'Only admins can change visibility or featured status');
  }
  if (actor.role === 'ADMIN' && changes.isAvailable !== undefined) {
    throw new AppError(403, 'Only the catering manager can change availability');
  }
}

export function createPackageService(auth: ReturnType<typeof createAuth>) {
  async function publicPackages() {
    const { adapter } = await auth.$context;
    const [managers, categories] = await Promise.all([
      adapter.findMany<{ id: string }>({
        model: 'user',
        where: [{ field: 'role', value: 'MANAGER' }, { field: 'active', operator: 'ne', value: false }],
        select: ['id'],
      }),
      Category.distinct('_id', { isActive: true }),
    ]);
    return {
      isAvailable: true,
      isVisible: true,
      managerId: { $in: managers.map(({ id }) => id) },
      categoryId: { $in: categories },
    };
  }

  return {
    create(actor: PackageActor, input: PackageInput) {
      checkPublicationFields(actor, input);
      return categoryService.withActiveCategory(input.categoryId, () => Package.create({ ...input, managerId: actor.id }));
    },

    async listPublic() {
      return Package.find(await publicPackages()).lean();
    },

    async lookupPublic(id: string) {
      const found = await Package.findOne({ _id: id, ...await publicPackages() }).lean();
      if (!found) throw new AppError(404, 'Package not found');
      return found;
    },

    listManaged(actor: PackageActor) {
      return Package.find(managedBy(actor)).lean();
    },

    async lookupManaged(actor: PackageActor, id: string) {
      const found = await Package.findOne({ _id: id, ...managedBy(actor) }).lean();
      if (!found) throw new AppError(404, 'Package not found');
      return found;
    },

    async update(actor: PackageActor, id: string, changes: PackageUpdate) {
      checkPublicationFields(actor, changes);
      const write = () => Package.findOneAndUpdate(
        { _id: id, ...managedBy(actor) },
        { $set: changes },
        { returnDocument: 'after', runValidators: true },
      ).lean().exec();
      const updated = changes.categoryId ? await categoryService.withActiveCategory(changes.categoryId, write) : await write();
      if (!updated) throw new AppError(404, 'Package not found');
      return updated;
    },

    async remove(actor: PackageActor, id: string) {
      // Booking records retain their own package snapshot and price.
      const result = await Package.deleteOne({ _id: id, ...managedBy(actor) });
      if (result.deletedCount === 0) throw new AppError(404, 'Package not found');
    },
  };
}
