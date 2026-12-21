import type { RequestHandler } from 'express';
import sendResponse from '../../utils/sendResponse.js';
import { createReview, listLatestReviews } from './review.service.js';

export const submitReview: RequestHandler = async (_req, res) => {
  const review = await createReview(res.locals.user, res.locals.validated);
  sendResponse(res, 201, 'Review published', review);
};

export const getLatestReviews: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, 'Reviews retrieved', await listLatestReviews());
};
