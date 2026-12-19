import mongoose, { Schema } from 'mongoose';
import type { ICategory } from './category.interface.js';
import { categoryTextLimits, isCategoryImageUrl } from './category.validation.js';

const categorySchema = new Schema<ICategory>(
  {
    name: { type: String, required: true, trim: true, maxlength: categoryTextLimits.name },
    description: { type: String, required: true, trim: true, maxlength: categoryTextLimits.description },
    image: { type: String, required: true, trim: true, maxlength: categoryTextLimits.image, validate: isCategoryImageUrl },
    isActive: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, versionKey: false },
);

categorySchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const Category = mongoose.model<ICategory>('Category', categorySchema);
