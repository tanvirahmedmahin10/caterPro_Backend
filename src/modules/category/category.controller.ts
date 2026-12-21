import type { RequestHandler } from 'express';
import sendResponse from '../../utils/sendResponse.js';
import type { CategoryInput, CategoryList, CategoryLookup, CategoryUpdate } from './category.interface.js';
import { categoryService } from './category.service.js';

const create: RequestHandler = async (_req, res) => {
  sendResponse(res, 201, 'Category created', await categoryService.create(res.locals.validated as CategoryInput));
};

const list: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, 'Categories listed', await categoryService.list(res.locals.validated as CategoryList));
};

const listOptions: RequestHandler = async (_req, res) => {
  const { includeInactive } = res.locals.validated as Pick<CategoryList, 'includeInactive'>;
  sendResponse(res, 200, 'Category options listed', await categoryService.listOptions(includeInactive));
};

const lookup: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, 'Category found', await categoryService.lookup(res.locals.validated as CategoryLookup));
};

const update: RequestHandler = async (_req, res) => {
  const { id, changes } = res.locals.validated as { id: string; changes: CategoryUpdate };
  sendResponse(res, 200, 'Category updated', await categoryService.update(id, changes));
};

const remove: RequestHandler = async (_req, res) => {
  const { id } = res.locals.validated as { id: string };
  await categoryService.remove(id);
  sendResponse(res, 200, 'Category deleted');
};

export const categoryController = { create, list, listOptions, lookup, update, remove };
