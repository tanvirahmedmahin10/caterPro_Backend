import AppError from '../../errors/AppError.js';
import type { Request } from 'express';
import { bookingLookup } from '../booking/booking.validation.js';
import { reviewCommentLimit } from './review.model.js';

export function reviewCreate(input: Pick<Request, 'params'> & { body: unknown }) {
  const lookup = bookingLookup(input);
  const { body } = input;
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError(400, 'Provide a rating and review comment.');
  if (Object.keys(body).some((key) => key !== 'rating' && key !== 'comment')) throw new AppError(400, 'Only rating and comment can be submitted.');

  const { rating, comment } = body as Record<string, unknown>;
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) throw new AppError(400, 'Choose a whole-number rating from 1 to 5.');
  const text = typeof comment === 'string' ? comment.trim() : '';
  if (!text || text.length > reviewCommentLimit) throw new AppError(400, `Enter a review of up to ${reviewCommentLimit} characters.`);
  return { bookingId: lookup.params.id, rating, comment: text };
}
