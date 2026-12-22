import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { APIError } from 'better-auth/api';
import { admin, jwt } from 'better-auth/plugins';
import { adminAc, userAc } from 'better-auth/plugins/admin/access';
import env from '../../config/env.js';

export const jwtAlgorithm = 'EdDSA';
export const jwtAudience = 'caterpro-api';
export const userRoles = ['CUSTOMER', 'MANAGER', 'ADMIN'] as const;
export type UserRole = (typeof userRoles)[number];

export function createAuth(database: BetterAuthOptions['database']) {
  const managerAccounts = admin({
    defaultRole: 'CUSTOMER',
    adminRoles: ['ADMIN'],
    roles: { ADMIN: adminAc, CUSTOMER: userAc, MANAGER: userAc },
  });
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_KEY: clientSecret } = env;
  return betterAuth({
    database,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.CLIENT_ORIGIN],
    disabledPaths: ['/admin/create-user'],
    emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128 },
    socialProviders: clientId && clientSecret ? {
      google: { clientId, clientSecret, disableIdTokenSignIn: true },
    } : undefined,
    account: { accountLinking: { disableImplicitLinking: true } },
    user: {
      validateUserInfo: ({ user, source }) => {
        if (source.oauth?.providerId === 'google' && user.emailVerified !== true) {
          return { error: 'google_email_not_verified' };
        }
        return undefined;
      },
      additionalFields: {
        phoneNumber: { type: 'string', required: false },
        businessName: { type: 'string', required: false, input: false },
        businessDescription: { type: 'string', required: false, input: false },
        businessAddress: { type: 'string', required: false, input: false },
        businessImage: { type: 'string', required: false, input: false },
        businessPhone: { type: 'string', required: false, input: false },
        role: {
          type: [...userRoles],
          required: true,
          defaultValue: 'CUSTOMER',
          input: false,
        },
        active: { type: 'boolean', required: false, defaultValue: true, input: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session, ctx) => {
            const user = await ctx?.context.internalAdapter.findUserById(session.userId);
            if (user && 'active' in user && user.active === false) {
              throw new APIError('FORBIDDEN', { message: 'This account is deactivated.' });
            }
          },
        },
      },
      user: {
        create: {
          before: async (user, ctx) => {
            if (ctx?.path === '/callback/:id' && ctx.params?.id === 'google' && user.phoneNumber === undefined) return;
            return { data: { ...user, phoneNumber: validatePhone(user.phoneNumber) } };
          },
        },
        update: {
          before: async (user) => user.phoneNumber === undefined
            ? undefined
            : { data: { ...user, phoneNumber: validatePhone(user.phoneNumber) } },
        },
      },
    },
    rateLimit: { enabled: true },
    plugins: [{
      id: managerAccounts.id,
      // Expose creation through the application's guarded manager endpoint.
      endpoints: { createUser: managerAccounts.endpoints.createUser },
    }, jwt({
      disableSettingJwtHeader: true,
      jwks: { keyPairConfig: { alg: jwtAlgorithm } },
      jwt: {
        issuer: env.BETTER_AUTH_URL,
        audience: jwtAudience,
        expirationTime: '5m',
        definePayload: ({ session }) => ({ sid: session.id }),
      },
    })],
    advanced: { ipAddress: { ipAddressHeaders: ['x-caterpro-client-ip'] } },
  });
}

export function normalizePhoneNumber(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 30) return null;
  const phone = value.trim().replace(/[ ().-]/g, '');
  return /^\+?\d{7,15}$/.test(phone) ? phone : null;
}

function validatePhone(value: unknown): string {
  const phone = normalizePhoneNumber(value);
  if (!phone) throw new APIError('BAD_REQUEST', { message: 'Enter a valid phone number.' });
  return phone;
}
