import type { Types } from "mongoose";
import type { UserRole } from "../auth/auth.config.js";

export type BookingActor = { id: string; role: UserRole };

export type BookingInput = Pick<IBooking,
    "eventName" | "eventType" | "eventDate" | "eventLocation" |
    "guestCount" | "contactNumber" | "specialInstructions"
> & { packageId: string };

export type TBookingStatus =
    | "PENDING"
    | "CONFIRMED"
    | "REJECTED"
    | "CANCELLED"
    | "PREPARATION"
    | "IN_PROGRESS"
    | "COMPLETED";

export const bookingStatusTargets = [
    "CONFIRMED", "REJECTED", "CANCELLED", "PREPARATION", "IN_PROGRESS", "COMPLETED"
] as const;

export const moderatableBookingStatuses = ['PENDING', 'CONFIRMED', 'PREPARATION', 'IN_PROGRESS'] as const;

export type BookingStatusChange = {
    status: (typeof bookingStatusTargets)[number];
    reason?: string;
};

export type TPaymentStatus =
    | "PENDING"
    | "PAID"
    | "FAILED"
    | "REFUNDED";

export type AdminBookingFilters = {
    customerName?: string;
    managerId?: string;
    eventDate?: Date;
    bookingStatus?: TBookingStatus;
    paymentStatus?: TPaymentStatus;
    moderationHeld?: boolean;
};

export type BookingIssueChange =
    | { action: "REPORT"; note: string }
    | { action: "RESOLVE"; issueId: string; note: string }
    | { action: "HOLD"; note: string }
    | { action: "RELEASE"; note: string };

export type BookingModerationEntry = {
    action: "HOLD" | "RELEASE";
    note: string;
    recordedBy: string;
    recordedAt: Date;
};

export interface IBookingIssue {
    _id: Types.ObjectId;
    status: "OPEN" | "RESOLVED";
    note: string;
    recordedBy: string;
    recordedAt: Date;
    resolution?: string;
    resolvedBy?: string;
    resolvedAt?: Date;
}

export interface IMenuItem {
    name: string;
    description: string;
    category: string;
    image?: string;
}

export interface IPackageSnapshot {
    name: string;
    description: string;
    image: string;
    category: string;
    minimumGuestCount: number;
    menuItems: IMenuItem[];
}

export interface IStatusHistory {
    status: TBookingStatus;
    updatedBy: string;
    updatedAt: Date;
    note?: string;
}

export interface IBooking {
    bookingId: string;
    customerId: string;
    managerId: string;
    packageId: Types.ObjectId;
    eventName: string;
    eventType: string;
    eventDate: Date;
    eventLocation: string;
    guestCount: number;
    contactNumber: string;
    specialInstructions?: string;
    packageSnapshot: IPackageSnapshot;
    pricePerPerson: number;
    totalAmount: number;
    bookingStatus: TBookingStatus;
    paymentStatus: TPaymentStatus;
    statusHistory: IStatusHistory[];
    issues?: IBookingIssue[];
    moderationHeld?: boolean;
    moderationHistory?: BookingModerationEntry[];
    rejectionReason?: string;
    cancellationReason?: string;
    completedAt?: Date;
    paidAt?: Date;
    createdAt?: Date;
    updatedAt?: Date;
}
