import { isCategoryImageUrl as isImageUrl } from '../category/category.validation.js';
import AppError from '../../errors/AppError.js';
import { normalizePhoneNumber } from '../auth/auth.config.js';

export const businessProfileFields = [
  'businessName', 'businessDescription', 'businessPhone', 'businessAddress', 'businessImage',
] as const;
type BusinessField = (typeof businessProfileFields)[number];
type PersonalField = 'name' | 'phoneNumber' | 'image';
export type ProfileChanges = Partial<Record<PersonalField | BusinessField, string>>;

const limits = {
  name: 100,
  phoneNumber: 30,
  image: 2048,
  businessName: 100,
  businessDescription: 2000,
  businessPhone: 30,
  businessAddress: 300,
  businessImage: 2048,
} satisfies Record<PersonalField | BusinessField, number>;

export function profileUpdate({ body }: { body: unknown }): ProfileChanges {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError(400, 'Provide the profile fields to update.');
  const entries = Object.entries(body);
  if (!entries.length) throw new AppError(400, 'Provide at least one profile field to update.');

  const changes: ProfileChanges = {};
  for (const [key, value] of entries) {
    if (!Object.hasOwn(limits, key) || typeof value !== 'string') throw new AppError(400, 'Only editable profile fields with text values are allowed.');
    const field = key as keyof ProfileChanges;
    const text = value.trim();
    if (text.length > limits[field]) throw new AppError(400, `Use up to ${limits[field]} characters for ${field.replace(/[A-Z]/g, letter => ' ' + letter.toLowerCase())}.`);
    if (field === 'name' && !text) throw new AppError(400, 'Enter your name.');
    if (field === 'phoneNumber' || (field === 'businessPhone' && text)) {
      const phone = normalizePhoneNumber(text);
      if (!phone) throw new AppError(400, 'Enter a valid contact number.');
      changes[field] = phone;
      continue;
    }
    if ((field === 'image' || field === 'businessImage') && text && !isImageUrl(text)) {
      throw new AppError(400, 'Enter a valid HTTP or HTTPS image URL.');
    }
    changes[field] = text;
  }
  return changes;
}
