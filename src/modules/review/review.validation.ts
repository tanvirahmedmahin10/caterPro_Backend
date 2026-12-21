import type { Request } from 'express';
import { bookingLookup } from '../booking/booking.validation.js';
import { reviewCommentLimit } from './review.model.js';

export function reviewCreate(input: Pick<Request, 'params'> & { body: unknown }) {
  const lookup = bookingLookup(input);
  const { body } = input;
  if (!lookup || !body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (Object.keys(body).some((key) => key !== 'rating' && key !== 'comment')) return null;

  const { rating, comment } = body as Record<string, unknown>;
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
      typeof comment !== 'string') return null;
  const text = comment.trim();
  if (!text || text.length > reviewCommentLimit) return null;
  return { bookingId: lookup.params.id, rating, comment: text };
}
