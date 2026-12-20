import type { Request } from 'express';
import mongoose from 'mongoose';
import { isCategoryImageUrl } from '../category/category.validation.js';
import type { PackageInput, PackageUpdate } from './package.interface.js';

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

function parseMenu(value: unknown): MenuItem[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const items: MenuItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const item: Partial<MenuItem> = {};
    for (const [key, field] of Object.entries(entry)) {
      if (key !== 'name' && key !== 'description' && key !== 'category' && key !== 'image') return null;
      if (typeof field !== 'string') return null;
      const text = field.trim();
      if (!text || text.length > packageTextLimits[key]) return null;
      if (key === 'image' && !isCategoryImageUrl(text)) return null;
      item[key] = text;
    }
    if (!item.name || !item.description || !item.category) return null;
    items.push({ ...item, name: item.name, description: item.description, category: item.category });
  }
  return items;
}

function parseChanges(body: unknown): PackageUpdate | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const entries = Object.entries(body);
  if (!entries.length) return null;

  const fields: PackageUpdate = {};
  for (const [key, value] of entries) {
    switch (key) {
      case 'name':
      case 'description':
      case 'image':
      case 'additionalInformation': {
        if (typeof value !== 'string') return null;
        const text = value.trim();
        if ((!text && key !== 'additionalInformation') || text.length > packageTextLimits[key]) return null;
        if (key === 'image' && !isCategoryImageUrl(text)) return null;
        fields[key] = text;
        break;
      }
      case 'categoryId':
        if (typeof value !== 'string' || !mongoose.isObjectIdOrHexString(value)) return null;
        fields.categoryId = value;
        break;
      case 'pricePerPerson':
      case 'minimumGuestCount':
        if (typeof value !== 'number' || !isPositiveSafeInteger(value)) return null;
        fields[key] = value;
        break;
      case 'menuItems': {
        const items = parseMenu(value);
        if (!items) return null;
        fields.menuItems = items;
        break;
      }
      case 'isAvailable':
      case 'isFeatured':
      case 'isVisible':
        if (typeof value !== 'boolean') return null;
        fields[key] = value;
        break;
      default:
        return null;
    }
  }
  return fields;
}

export function packageCreate({ body }: { body: unknown }): PackageInput | null {
  const fields = parseChanges(body);
  if (!fields) return null;
  const { name, description, categoryId, image, pricePerPerson, minimumGuestCount, menuItems } = fields;
  if (!name || !description || !categoryId || !image || !pricePerPerson || !minimumGuestCount || !menuItems) return null;
  return { ...fields, name, description, categoryId, image, pricePerPerson, minimumGuestCount, menuItems };
}

export function packageId({ params }: Pick<Request, 'params'>): { id: string } | null {
  const { id } = params;
  return typeof id === 'string' && mongoose.isObjectIdOrHexString(id) ? { id } : null;
}

export function packagePatch(input: Pick<Request, 'params'> & { body: unknown }) {
  const params = packageId(input);
  const changes = parseChanges(input.body);
  return params && changes ? { ...params, changes } : null;
}
