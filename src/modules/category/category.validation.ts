import type { Request } from 'express';
import mongoose from 'mongoose';
import type { CategoryInput, CategoryList, CategoryLookup, CategoryUpdate } from './category.interface.js';

export const categoryTextLimits = { name: 100, description: 2000, image: 2048 } as const;

export function isCategoryImageUrl(value: string): boolean {
  if (!/^https?:\/\/[^/\\]/i.test(value) || /\s/.test(value)) return false;
  const url = URL.parse(value);
  return Boolean(url && (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password);
}

export function categoryUpdate({ body }: { body: unknown }): CategoryUpdate | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const entries = Object.entries(body);
  if (!entries.length) return null;

  const fields: CategoryUpdate = {};
  for (const [key, value] of entries) {
    if (key === 'isActive') {
      if (typeof value !== 'boolean') return null;
      fields.isActive = value;
    } else if (key === 'name' || key === 'description' || key === 'image') {
      if (typeof value !== 'string') return null;
      const text = value.trim();
      if (!text || text.length > categoryTextLimits[key]) return null;
      if (key === 'image' && !isCategoryImageUrl(text)) return null;
      fields[key] = text;
    } else {
      return null;
    }
  }
  return fields;
}

export function categoryCreate(input: { body: unknown }): CategoryInput | null {
  const fields = categoryUpdate(input);
  if (!fields?.name || !fields.description || !fields.image) return null;
  return { ...fields, name: fields.name, description: fields.description, image: fields.image };
}

function parseIncludeInactive(value: unknown): boolean | null {
  if (value === undefined || value === 'false') return false;
  return value === 'true' ? true : null;
}

function parsePositiveInteger(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

export function categoryOptions({ query }: Pick<Request, 'query'>) {
  const includeInactive = parseIncludeInactive(query.includeInactive);
  return includeInactive === null ? null : { includeInactive };
}

export function categoryList(input: Pick<Request, 'query'>): CategoryList | null {
  const options = categoryOptions(input);
  const { query } = input;
  const page = query.page === undefined ? 1 : parsePositiveInteger(query.page);
  const limit = query.limit === undefined ? 12 : parsePositiveInteger(query.limit);
  const validPagination = page !== null && limit !== null && limit <= 100 &&
    Number.isSafeInteger((page - 1) * limit);
  if (!options || !validPagination) return null;
  return { ...options, page, limit };
}

export function categoryId({ params }: Pick<Request, 'params'>): { id: string } | null {
  const { id } = params;
  return typeof id === 'string' && mongoose.isObjectIdOrHexString(id) ? { id } : null;
}

export function categoryLookup(input: Pick<Request, 'params' | 'query'>): CategoryLookup | null {
  const params = categoryId(input);
  const includeInactive = parseIncludeInactive(input.query.includeInactive);
  if (!params || includeInactive === null) return null;
  return { ...params, includeInactive };
}

export function categoryPatch(input: Pick<Request, 'params'> & { body: unknown }) {
  const params = categoryId(input);
  const changes = categoryUpdate(input);
  return params && changes ? { ...params, changes } : null;
}
