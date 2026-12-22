import type { PipelineStage, QueryFilter, Types } from 'mongoose';
import type { BookingActor, IBooking, TBookingStatus } from '../booking/booking.interface.js';
import { Booking } from '../booking/booking.model.js';
import { Package } from '../package/package.model.js';
import { Payment, verifiedPaymentFilter } from '../payment/payment.model.js';
import { withPaymentRecordStatus } from '../payment/payment.service.js';

const recentBookingLimit = 5;
const bookingDecisionStatuses = ['CONFIRMED', 'REJECTED'] as const;
const popularPackageLimit = 5;
const reportingTimezone = 'Asia/Dhaka';

type BookingTotals = {
  totalBookings: number;
  pendingRequests: number;
  confirmedBookings: number;
  completedEvents: number;
  completedAwaitingPayment: number;
};

type BookingBreakdown = {
  totals: BookingTotals[];
  recentBookings?: (Pick<IBooking,
    'bookingId' | 'eventName' | 'eventDate' | 'bookingStatus' | 'paymentStatus' | 'totalAmount' | 'createdAt'
  > & { _id: Types.ObjectId; packageName: string })[];
  bookingNotifications?: {
    _id: Types.ObjectId;
    eventName: string;
    status: (typeof bookingDecisionStatuses)[number];
    updatedAt: Date;
    note?: string;
  }[];
  bookingStatusDistribution?: { status: TBookingStatus; count: number }[];
  popularPackages?: { packageId: Types.ObjectId; packageName: string; bookingCount: number }[];
};

type RevenueBreakdown = {
  totals: { amount: number; count: number }[];
  monthlyRevenue?: { month: string; amount: number }[];
};

type AccountBreakdown = {
  totals: { _id: 'CUSTOMER' | 'MANAGER'; count: number }[];
  bookingsByManager: { managerId: string; managerName: string; bookingCount: number }[];
};

function getBookingBreakdown(scope: QueryFilter<IBooking>, customerView: boolean) {
  const facets: PipelineStage.Facet['$facet'] = {
    totals: [
      { $group: {
        _id: null,
        totalBookings: { $sum: 1 },
        pendingRequests: { $sum: { $cond: [{ $eq: ['$bookingStatus', 'PENDING'] }, 1, 0] } },
        confirmedBookings: { $sum: { $cond: [{ $eq: ['$bookingStatus', 'CONFIRMED'] }, 1, 0] } },
        completedEvents: { $sum: { $cond: [{ $eq: ['$bookingStatus', 'COMPLETED'] }, 1, 0] } },
        completedAwaitingPayment: { $sum: { $cond: [{ $and: [
          { $eq: ['$bookingStatus', 'COMPLETED'] },
          { $in: ['$paymentStatus', ['PENDING', 'FAILED']] },
        ] }, 1, 0] } },
      } },
    ],
  };

  if (customerView) {
    facets.bookingNotifications = [
      { $match: { 'statusHistory.status': { $in: bookingDecisionStatuses } } },
      { $unwind: '$statusHistory' },
      { $match: { 'statusHistory.status': { $in: bookingDecisionStatuses } } },
      { $sort: { 'statusHistory.updatedAt': -1, _id: -1 } },
      { $limit: recentBookingLimit },
      { $project: {
        eventName: 1, status: '$statusHistory.status', updatedAt: '$statusHistory.updatedAt', note: '$statusHistory.note',
      } },
    ];
    facets.recentBookings = [
      { $sort: { createdAt: -1, _id: -1 } },
      { $limit: recentBookingLimit },
      { $project: {
        bookingId: 1, packageName: '$packageSnapshot.name', eventName: 1, eventDate: 1,
        bookingStatus: 1, paymentStatus: 1, totalAmount: 1, createdAt: 1,
      } },
    ];
  } else {
    facets.bookingStatusDistribution = [
      { $group: { _id: '$bookingStatus', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, status: '$_id', count: 1 } },
    ];
    facets.popularPackages = [
      { $sort: { createdAt: -1, _id: -1 } },
      { $group: { _id: '$packageId', packageName: { $first: '$packageSnapshot.name' }, bookingCount: { $sum: 1 } } },
      { $sort: { bookingCount: -1, _id: 1 } },
      { $limit: popularPackageLimit },
      { $project: { _id: 0, packageId: '$_id', packageName: 1, bookingCount: 1 } },
    ];
  }

  return Booking.aggregate<BookingBreakdown>([{ $match: scope }, { $facet: facets }]).exec();
}

function getRevenueBreakdown(scope: QueryFilter<IBooking>, includeMonthly: boolean) {
  const facets: PipelineStage.Facet['$facet'] = {
    totals: [{ $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } }],
  };
  if (includeMonthly) {
    facets.monthlyRevenue = [
      { $group: {
        _id: { $dateToString: { date: '$paidAt', format: '%Y-%m', timezone: reportingTimezone } },
        amount: { $sum: '$amount' },
      } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, month: '$_id', amount: 1 } },
    ];
  }

  return Payment.aggregate<RevenueBreakdown>([
    { $match: verifiedPaymentFilter },
    { $lookup: {
      from: Booking.collection.name, localField: 'bookingId', foreignField: '_id', as: 'booking',
      pipeline: [{ $match: scope }, { $project: { _id: 1 } }],
    } },
    { $unwind: '$booking' },
    { $facet: facets },
  ]).exec();
}

function getAccountBreakdown() {
  // Better Auth stores users in `user`. Bookings store the public, string form of the user ID.
  return Booking.db.collection('user').aggregate<AccountBreakdown>([
    { $match: { role: { $in: ['CUSTOMER', 'MANAGER'] } } },
    { $facet: {
      totals: [{ $group: { _id: '$role', count: { $sum: 1 } } }],
      bookingsByManager: [
        { $match: { role: 'MANAGER' } },
        { $project: { _id: 0, managerId: { $toString: '$_id' }, managerName: '$name' } },
        { $lookup: {
          from: Booking.collection.name, localField: 'managerId', foreignField: 'managerId', as: 'bookings',
          pipeline: [{ $count: 'count' }],
        } },
        { $set: { bookingCount: { $ifNull: [{ $first: '$bookings.count' }, 0] } } },
        { $project: { bookings: 0 } },
        { $sort: { bookingCount: -1, managerId: 1 } },
      ],
    } },
  ]).toArray();
}

export async function getDashboardAnalytics(actor: BookingActor) {
  const isCustomer = actor.role === 'CUSTOMER';
  const isManager = actor.role === 'MANAGER';
  const scope = isCustomer ? { customerId: actor.id } : isManager ? { managerId: actor.id } : {};
  const [bookings, revenue, packages, accounts] = await Promise.all([
    getBookingBreakdown(scope, isCustomer),
    getRevenueBreakdown(scope, !isCustomer),
    isCustomer ? [] : Package.aggregate<{ count: number }>([{ $match: scope }, { $count: 'count' }]).exec(),
    actor.role === 'ADMIN' ? getAccountBreakdown() : [],
  ]);

  const bookingTotals = bookings[0]?.totals[0];
  const paymentTotals = revenue[0]?.totals[0];
  const overview = {
    currency: 'BDT',
    totalBookings: bookingTotals?.totalBookings ?? 0,
    completedEvents: bookingTotals?.completedEvents ?? 0,
  };

  if (isCustomer) {
    return {
      ...overview,
      pendingRequests: bookingTotals?.pendingRequests ?? 0,
      confirmedBookings: bookingTotals?.confirmedBookings ?? 0,
      totalAmountPaid: paymentTotals?.amount ?? 0,
      bookingNotifications: bookings[0]?.bookingNotifications ?? [],
      recentBookings: await withPaymentRecordStatus(bookings[0]?.recentBookings ?? []),
    };
  }

  const businessOverview = {
    ...overview,
    totalPackages: packages[0]?.count ?? 0,
    totalRevenueReceived: paymentTotals?.amount ?? 0,
    completedAwaitingPayment: bookingTotals?.completedAwaitingPayment ?? 0,
    monthlyRevenue: revenue[0]?.monthlyRevenue ?? [],
    bookingStatusDistribution: bookings[0]?.bookingStatusDistribution ?? [],
    popularPackages: bookings[0]?.popularPackages ?? [],
  };
  if (isManager) {
    return {
      ...businessOverview,
      confirmedBookings: bookingTotals?.confirmedBookings ?? 0,
      successfulTransactions: paymentTotals?.count ?? 0,
    };
  }

  return {
    ...businessOverview,
    totalCustomers: accounts[0]?.totals.find(({ _id }) => _id === 'CUSTOMER')?.count ?? 0,
    totalManagers: accounts[0]?.totals.find(({ _id }) => _id === 'MANAGER')?.count ?? 0,
    bookingsByManager: accounts[0]?.bookingsByManager ?? [],
  };
}
