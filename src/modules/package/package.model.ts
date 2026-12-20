import mongoose, { Schema } from 'mongoose';
import { isCategoryImageUrl } from '../category/category.validation.js';
import type { IPackage } from './package.interface.js';
import { isPositiveSafeInteger, packageTextLimits } from './package.validation.js';

const image = {
  type: String, trim: true, maxlength: packageTextLimits.image, validate: isCategoryImageUrl,
};

const menuItemSchema = new Schema<IPackage['menuItems'][number]>(
  {
    name: { type: String, required: true, trim: true, maxlength: packageTextLimits.name },
    description: { type: String, required: true, trim: true, maxlength: packageTextLimits.description },
    category: { type: String, required: true, trim: true, maxlength: packageTextLimits.category },
    image,
  },
  { _id: false },
);

const packageSchema = new Schema<IPackage>(
  {
    name: { type: String, required: true, trim: true, maxlength: packageTextLimits.name },
    description: { type: String, required: true, trim: true, maxlength: packageTextLimits.description },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    managerId: { type: String, required: true, immutable: true, index: true },
    image: { ...image, required: true },
    pricePerPerson: { type: Number, required: true, min: 1, validate: isPositiveSafeInteger },
    minimumGuestCount: { type: Number, required: true, min: 1, validate: isPositiveSafeInteger },
    menuItems: {
      type: [menuItemSchema],
      required: true,
      validate: (items: IPackage['menuItems']) => items.length > 0,
    },
    additionalInformation: { type: String, trim: true, maxlength: packageTextLimits.additionalInformation },
    isAvailable: { type: Boolean, required: true, default: true },
    isFeatured: { type: Boolean, required: true, default: false },
    isVisible: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, versionKey: false },
);

export const Package = mongoose.model<IPackage>('Package', packageSchema);
