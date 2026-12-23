import type { QueryFilter, SortOrder } from 'mongoose';
import AppError from '../../errors/AppError.js';
import type { createAuth } from '../auth/auth.config.js';
import { Category } from '../category/category.model.js';
import { categoryService } from '../category/category.service.js';
import type { IPackage, ManagedPackageQuery, PackageActor, PackageInput, PackageListQuery, PackageUpdate } from './package.interface.js';
import { Package } from './package.model.js';

const published = { isAvailable: true, isVisible: true };
const activeManager = [
  { field: 'role', value: 'MANAGER' },
  { field: 'active', operator: 'ne' as const, value: false },
];

type RecommendationCandidate = Pick<IPackage,
  '_id' | 'name' | 'description' | 'pricePerPerson' | 'minimumGuestCount' | 'menuItems' | 'additionalInformation'
> & { categoryName: string };

function managedBy(actor: PackageActor) {
  return actor.role === 'MANAGER' ? { managerId: actor.id } : {};
}

function nameSearch(search: string) {
  // Treat punctuation in a package name as literal text.
  const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { $regex: escapedSearch, $options: 'i' };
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
  async function activeManagerIds() {
    const { adapter } = await auth.$context;
    const ids: string[] = [];
    const limit = 100;
    for (let offset = 0; ; offset += limit) {
      const page = await adapter.findMany<{ id: string }>({
        model: 'user', where: activeManager, select: ['id'],
        sortBy: { field: 'id', direction: 'asc' }, offset, limit,
      });
      ids.push(...page.map(({ id }) => id));
      if (page.length < limit) return ids;
    }
  }

  async function publicPackages(categoryId?: string) {
    const [managers, categories] = await Promise.all([
      activeManagerIds(),
      Category.distinct('_id', categoryId ? { _id: categoryId, isActive: true } : { isActive: true }),
    ]);
    return {
      ...published,
      managerId: { $in: managers },
      categoryId: { $in: categories },
    };
  }

  async function findPublishedPackage(id: string) {
    const item = await Package.findOne({ _id: id, ...published }).lean();
    if (!item) throw new AppError(404, 'Package not found');

    const { adapter } = await auth.$context;
    const [category, manager] = await Promise.all([
      Category.findOne({ _id: item.categoryId, isActive: true }).select('name').lean(),
      adapter.findOne<{
        name: string;
        businessName?: string;
        businessDescription?: string;
        businessAddress?: string;
        businessImage?: string;
        businessPhone?: string;
      }>({
        model: 'user',
        where: [{ field: 'id', value: item.managerId }, ...activeManager],
        select: ['name', 'businessName', 'businessDescription', 'businessAddress', 'businessImage', 'businessPhone'],
      }),
    ]);
    if (!category || !manager) throw new AppError(404, 'Package not found');
    return { item, category, manager };
  }

  return {
    async recommendationCandidates(guestCount: number | undefined, maxPrice: number) {
      const filter = await publicPackages();
      return Package.aggregate([
        { $match: {
          ...filter,
          pricePerPerson: { $gt: 0, $lte: maxPrice },
          minimumGuestCount: { $gt: 0, ...(guestCount !== undefined && { $lte: guestCount }) },
          'menuItems.0': { $exists: true },
        } },
        { $sort: { pricePerPerson: 1, _id: 1 } },
        { $lookup: { from: Category.collection.name, localField: 'categoryId', foreignField: '_id', as: 'category' } },
        { $unwind: '$category' },
        { $match: { 'category.isActive': true } },
        { $project: {
          name: 1, description: 1, categoryName: '$category.name', pricePerPerson: 1, minimumGuestCount: 1,
          'menuItems.name': 1, 'menuItems.category': 1, 'menuItems.description': 1, additionalInformation: 1,
        } },
      ]).cursor<RecommendationCandidate>({ batchSize: 20 });
    },

    create(actor: PackageActor, input: PackageInput) {
      checkPublicationFields(actor, input);
      const packageData = { ...input, managerId: actor.id };
      return categoryService.withActiveCategory(input.categoryId, () => Package.create(packageData));
    },

    async listPublic({ search, categoryId, guestCount, minPrice, maxPrice, isFeatured, sort, page, limit }: PackageListQuery) {
      const filter: QueryFilter<IPackage> = await publicPackages(categoryId);
      if (guestCount !== undefined) filter.minimumGuestCount = { $lte: guestCount };
      if (isFeatured !== undefined) filter.isFeatured = isFeatured;
      if (search) filter.name = nameSearch(search);

      const priceRange: { $gte?: number; $lte?: number } = {};
      if (minPrice !== undefined) priceRange.$gte = minPrice;
      if (maxPrice !== undefined) priceRange.$lte = maxPrice;
      if (minPrice !== undefined || maxPrice !== undefined) filter.pricePerPerson = priceRange;

      const orders: Record<string, Record<string, SortOrder>> = {
        priceAsc: { pricePerPerson: 1, _id: 1 },
        priceDesc: { pricePerPerson: -1, _id: 1 },
        newest: { _id: -1 },
        default: { _id: 1 },
      };
      const order = orders[sort ?? 'default'];
      const skip = (page - 1) * limit;

      const [packages, total] = await Promise.all([
        Package.find(filter).sort(order).skip(skip).limit(limit).lean(),
        Package.countDocuments(filter),
      ]);
      return { packages, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
    },

    async lookupPublic(id: string) {
      const { item, manager } = await findPublishedPackage(id);
      const { name, businessName, businessDescription, businessAddress, businessImage, businessPhone } = manager;
      return { ...item, manager: { name, businessName, businessDescription, businessAddress, businessImage, businessPhone } };
    },

    async lookupBookable(id: string) {
      const { item, category } = await findPublishedPackage(id);
      return { item, categoryName: category.name };
    },

    listManaged(actor: PackageActor, { search, categoryId, isVisible, managerId }: ManagedPackageQuery) {
      const filter: QueryFilter<IPackage> = managedBy(actor);
      if (actor.role === 'ADMIN' && managerId) filter.managerId = managerId;
      if (search) filter.name = nameSearch(search);
      if (categoryId) filter.categoryId = categoryId;
      if (isVisible !== undefined) filter.isVisible = isVisible;
      return Package.find(filter).lean();
    },

    async lookupManaged(actor: PackageActor, id: string) {
      const found = await Package.findOne({ _id: id, ...managedBy(actor) }).lean();
      if (!found) throw new AppError(404, 'Package not found');
      return found;
    },

    async update(actor: PackageActor, id: string, changes: PackageUpdate) {
      checkPublicationFields(actor, changes);
      const filter = { _id: id, ...managedBy(actor) };
      const updatePackage = () => Package.findOneAndUpdate(
        filter,
        { $set: changes },
        { returnDocument: 'after', runValidators: true },
      ).lean().exec();
      const updated = changes.categoryId
        ? await categoryService.withActiveCategory(changes.categoryId, updatePackage)
        : await updatePackage();
      if (!updated) throw new AppError(404, 'Package not found');
      return updated;
    },

    async remove(actor: PackageActor, id: string) {
      // Booking records retain their own package snapshot and price.
      const filter = { _id: id, ...managedBy(actor) };
      const { deletedCount } = await Package.deleteOne(filter);
      if (deletedCount === 0) throw new AppError(404, 'Package not found');
    },
  };
}
