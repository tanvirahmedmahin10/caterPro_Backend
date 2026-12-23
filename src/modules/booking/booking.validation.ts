import AppError from '../../errors/AppError.js';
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

export function adminBookingFilters({ query }: Pick<Request, 'query'>): AdminBookingFilters {
  const { customerName, managerId, eventDate, bookingStatus, paymentStatus, moderationHeld } = query;
  const name = customerName === undefined ? '' : readText(customerName, 100);
  if (name === null) throw new AppError(400, 'Use up to 100 characters for the customer name.');
  if (managerId !== undefined && (typeof managerId !== 'string' || !/^[\w-]{1,100}$/.test(managerId))) throw new AppError(400, 'Select a valid manager.');
  const status = (['PENDING', ...bookingStatusTargets] as const).find((value) => value === bookingStatus);
  const payment = (['PENDING', 'PAID', 'FAILED', 'REFUNDED'] as const).find((value) => value === paymentStatus);
  if (bookingStatus !== undefined && !status) throw new AppError(400, 'Select a valid booking status.');
  if (paymentStatus !== undefined && !payment) throw new AppError(400, 'Select a valid payment status.');
  if (moderationHeld !== undefined && moderationHeld !== 'true' && moderationHeld !== 'false') throw new AppError(400, 'Choose a valid hold filter.');

  let day: Date | undefined;
  if (eventDate !== undefined) {
    if (typeof eventDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) throw new AppError(400, 'Use YYYY-MM-DD for the event date.');
    const utc = new Date(eventDate);
    if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== eventDate) throw new AppError(400, 'Enter a valid calendar date.');
    day = new Date(`${eventDate}T00:00:00+06:00`);
  }
  return {
    customerName: name || undefined, managerId, eventDate: day, bookingStatus: status, paymentStatus: payment,
    moderationHeld: moderationHeld === undefined ? undefined : moderationHeld === 'true',
  };
}

export function bookingCreate({ body }: { body: unknown }): BookingInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError(400, 'Provide the event and package details.');
  if (Object.keys(body).some((key) => !bookingFields.includes(key))) throw new AppError(400, 'Submit only the booking form fields.');

  const fields = body as Record<string, unknown>;
  const { packageId, guestCount } = fields;
  if (typeof packageId !== 'string' || !mongoose.isObjectIdOrHexString(packageId)) throw new AppError(400, 'Select a valid catering package.');
  if (typeof guestCount !== 'number' || !Number.isSafeInteger(guestCount) || guestCount < 1) throw new AppError(400, 'Guest count must be a positive whole number.');

  const eventName = readText(fields.eventName, 100);
  const eventType = readText(fields.eventType, 100);
  const eventLocation = readText(fields.eventLocation, 300);
  const eventDate = readEventDate(fields.eventDate);
  const contactNumber = readText(fields.contactNumber, 30)?.replace(/[ ().-]/g, '');
  const specialInstructions = fields.specialInstructions === undefined
    ? ''
    : readText(fields.specialInstructions, 2000);
  if (!eventName) throw new AppError(400, 'Enter an event name of up to 100 characters.');
  if (!eventType) throw new AppError(400, 'Enter an event type of up to 100 characters.');
  if (!eventLocation) throw new AppError(400, 'Enter an event location of up to 300 characters.');
  if (!eventDate) throw new AppError(400, 'Choose a valid event date after today in Dhaka.');
  if (specialInstructions === null) throw new AppError(400, 'Use up to 2000 characters for special instructions.');
  if (!contactNumber || !/^\+?\d{7,15}$/.test(contactNumber)) throw new AppError(400, 'Enter a contact number with 7 to 15 digits.');

  return { packageId, eventName, eventType, eventDate, eventLocation, guestCount, contactNumber, specialInstructions };
}

export function bookingLookup({ params }: Pick<Request, 'params'>): BookingLookup {
  const { id } = params;
  if (typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id)) throw new AppError(400, 'Select a valid booking.');
  return { params: { id } };
}

export function bookingStatusUpdate(input: Pick<Request, 'params'> & { body: unknown }): BookingStatusUpdate {
  const lookup = bookingLookup(input);
  const { body } = input;
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError(400, 'Provide a booking status.');
  if (Object.keys(body).some((key) => key !== 'status' && key !== 'reason')) throw new AppError(400, 'Only status and reason can be submitted.');

  const fields = body as Record<string, unknown>;
  const status = bookingStatusTargets.find((target) => target === fields.status);
  if (!status) throw new AppError(400, 'Select a valid booking status.');
  if (fields.reason === undefined) return { ...lookup, status };
  if (status !== 'REJECTED' && status !== 'CANCELLED') throw new AppError(400, 'A reason is allowed only for rejection or cancellation.');

  const reason = readText(fields.reason, 2000);
  if (!reason) throw new AppError(400, 'Enter a reason of up to 2000 characters.');
  return { ...lookup, status, reason };
}

export function bookingIssueUpdate(input: Pick<Request, 'params'> & { body: unknown }): BookingIssueUpdate {
  const lookup = bookingLookup(input);
  const { body } = input;
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError(400, 'Provide the booking issue details.');
  if (Object.keys(body).some((key) => key !== 'action' && key !== 'note' && key !== 'issueId')) throw new AppError(400, 'Only action, note and issue ID can be submitted.');
  const { action, note: rawNote, issueId } = body as Record<string, unknown>;
  const note = readText(rawNote, 2000);
  if (!note) throw new AppError(400, 'Enter an issue note of up to 2000 characters.');
  if ((action === 'REPORT' || action === 'HOLD' || action === 'RELEASE') && issueId === undefined) {
    return { ...lookup, action, note };
  }
  if (action === 'RESOLVE' && typeof issueId === 'string' && mongoose.isObjectIdOrHexString(issueId)) {
    return { ...lookup, action, issueId, note };
  }
  throw new AppError(400, 'Select a valid issue action and include an issue ID only when resolving an issue.');
}
