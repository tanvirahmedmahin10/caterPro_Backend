import mongoose, { Schema } from "mongoose";
import type { IBooking } from "./booking.interface.js";

const bookingSchema = new Schema<IBooking>(
    {
        bookingId: {
            type: String,
            required: true,
            unique: true
        },
        customerId: {
            type: String,
            required: true,
            index: true
        },
        managerId: {
            type: String,
            required: true,
            index: true
        },
        packageId: {
            type: Schema.Types.ObjectId,
            ref: "Package",
            required: true
        },
        eventName: {
            type: String,
            required: true,
            trim: true
        },
        eventType: {
            type: String,
            required: true
        },
        eventDate: {
            type: Date,
            required: true
        },
        eventLocation: {
            type: String,
            required: true
        },
        guestCount: {
            type: Number,
            required: true,
            min: 1,
            validate: Number.isInteger
        },
        contactNumber: {
            type: String,
            required: true
        },
        specialInstructions: {
            type: String,
            default: ""
        },
        packageSnapshot: {
            name: {
                type: String,
                required: true
            },
            description: {
                type: String,
                required: true
            },
            image: {
                type: String,
                required: true
            },
            category: {
                type: String,
                required: true
            },
            minimumGuestCount: {
                type: Number,
                required: true
            },
            menuItems: [
                {
                    name: {
                        type: String,
                        required: true
                    },
                    description: {
                        type: String,
                        required: true
                    },
                    category: {
                        type: String,
                        required: true
                    },
                    image: {
                        type: String
                    }
                }
            ]
        },
        pricePerPerson: {
            type: Number,
            required: true,
            min: 0
        },
        totalAmount: {
            type: Number,
            required: true,
            min: 0
        },
        bookingStatus: {
            type: String,
            enum: [
                "PENDING",
                "CONFIRMED",
                "REJECTED",
                "CANCELLED",
                "PREPARATION",
                "IN_PROGRESS",
                "COMPLETED"
            ],
            default: "PENDING"
        },
        paymentStatus: {
            type: String,
            enum: [
                "PENDING",
                "PAID",
                "FAILED",
                "REFUNDED"
            ],
            default: "PENDING"
        },
        statusHistory: [
            {
                status: {
                    type: String,
                    enum: [
                        "PENDING",
                        "CONFIRMED",
                        "REJECTED",
                        "CANCELLED",
                        "PREPARATION",
                        "IN_PROGRESS",
                        "COMPLETED"
                    ],
                    required: true
                },
                updatedBy: {
                    type: String,
                    required: true
                },
                updatedAt: {
                    type: Date,
                    default: Date.now
                },
                note: {
                    type: String
                }
            }
        ],
        rejectionReason: {
            type: String
        },
        cancellationReason: {
            type: String
        },
        completedAt: {
            type: Date
        },
        paidAt: {
            type: Date
        },
        moderationHeld: Boolean,
        moderationHistory: {
            type: [{
                action: { type: String, enum: ['HOLD', 'RELEASE'], required: true },
                note: { type: String, required: true, maxlength: 2000 },
                recordedBy: { type: String, required: true },
                recordedAt: { type: Date, required: true }
            }],
            default: undefined,
            select: false
        },
        issues: {
            type: [{
                status: { type: String, enum: ["OPEN", "RESOLVED"], required: true },
                note: { type: String, required: true, maxlength: 2000 },
                recordedBy: { type: String, required: true },
                recordedAt: { type: Date, required: true },
                resolution: { type: String, maxlength: 2000 },
                resolvedBy: String,
                resolvedAt: Date
            }],
            default: undefined,
            select: false
        }
    },
    {
        timestamps: true,
        versionKey: false
    }
);

export const Booking = mongoose.model<IBooking>("Booking", bookingSchema);
