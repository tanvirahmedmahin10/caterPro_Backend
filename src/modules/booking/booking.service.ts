import { Types, type QueryFilter } from 'mongoose';
import AppError from '../../errors/AppError.js';
import type { createAuth } from '../auth/auth.config.js';
import { createPackageService } from '../package/package.service.js';
import { withPaymentRecordStatus } from '../payment/payment.service.js';
import { reviewedBookingIds } from '../review/review.service.js';
import type {
  AdminBookingFilters, BookingActor, BookingInput, BookingIssueChange, BookingStatusChange, IBooking, IStatusHistory, TBookingStatus,
} from './booking.interface.js';
import { Booking } from './booking.model.js';
import { moderatableBookingStatuses } from './booking.interface.js';

const adminDetails = '+issues +moderationHistory';

const statusTransitions: Record<BookingStatusChange['status'], {
  from: TBookingStatus;
  role: 'CUSTOMER' | 'MANAGER';
}> = {
  CONFIRMED: { from: 'PENDING', role: 'MANAGER' },
  REJECTED: { from: 'PENDING', role: 'MANAGER' },
  CANCELLED: { from: 'PENDING', role: 'CUSTOMER' },
  PREPARATION: { from: 'CONFIRMED', role: 'MANAGER' },
  IN_PROGRESS: { from: 'PREPARATION', role: 'MANAGER' },
  COMPLETED: { from: 'IN_PROGRESS', role: 'MANAGER' },
};

export function bookingScope(actor: BookingActor): QueryFilter<IBooking> {
  if (actor.role === 'CUSTOMER') return { customerId: actor.id };
  if (actor.role === 'MANAGER') return { managerId: actor.id };
  if (actor.role === 'ADMIN') return {};
  throw new AppError(403, 'Access denied for this role');
}

export function createBookingService(auth: ReturnType<typeof createAuth>) {
  const packages = createPackageService(auth);

  async function matchingCustomerIds(name: string) {
    const { adapter } = await auth.$context;
    const ids: string[] = [];
    const limit = 100;
    for (let offset = 0; ; offset += limit) {
      const users = await adapter.findMany<{ id: string }>({
        model: 'user',
        where: [{ field: 'name', operator: 'contains', mode: 'insensitive', value: name }],
        select: ['id'],
        sortBy: { field: 'id', direction: 'asc' },
        limit,
        offset,
      });
      ids.push(...users.map(({ id }) => id));
      if (users.length < limit) return ids;
    }
  }

  return {
    async createBooking(customerId: string, input: BookingInput) {
      const { item, categoryName } = await packages.lookupBookable(input.packageId);
      const { name, description, image, minimumGuestCount, menuItems, pricePerPerson } = item;
      if (!Number.isSafeInteger(minimumGuestCount) || minimumGuestCount < 1 ||
          !Array.isArray(menuItems) || !menuItems.length) {
        throw new AppError(409, 'This package has incomplete booking details');
      }
      if (input.guestCount < minimumGuestCount) {
        throw new AppError(400, `This package requires at least ${minimumGuestCount} guests`);
      }
      if (!Number.isSafeInteger(pricePerPerson) || pricePerPerson < 1) {
        throw new AppError(409, 'This package has an invalid price');
      }
      const totalAmount = pricePerPerson * input.guestCount;
      if (!Number.isSafeInteger(totalAmount)) {
        throw new AppError(400, 'The booking total is too large');
      }

      const id = new Types.ObjectId();
      return Booking.create({
        ...input,
        _id: id,
        bookingId: `BK-${id.toHexString().toUpperCase()}`,
        customerId,
        managerId: item.managerId,
        packageId: item._id,
        packageSnapshot: { name, description, image, category: categoryName, minimumGuestCount, menuItems },
        pricePerPerson,
        totalAmount,
        bookingStatus: 'PENDING',
        paymentStatus: 'PENDING',
        statusHistory: [{ status: 'PENDING', updatedBy: customerId, updatedAt: new Date() }],
      });
    },

    async listBookings(actor: BookingActor, filters: AdminBookingFilters = {}) {
      const query: QueryFilter<IBooking> = bookingScope(actor);
      if (actor.role === 'ADMIN') {
        if (filters.customerName) query.customerId = { $in: await matchingCustomerIds(filters.customerName) };
        if (filters.managerId) query.managerId = filters.managerId;
        if (filters.bookingStatus) query.bookingStatus = filters.bookingStatus;
        if (filters.paymentStatus) query.paymentStatus = filters.paymentStatus;
        if (filters.moderationHeld !== undefined) {
          query.moderationHeld = filters.moderationHeld ? true : { $ne: true };
        }
        if (filters.eventDate) {
          query.eventDate = { $gte: filters.eventDate, $lt: new Date(filters.eventDate.getTime() + 86400000) };
        }
      }
      const result = Booking.find(query).sort({ createdAt: -1, _id: -1 });
      if (actor.role === 'ADMIN') result.select(adminDetails);
      const bookings = await result.lean();
      if (actor.role === 'CUSTOMER') {
        const eligible = bookings.filter(({ bookingStatus, paymentStatus }) =>
          bookingStatus === 'COMPLETED' && paymentStatus === 'PAID');
        const reviewed = await reviewedBookingIds(eligible.map(({ _id }) => _id));
        const customerBookings = bookings.map((booking) => ({ ...booking, hasReview: reviewed.has(String(booking._id)) }));
        return withPaymentRecordStatus(customerBookings);
      }
      if (!bookings.length) return bookings;

      const userIds = new Set(bookings.map(({ customerId }) => customerId));
      if (actor.role === 'ADMIN') bookings.forEach(({ managerId }) => userIds.add(managerId));
      const { adapter } = await auth.$context;
      const users = await adapter.findMany<{ id: string; name: string }>({
        model: 'user',
        where: [{ field: 'id', operator: 'in', value: [...userIds] }],
        select: ['id', 'name'],
        limit: userIds.size,
      });
      const names = new Map(users.map(({ id, name }) => [id, name]));
      return bookings.map((booking) => ({
        ...booking,
        customerName: names.get(booking.customerId),
        ...(actor.role === 'ADMIN' && { managerName: names.get(booking.managerId) }),
      }));
    },

    async getBookingById(actor: BookingActor, id: string) {
      const query = Booking.findOne({ _id: id, ...bookingScope(actor) });
      if (actor.role === 'ADMIN') query.select(adminDetails);
      const booking = await query.lean();
      if (!booking) throw new AppError(404, 'Booking not found');
      if (actor.role === 'CUSTOMER') {
        const reviewed = booking.bookingStatus === 'COMPLETED' && booking.paymentStatus === 'PAID'
          ? await reviewedBookingIds([booking._id])
          : new Set<string>();
        return (await withPaymentRecordStatus([{ ...booking, hasReview: reviewed.has(String(booking._id)) }]))[0];
      }
      return booking;
    },

    async updateStatus(actor: BookingActor, id: string, { status, reason }: BookingStatusChange) {
      const transition = statusTransitions[status];
      if (actor.role !== transition.role) throw new AppError(403, 'Access denied for this status change');

      const scope = { _id: id, ...bookingScope(actor) };
      const now = new Date();
      const changes: Pick<IBooking, 'bookingStatus'> &
        Partial<Pick<IBooking, 'rejectionReason' | 'cancellationReason' | 'completedAt'>> = {
        bookingStatus: status,
      };
      if (status === 'REJECTED' && reason) changes.rejectionReason = reason;
      if (status === 'CANCELLED' && reason) changes.cancellationReason = reason;
      if (status === 'COMPLETED') changes.completedAt = now;

      const history: IStatusHistory = { status, updatedBy: actor.id, updatedAt: now };
      if (reason) history.note = reason;

      // Match the prior status in the write so competing actions cannot both succeed.
      const updated = await Booking.findOneAndUpdate(
        {
          ...scope, bookingStatus: transition.from,
          ...((status === 'IN_PROGRESS' || status === 'COMPLETED') && { eventDate: { $lte: now } }),
          ...(actor.role === 'MANAGER' && { moderationHeld: { $ne: true } }),
        },
        { $set: changes, $push: { statusHistory: history } },
        { returnDocument: 'after', runValidators: true },
      ).lean();
      if (updated) return updated;
      if (!await Booking.exists(scope)) throw new AppError(404, 'Booking not found');
      if (actor.role === 'MANAGER' && await Booking.exists({ ...scope, moderationHeld: true })) {
        throw new AppError(409, 'This booking is on hold for admin review');
      }
      if ((status === 'IN_PROGRESS' || status === 'COMPLETED') &&
          await Booking.exists({ ...scope, eventDate: { $gt: now } })) {
        throw new AppError(409, 'Wait until the scheduled event time to start or complete the event.');
      }
      throw new AppError(409, 'Booking status cannot be changed from its current status');
    },

    async updateIssue(actor: BookingActor, id: string, input: BookingIssueChange) {
      if (actor.role !== 'ADMIN') throw new AppError(403, 'Only admins can manage booking issues');
      const now = new Date();
      if (input.action === 'HOLD' || input.action === 'RELEASE') {
        const hold = input.action === 'HOLD';
        const filter = hold
          ? { _id: id, moderationHeld: { $ne: true }, bookingStatus: { $in: moderatableBookingStatuses } }
          : { _id: id, moderationHeld: true };
        const updated = await Booking.findOneAndUpdate(
          filter,
          {
            $set: { moderationHeld: hold },
            $push: { moderationHistory: { action: input.action, note: input.note, recordedBy: actor.id, recordedAt: now } },
          },
          { returnDocument: 'after', runValidators: true },
        ).select(adminDetails).lean();
        if (updated) return updated;
        if (!await Booking.exists({ _id: id })) throw new AppError(404, 'Booking not found');
        throw new AppError(409, hold ? 'This booking cannot be placed on hold from its current state' : 'This booking is not on hold');
      }
      const query = input.action === 'REPORT'
        ? Booking.findOneAndUpdate(
            { _id: id, 'issues.status': { $ne: 'OPEN' } },
            { $push: { issues: { status: 'OPEN', note: input.note, recordedBy: actor.id, recordedAt: now } } },
            { returnDocument: 'after', runValidators: true },
          )
        : Booking.findOneAndUpdate(
            { _id: id, issues: { $elemMatch: { _id: input.issueId, status: 'OPEN' } } },
            { $set: { 'issues.$.status': 'RESOLVED', 'issues.$.resolution': input.note, 'issues.$.resolvedBy': actor.id, 'issues.$.resolvedAt': now } },
            { returnDocument: 'after', runValidators: true },
          );
      const updated = await query.select(adminDetails).lean();
      if (updated) return updated;
      if (!await Booking.exists({ _id: id })) throw new AppError(404, 'Booking not found');
      throw new AppError(409, input.action === 'REPORT' ? 'This booking already has an open issue' : 'The issue is no longer open');
    },
  };
}
