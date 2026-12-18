import { Types } from "mongoose";

export type TBookingStatus =
    | "PENDING"
    | "CONFIRMED"
    | "REJECTED"
    | "CANCELLED"
    | "PREPARATION"
    | "IN_PROGRESS"
    | "COMPLETED";

export type TPaymentStatus =
    | "PENDING"
    | "PAID"
    | "FAILED"
    | "REFUNDED";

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
    rejectionReason?: string;
    cancellationReason?: string;
    completedAt?: Date;
    paidAt?: Date;
    createdAt?: Date;
    updatedAt?: Date;
}