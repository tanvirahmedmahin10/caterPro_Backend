import { model, Schema } from 'mongoose';

export const reviewCommentLimit = 1000;

const reviewSchema = new Schema({
  bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
  customerId: { type: String, required: true },
  customerName: { type: String, required: true },
  customerImage: String,
  packageId: { type: Schema.Types.ObjectId, ref: 'Package', required: true },
  packageName: { type: String, required: true },
  rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
  comment: { type: String, required: true, trim: true, maxlength: reviewCommentLimit },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });

reviewSchema.index({ createdAt: -1, _id: -1 });

export const Review = model('Review', reviewSchema);
