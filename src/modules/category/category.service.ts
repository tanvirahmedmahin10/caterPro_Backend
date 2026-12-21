import { Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import type { CategoryInput, CategoryList, CategoryLookup, CategoryUpdate } from './category.interface.js';
import { Category } from './category.model.js';

const categoryWrites = new Map<string, Promise<void>>();

function withCategoryWrite<T>(id: string, write: () => Promise<T>): Promise<T> {
  const key = id.toLowerCase();
  const result = (categoryWrites.get(key) ?? Promise.resolve()).then(write);
  const settled = result.then(() => undefined, () => undefined);
  categoryWrites.set(key, settled);
  void settled.then(() => {
    if (categoryWrites.get(key) === settled) categoryWrites.delete(key);
  });
  return result;
}

export const categoryService = {
  create(input: CategoryInput) {
    return Category.create(input);
  },

  async list({ page, limit, includeInactive }: CategoryList) {
    const filter = includeInactive ? {} : { isActive: true };
    const [categories, total] = await Promise.all([
      Category.find(filter).sort({ name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Category.countDocuments(filter),
    ]);
    return { categories, total, page, limit };
  },

  listOptions(includeInactive: boolean) {
    const filter = includeInactive ? {} : { isActive: true };
    return Category.find(filter).select('_id name isActive').sort({ name: 1, _id: 1 }).lean();
  },

  async lookup({ id, includeInactive }: CategoryLookup) {
    const category = await Category.findOne(includeInactive ? { _id: id } : { _id: id, isActive: true }).lean();
    if (!category) throw new AppError(404, 'Category not found');
    return category;
  },

  update(id: string, changes: CategoryUpdate) {
    return withCategoryWrite(id, async () => {
      const category = await Category.findByIdAndUpdate(id, { $set: changes }, {
        returnDocument: 'after', runValidators: true,
      }).lean();
      if (!category) throw new AppError(404, 'Category not found');
      return category;
    });
  },

  remove(id: string) {
    return withCategoryWrite(id, async () => {
      const categoryId = new Types.ObjectId(id);
      const reference = await Category.db.collection('packages').findOne({ categoryId }, { projection: { _id: 1 } });
      if (reference) throw new AppError(409, 'This category is used by a catering package');

      const result = await Category.deleteOne({ _id: categoryId });
      if (result.deletedCount === 0) throw new AppError(404, 'Category not found');
    });
  },

  withActiveCategory<T>(id: string, write: () => Promise<T>) {
    // Serialize package assignments with category changes in this server process.
    return withCategoryWrite(id, async () => {
      if (!await Category.exists({ _id: id, isActive: true })) {
        throw new AppError(400, 'Select an active catering category');
      }
      return write();
    });
  },
};
