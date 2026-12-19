import type { Types } from 'mongoose';

export interface ICategory {
  _id: Types.ObjectId;
  name: string;
  description: string;
  image: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type CategoryInput = Pick<ICategory, 'name' | 'description' | 'image'> &
  Partial<Pick<ICategory, 'isActive'>>;

export type CategoryUpdate = Partial<CategoryInput>;

export type CategoryList = { page: number; limit: number; includeInactive: boolean };
export type CategoryLookup = { id: string; includeInactive: boolean };
