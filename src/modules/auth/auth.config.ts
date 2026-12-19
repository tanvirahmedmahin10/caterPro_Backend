import { betterAuth, type BetterAuthOptions } from 'better-auth';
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
        role: {
          type: ['CUSTOMER', 'MANAGER', 'ADMIN'],
          required: true,
          defaultValue: 'CUSTOMER',
          input: false,
        },
      },
    },
    rateLimit: { enabled: true },
    advanced: { ipAddress: { ipAddressHeaders: ['x-caterpro-client-ip'] } },
  });
}
