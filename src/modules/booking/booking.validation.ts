import type { Request } from 'express';
import mongoose from 'mongoose';
import {
  bookingStatusTargets, type AdminBookingFilters, type BookingInput, type BookingIssueChange, type BookingStatusChange,
} from './booking.interface.js';

export type BookingLookup = { params: { id: string } };
export type BookingStatusUpdate = BookingLookup & BookingStatusChange;
export type BookingIssueUpdate = BookingLookup & BookingIssueChange;

const dhakaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' });
const bookingFields = [
  'packageId', 'eventName', 'eventType', 'eventDate', 'eventLocation',
  'guestCount', 'contactNumber', 'specialInstructions',
];

function readText(value: unknown, maxLength: number) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length <= maxLength ? text : null;
}

function readEventDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d)?$/.test(value)) return null;
  const date = value.slice(0, 10);
  const time = value.length === 10 ? '00:00' : value.slice(11);
  const utcDate = new Date(date);
  if (Number.isNaN(utcDate.getTime()) || utcDate.toISOString().slice(0, 10) !== date) return null;
  if (date <= dhakaDate.format(new Date())) return null;
  return new Date(`${date}T${time}:00+06:00`);
}

export function adminBookingFilters({ query }: Pick<Request, 'query'>): AdminBookingFilters | null {
  const { customerName, managerId, eventDate, bookingStatus, paymentStatus, moderationHeld } = query;
  const name = customerName === undefined ? '' : readText(customerName, 100);
  if (name === null) return null;
  if (managerId !== undefined && (typeof managerId !== 'string' || !/^[\w-]{1,100}$/.test(managerId))) return null;
  const status = (['PENDING', ...bookingStatusTargets] as const).find((value) => value === bookingStatus);
  const payment = (['PENDING', 'PAID', 'FAILED', 'REFUNDED'] as const).find((value) => value === paymentStatus);
  if ((bookingStatus !== undefined && !status) || (paymentStatus !== undefined && !payment)) return null;
  if (moderationHeld !== undefined && moderationHeld !== 'true' && moderationHeld !== 'false') return null;

  let day: Date | undefined;
  if (eventDate !== undefined) {
    if (typeof eventDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return null;
    const utc = new Date(eventDate);
    if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== eventDate) return null;
    day = new Date(`${eventDate}T00:00:00+06:00`);
  }
  return {
    customerName: name || undefined, managerId, eventDate: day, bookingStatus: status, paymentStatus: payment,
    moderationHeld: moderationHeld === undefined ? undefined : moderationHeld === 'true',
  };
}

export function bookingCreate({ body }: { body: unknown }): BookingInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (Object.keys(body).some((key) => !bookingFields.includes(key))) return null;

  const fields = body as Record<string, unknown>;
  const { packageId, guestCount } = fields;
  if (typeof packageId !== 'string' || !mongoose.isObjectIdOrHexString(packageId)) return null;
  if (typeof guestCount !== 'number' || !Number.isSafeInteger(guestCount) || guestCount < 1) return null;

  const eventName = readText(fields.eventName, 100);
  const eventType = readText(fields.eventType, 100);
  const eventLocation = readText(fields.eventLocation, 300);
  const eventDate = readEventDate(fields.eventDate);
  const contactNumber = readText(fields.contactNumber, 30)?.replace(/[ ().-]/g, '');
  const specialInstructions = fields.specialInstructions === undefined
    ? ''
    : readText(fields.specialInstructions, 2000);
  if (!eventName || !eventType || !eventLocation || !eventDate || specialInstructions === null) return null;
  if (!contactNumber || !/^\+?\d{7,15}$/.test(contactNumber)) return null;

  return { packageId, eventName, eventType, eventDate, eventLocation, guestCount, contactNumber, specialInstructions };
}

export function bookingLookup({ params }: Pick<Request, 'params'>): BookingLookup | null {
  const { id } = params;
  if (typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id)) return null;
  return { params: { id } };
}

export function bookingStatusUpdate(input: Pick<Request, 'params'> & { body: unknown }): BookingStatusUpdate | null {
  const lookup = bookingLookup(input);
  const { body } = input;
  if (!lookup || !body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (Object.keys(body).some((key) => key !== 'status' && key !== 'reason')) return null;

  const fields = body as Record<string, unknown>;
  const status = bookingStatusTargets.find((target) => target === fields.status);
  if (!status) return null;
  if (fields.reason === undefined) return { ...lookup, status };
  if (status !== 'REJECTED' && status !== 'CANCELLED') return null;

  const reason = readText(fields.reason, 2000);
  return reason ? { ...lookup, status, reason } : null;
}

export function bookingIssueUpdate(input: Pick<Request, 'params'> & { body: unknown }): BookingIssueUpdate | null {
  const lookup = bookingLookup(input);
  const { body } = input;
  if (!lookup || !body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (Object.keys(body).some((key) => key !== 'action' && key !== 'note' && key !== 'issueId')) return null;
  const { action, note: rawNote, issueId } = body as Record<string, unknown>;
  const note = readText(rawNote, 2000);
  if (!note) return null;
  if ((action === 'REPORT' || action === 'HOLD' || action === 'RELEASE') && issueId === undefined) {
    return { ...lookup, action, note };
  }
  if (action === 'RESOLVE' && typeof issueId === 'string' && mongoose.isObjectIdOrHexString(issueId)) {
    return { ...lookup, action, issueId, note };
  }
  return null;
}
