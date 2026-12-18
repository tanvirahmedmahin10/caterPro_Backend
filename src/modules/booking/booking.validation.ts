import type { Request } from 'express';
import mongoose from 'mongoose';

export type BookingLookup = { params: { id: string } };

export function bookingLookup({ params }: Pick<Request, 'params'>): BookingLookup | null {
  const { id } = params;
  if (typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id)) return null;
  return { params: { id } };
}
