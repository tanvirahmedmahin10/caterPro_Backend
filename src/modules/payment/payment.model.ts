import mongoose, { Schema, type Types } from 'mongoose';

export const paymentStatuses = ['PENDING', 'PAID', 'FAILED', 'REFUNDED'] as const;

export interface IPayment {
  bookingId: Types.ObjectId;
  transactionId: string;
  amount: number;
  currency: 'BDT';
  status: (typeof paymentStatuses)[number];
  method?: string;
  sessionKey?: string;
  checkoutUrl?: string;
  validationId?: string;
  bankTransactionId?: string;
  paidAt?: Date;
  refundRequestedAt?: Date;
  refundReference?: string;
  refundedAt?: Date;
}

const paymentSchema = new Schema<IPayment>({
  bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, immutable: true },
  transactionId: { type: String, required: true, unique: true, immutable: true },
  amount: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  currency: { type: String, enum: ['BDT'], default: 'BDT', required: true, immutable: true },
  status: { type: String, enum: paymentStatuses, default: 'PENDING', required: true },
  method: { type: String, maxlength: 50 },
  sessionKey: String,
  checkoutUrl: String,
  validationId: { type: String, unique: true, sparse: true },
  bankTransactionId: { type: String, maxlength: 80 },
  paidAt: Date,
  refundRequestedAt: Date,
  refundReference: { type: String, maxlength: 50 },
  refundedAt: Date,
}, { timestamps: true, versionKey: false });

// Failed initialization attempts stay in history without blocking a later attempt.
paymentSchema.index({ bookingId: 1 }, {
  unique: true,
  partialFilterExpression: { status: { $in: ['PENDING', 'PAID', 'REFUNDED'] } },
});

export const Payment = mongoose.model<IPayment>('Payment', paymentSchema);

export const verifiedPaymentFilter = {
  status: 'PAID', currency: 'BDT', amount: { $gt: 0 },
  validationId: { $type: 'string', $ne: '' }, paidAt: { $type: 'date' },
} as const;
