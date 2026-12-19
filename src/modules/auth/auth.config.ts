import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { APIError } from 'better-auth/api';
import env from '../../config/env.js';

export function createAuth(database: BetterAuthOptions['database']) {
  return betterAuth({
    database,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.CLIENT_ORIGIN],
    emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128 },
    user: {
      additionalFields: {
        phoneNumber: { type: 'string', required: false },
        role: {
          type: ['CUSTOMER', 'MANAGER', 'ADMIN'],
          required: true,
          defaultValue: 'CUSTOMER',
          input: false,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({ data: { ...user, phoneNumber: validatePhone(user.phoneNumber) } }),
        },
        update: {
          before: async (user) => user.phoneNumber === undefined
            ? undefined
            : { data: { ...user, phoneNumber: validatePhone(user.phoneNumber) } },
        },
      },
    },
    rateLimit: { enabled: true },
    advanced: { ipAddress: { ipAddressHeaders: ['x-caterpro-client-ip'] } },
  });
}

function validatePhone(value: unknown): string {
  if (typeof value === 'string' && value.length <= 30) {
    const phone = value.trim().replace(/[ ().-]/g, '');
    if (/^\+?\d{7,15}$/.test(phone)) return phone;
  }
  throw new APIError('BAD_REQUEST', { message: 'Enter a valid phone number.' });
}
