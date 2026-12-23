import { Types, type PipelineStage } from 'mongoose';
import AppError from '../../errors/AppError.js';
import type { createAuth } from '../auth/auth.config.js';
import type { BookingActor } from '../booking/booking.interface.js';
import { Booking } from '../booking/booking.model.js';
import { bookingScope } from '../booking/booking.service.js';
import { Payment, verifiedPaymentFilter, type IPayment } from './payment.model.js';

export const paymentPageSize = 20;
const pageSize = paymentPageSize;
type Parties = { customerId?: string; managerId?: string };
type TransactionRow = Pick<IPayment, 'bookingId' | 'transactionId' | 'amount' | 'currency' | 'status' | 'method' | 'paidAt'> & Parties & {
  _id: Types.ObjectId;
  bookingReference?: string;
  packageName?: string;
  createdAt?: Date;
};
type AwaitingRow = Parties & {
  _id: Types.ObjectId;
  bookingReference: string;
  packageName: string;
  totalAmount: number;
  completedAt?: Date;
};

function joinPermittedBooking(actor: BookingActor, includeOrphans = false): PipelineStage[] {
  return [
    { $lookup: {
      from: Booking.collection.name, localField: 'bookingId', foreignField: '_id', as: 'booking',
      pipeline: [
        { $match: bookingScope(actor) },
        { $project: { bookingId: 1, packageName: '$packageSnapshot.name', customerId: 1, managerId: 1 } },
      ],
    } },
    { $unwind: { path: '$booking', preserveNullAndEmptyArrays: includeOrphans && actor.role === 'ADMIN' } },
  ];
}

const transactionFields: PipelineStage.Project = { $project: {
  bookingId: 1, transactionId: 1, amount: 1, currency: 1, status: 1, method: 1, paidAt: 1, createdAt: 1,
  verified: { $and: [
    { $eq: ['$status', 'PAID'] }, { $eq: ['$currency', 'BDT'] }, { $gt: ['$amount', 0] },
    { $eq: [{ $type: '$paidAt' }, 'date'] }, { $eq: [{ $type: '$validationId' }, 'string'] },
    { $ne: ['$validationId', ''] },
  ] },
  bookingReference: '$booking.bookingId', packageName: '$booking.packageName',
  customerId: '$booking.customerId', managerId: '$booking.managerId',
} };

export function createPaymentHistoryService(auth: ReturnType<typeof createAuth>) {
  async function withPartyNames<T extends Parties>(rows: T[], actor: BookingActor) {
    const ids = new Set<string>();
    for (const row of rows) {
      if (actor.role !== 'CUSTOMER' && row.customerId) ids.add(row.customerId);
      if (actor.role === 'ADMIN' && row.managerId) ids.add(row.managerId);
    }

    const names = new Map<string, string>();
    if (ids.size) {
      const { adapter } = await auth.$context;
      const users = await adapter.findMany<{ id: string; name: string }>({
        model: 'user', where: [{ field: 'id', operator: 'in', value: [...ids] }],
        select: ['id', 'name'], limit: ids.size,
      });
      for (const user of users) names.set(user.id, user.name);
    }

    return rows.map(({ customerId, managerId, ...row }) => ({
      ...row,
      ...(actor.role !== 'CUSTOMER' && { customerName: customerId && names.get(customerId) }),
      ...(actor.role === 'ADMIN' && { managerName: managerId && names.get(managerId) }),
    }));
  }

  return {
    async list(actor: BookingActor, filters: { page: number; status?: IPayment['status']; bookingId?: string }) {
      const { page, status, bookingId } = filters;
      const [result] = await Payment.aggregate<{ rows: TransactionRow[]; totals: { count: number }[] }>([
        { $match: { ...(status && { status }), ...(bookingId && { bookingId: new Types.ObjectId(bookingId) }) } },
        ...joinPermittedBooking(actor, true),
        transactionFields,
        { $facet: {
          rows: [{ $sort: { createdAt: -1, _id: -1 } }, { $skip: (page - 1) * pageSize }, { $limit: pageSize }],
          totals: [{ $count: 'count' }],
        } },
      ]).exec();
      return { payments: await withPartyNames(result?.rows ?? [], actor), total: result?.totals[0]?.count ?? 0, page, pageSize };
    },

    async detail(actor: BookingActor, id: string) {
      const rows = await Payment.aggregate<TransactionRow>([
        { $match: { _id: new Types.ObjectId(id) } },
        ...joinPermittedBooking(actor, true),
        transactionFields,
      ]).exec();
      if (!rows.length) throw new AppError(404, 'Payment not found');
      const [payment] = await withPartyNames(rows, actor);
      return payment;
    },

    async listAwaiting(actor: BookingActor, page: number) {
      const [awaiting, revenue] = await Promise.all([
        Booking.aggregate<{ rows: AwaitingRow[]; totals: { count: number; amount: number }[] }>([
          { $match: { ...bookingScope(actor), bookingStatus: 'COMPLETED', paymentStatus: { $in: ['PENDING', 'FAILED'] } } },
          { $project: {
            bookingReference: '$bookingId', packageName: '$packageSnapshot.name', totalAmount: 1, completedAt: 1,
            customerId: 1, managerId: 1,
          } },
          { $facet: {
            rows: [{ $sort: { completedAt: -1, _id: -1 } }, { $skip: (page - 1) * pageSize }, { $limit: pageSize }],
            totals: [{ $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$totalAmount' } } }],
          } },
        ]).exec(),
        Payment.aggregate<{ amount: number; count: number }>([
          { $match: verifiedPaymentFilter },
          ...joinPermittedBooking(actor),
          { $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
        ]).exec(),
      ]);
      const result = awaiting[0];
      const totals = result?.totals[0];
      return {
        bookings: await withPartyNames(result?.rows ?? [], actor),
        total: totals?.count ?? 0, totalAwaiting: totals?.amount ?? 0, totalReceived: revenue[0]?.amount ?? 0,
        successfulTransactions: revenue[0]?.count ?? 0,
        page, pageSize,
      };
    },
  };
}
