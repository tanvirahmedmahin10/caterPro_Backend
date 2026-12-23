import AppError from '../../errors/AppError.js';
import type { Request } from 'express';
import mongoose from 'mongoose';
import { isCategoryImageUrl } from '../category/category.validation.js';
import type { PackageInput, PackageListQuery, PackageUpdate } from './package.interface.js';

type MenuItem = PackageInput['menuItems'][number];

export const packageTextLimits = {
  name: 100,
  description: 2000,
  image: 2048,
  additionalInformation: 2000,
  category: 100,
} as const;

export function isPositiveSafeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function parseMenu(value: unknown): MenuItem[] {
  if (!Array.isArray(value) || value.length === 0) throw new AppError(400, 'Add at least one menu item.');
  const items: MenuItem[] = [];
  for (const [index, entry] of value.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new AppError(400, 'Provide a name, description and category for each menu item.');
    const item: Partial<MenuItem> = {};
    for (const [key, field] of Object.entries(entry)) {
      if (key !== 'name' && key !== 'description' && key !== 'category' && key !== 'image') throw new AppError(400, 'Submit only name, description, category and image for menu items.');
      if (typeof field !== 'string') throw new AppError(400, `Enter text for menu item ${index + 1} ${key}.`);
      const text = field.trim();
      if (!text || text.length > packageTextLimits[key]) throw new AppError(400, `Enter a ${key} of up to ${packageTextLimits[key]} characters for menu item ${index + 1}.`);
      if (key === 'image' && !isCategoryImageUrl(text)) throw new AppError(400, `Enter a valid HTTP or HTTPS image URL for menu item ${index + 1}.`);
      item[key] = text;
    }
    if (!item.name || !item.description || !item.category) throw new AppError(400, `Enter a name, description and category for menu item ${index + 1}.`);
    items.push({ ...item, name: item.name, description: item.description, category: item.category });
  }
  return items;
}

function parseChanges(body: unknown): PackageUpdate {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError(400, 'Provide the package details.');
  const entries = Object.entries(body);
  if (!entries.length) throw new AppError(400, 'Provide at least one package field.');

  const fields: PackageUpdate = {};
  for (const [key, value] of entries) {
    switch (key) {
      case 'name':
      case 'description':
      case 'image':
      case 'additionalInformation': {
        const label = key === 'additionalInformation' ? 'additional information' : key;
        if (typeof value !== 'string') throw new AppError(400, `Enter text for the package ${label}.`);
        const text = value.trim();
        if ((!text && key !== 'additionalInformation') || text.length > packageTextLimits[key]) throw new AppError(400, `Enter package ${label} of up to ${packageTextLimits[key]} characters.`);
        if (key === 'image' && !isCategoryImageUrl(text)) throw new AppError(400, 'Enter a valid HTTP or HTTPS package image URL.');
        fields[key] = text;
        break;
      }
      case 'categoryId':
        if (typeof value !== 'string' || !mongoose.isObjectIdOrHexString(value)) throw new AppError(400, 'Select a valid catering category.');
        fields.categoryId = value;
        break;
      case 'pricePerPerson':
      case 'minimumGuestCount':
        if (typeof value !== 'number' || !isPositiveSafeInteger(value)) throw new AppError(400, key === 'pricePerPerson'
          ? 'Enter a positive price per person with up to two decimal places.'
          : 'Minimum guest count must be a positive whole number.');
        fields[key] = value;
        break;
      case 'menuItems': {
        fields.menuItems = parseMenu(value);
        break;
      }
      case 'isAvailable':
      case 'isFeatured':
      case 'isVisible':
        if (typeof value !== 'boolean') throw new AppError(400, 'Choose a valid availability, featured or visibility setting.');
        fields[key] = value;
        break;
      default:
        throw new AppError(400, 'Submit only editable package fields.');
    }
  }
  return fields;
}

export function packageCreate({ body }: { body: unknown }): PackageInput {
  const fields = parseChanges(body);
  const { name, description, categoryId, image, pricePerPerson, minimumGuestCount, menuItems } = fields;
  if (!name) throw new AppError(400, 'Enter a package name.');
  if (!description) throw new AppError(400, 'Enter a package description.');
  if (!categoryId) throw new AppError(400, 'Select a catering category.');
  if (!image) throw new AppError(400, 'Enter a package image URL.');
  if (!pricePerPerson) throw new AppError(400, 'Enter a price per person.');
  if (!minimumGuestCount) throw new AppError(400, 'Enter a minimum guest count.');
  if (!menuItems) throw new AppError(400, 'Add at least one menu item.');
  return { ...fields, name, description, categoryId, image, pricePerPerson, minimumGuestCount, menuItems };
}

export function packageId({ params }: Pick<Request, 'params'>): { id: string } {
  const { id } = params;
  if (typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id)) throw new AppError(400, 'Select a valid package.');
  return { id };
}

export function packagePatch(input: Pick<Request, 'params'> & { body: unknown }) {
  const params = packageId(input);
  const changes = parseChanges(input.body);
  return { ...params, changes };
}

function parseQueryInteger(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function parseSearch({ search, categoryId }: Request['query']) {
  if (search !== undefined && (typeof search !== 'string' || search.trim().length > packageTextLimits.name)) throw new AppError(400, 'Use up to 100 characters for the package search.');
  if (categoryId !== undefined && (typeof categoryId !== 'string' || !mongoose.isObjectIdOrHexString(categoryId))) throw new AppError(400, 'Select a valid catering category.');
  return { search: search?.trim(), categoryId };
}

export function managedPackageList({ query }: Pick<Request, 'query'>) {
  const filters = parseSearch(query);
  const { isVisible, managerId } = query;
  if (managerId !== undefined && (typeof managerId !== 'string' || !/^[\w-]{1,100}$/.test(managerId))) throw new AppError(400, 'Select a valid manager.');
  if (isVisible !== undefined && isVisible !== 'true' && isVisible !== 'false') throw new AppError(400, 'Choose a valid visibility filter.');
  return { ...filters, managerId, isVisible: isVisible === undefined ? undefined : isVisible === 'true' };
}

export function packageList({ query }: Pick<Request, 'query'>): PackageListQuery {
  const filters = parseSearch(query);
  const { sort, isFeatured } = query;
  if (isFeatured !== undefined && isFeatured !== 'true' && isFeatured !== 'false') throw new AppError(400, 'Choose whether to show featured packages.');
  if (sort !== undefined && sort !== 'priceAsc' && sort !== 'priceDesc' && sort !== 'newest') throw new AppError(400, 'Select a valid package sort order.');

  const guestCount = query.guestCount === undefined ? undefined : parseQueryInteger(query.guestCount);
  if (guestCount === null || guestCount === 0) throw new AppError(400, 'Guest count must be a positive whole number.');
  const minPrice = query.minPrice === undefined ? undefined : parseQueryInteger(query.minPrice);
  const maxPrice = query.maxPrice === undefined ? undefined : parseQueryInteger(query.maxPrice);
  if (minPrice === null || maxPrice === null) throw new AppError(400, 'Enter nonnegative prices with up to two decimal places.');
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) throw new AppError(400, 'Maximum price must be at least the minimum price.');

  const page = query.page === undefined ? 1 : parseQueryInteger(query.page);
  const limit = query.limit === undefined ? 12 : parseQueryInteger(query.limit);
  if (page === null || page < 1 || limit === null || limit < 1 || limit > 100) throw new AppError(400, 'Choose a positive page number and a page size from 1 to 100.');
  if (!Number.isSafeInteger((page - 1) * limit)) throw new AppError(400, 'Choose a smaller page number.');

  return {
    ...filters, guestCount, minPrice, maxPrice, sort, page, limit,
    isFeatured: isFeatured === undefined ? undefined : isFeatured === 'true',
  };
}
