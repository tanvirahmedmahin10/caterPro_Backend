import { Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import type { CategoryInput, CategoryList, CategoryLookup, CategoryUpdate } from './category.interface.js';
import { Category } from './category.model.js';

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

  async lookup({ id, includeInactive }: CategoryLookup) {
    const category = await Category.findOne(includeInactive ? { _id: id } : { _id: id, isActive: true }).lean();
    if (!category) throw new AppError(404, 'Category not found');
    return category;
  },

  async update(id: string, changes: CategoryUpdate) {
    const category = await Category.findByIdAndUpdate(id, { $set: changes }, {
      returnDocument: 'after', runValidators: true,
    }).lean();
    if (!category) throw new AppError(404, 'Category not found');
    return category;
  },

  async remove(id: string) {
    const categoryId = new Types.ObjectId(id);
    // Match the planned Package.categoryId reference without loading a Package model.
    const reference = await Category.db.collection('packages').findOne({ categoryId }, { projection: { _id: 1 } });
    if (reference) throw new AppError(409, 'This category is used by a catering package');

    const result = await Category.deleteOne({ _id: categoryId });
    if (result.deletedCount === 0) throw new AppError(404, 'Category not found');
  },
};
