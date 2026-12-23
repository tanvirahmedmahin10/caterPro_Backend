import type { Types } from 'mongoose';
import type { IMenuItem } from '../booking/booking.interface.js';

export interface IPackage {
  _id: Types.ObjectId;
  name: string;
  description: string;
  categoryId: Types.ObjectId;
  managerId: string;
  image: string;
  pricePerPerson: number;
  minimumGuestCount: number;
  menuItems: IMenuItem[];
  additionalInformation?: string;
  isAvailable: boolean;
  isFeatured: boolean;
  isVisible: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type PackageInput = Pick<IPackage, 'name' | 'description' | 'image' | 'pricePerPerson' | 'minimumGuestCount' | 'menuItems'> & {
  categoryId: string;
} & Partial<Pick<IPackage, 'additionalInformation' | 'isAvailable' | 'isFeatured' | 'isVisible'>>;

export type PackageUpdate = Partial<PackageInput>;

export type PackageSearch = {
  search?: string;
  categoryId?: string;
};

export type ManagedPackageQuery = PackageSearch & { isVisible?: boolean; managerId?: string };

export type PackageListQuery = PackageSearch & {
  guestCount?: number;
  minPrice?: number;
  maxPrice?: number;
  isFeatured?: boolean;
  sort?: 'priceAsc' | 'priceDesc' | 'newest';
  page: number;
  limit: number;
};

export type PackageActor = { id: string; role: 'ADMIN' | 'MANAGER' };
