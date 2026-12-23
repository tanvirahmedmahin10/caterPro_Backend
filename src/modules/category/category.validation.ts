import AppError from '../../errors/AppError.js';
import type { Request } from 'express';
import mongoose from 'mongoose';
import type { CategoryInput, CategoryList, CategoryLookup, CategoryUpdate } from './category.interface.js';

export const categoryTextLimits = { name: 100, description: 2000, image: 2048 } as const;

export function isCategoryImageUrl(value: string): boolean {
  if (!/^https?:\/\/[^/\\]/i.test(value) || /\s/.test(value)) return false;
  const url = URL.parse(value);
  return Boolean(url && (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password);
}

export function categoryUpdate({ body }: { body: unknown }): CategoryUpdate {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError(400, 'Provide the category details.');
  const entries = Object.entries(body);
  if (!entries.length) throw new AppError(400, 'Provide at least one category field.');

  const fields: CategoryUpdate = {};
  for (const [key, value] of entries) {
    if (key === 'isActive') {
      if (typeof value !== 'boolean') throw new AppError(400, 'Choose whether the category is active.');
      fields.isActive = value;
    } else if (key === 'name' || key === 'description' || key === 'image') {
      if (typeof value !== 'string') throw new AppError(400, `Enter text for the category ${key}.`);
      const text = value.trim();
      if (!text || text.length > categoryTextLimits[key]) throw new AppError(400, `Enter a category ${key} of up to ${categoryTextLimits[key]} characters.`);
      if (key === 'image' && !isCategoryImageUrl(text)) throw new AppError(400, 'Enter a valid HTTP or HTTPS category image URL.');
      fields[key] = text;
    } else {
      throw new AppError(400, 'Submit only editable category fields.');
    }
  }
  return fields;
}

export function categoryCreate(input: { body: unknown }): CategoryInput {
  const fields = categoryUpdate(input);
  if (!fields.name) throw new AppError(400, 'Enter a category name.');
  if (!fields.description) throw new AppError(400, 'Enter a category description.');
  if (!fields.image) throw new AppError(400, 'Enter a category image URL.');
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
  if (includeInactive === null) throw new AppError(400, 'Choose whether to include inactive categories.');
  return { includeInactive };
}

export function categoryList(input: Pick<Request, 'query'>): CategoryList {
  const options = categoryOptions(input);
  const { query } = input;
  const page = query.page === undefined ? 1 : parsePositiveInteger(query.page);
  const limit = query.limit === undefined ? 12 : parsePositiveInteger(query.limit);
  const validPagination = page !== null && limit !== null && limit <= 100 &&
    Number.isSafeInteger((page - 1) * limit);
  if (!validPagination) throw new AppError(400, 'Choose a positive page number and a page size from 1 to 100.');
  return { ...options, page, limit };
}

export function categoryId({ params }: Pick<Request, 'params'>): { id: string } {
  const { id } = params;
  if (typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id)) throw new AppError(400, 'Select a valid category.');
  return { id };
}

export function categoryLookup(input: Pick<Request, 'params' | 'query'>): CategoryLookup {
  const params = categoryId(input);
  const { includeInactive } = categoryOptions(input);
  return { ...params, includeInactive };
}

export function categoryPatch(input: Pick<Request, 'params'> & { body: unknown }) {
  const params = categoryId(input);
  const changes = categoryUpdate(input);
  return { ...params, changes };
}
