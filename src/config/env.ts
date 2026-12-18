import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { z } from 'zod';

dotenv.config({ quiet: true });

const environment = z.object({
  PORT: z.string().regex(/^\d+$/).default('5000').transform(Number)
    .pipe(z.int().min(1).max(65535)),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().refine((uri) => {
    try {
      // Parse with the same driver Mongoose uses, without opening a connection.
      new mongoose.mongo.MongoClient(uri);
      return true;
    } catch {
      return false;
    }
  }),
  DATABASE_NAME: z.string().trim().min(1).default('caterPro'),
  CLIENT_ORIGIN: z.url({ protocol: /^https?$/ }).pipe(z.string().refine((value) => {
    const origin = new URL(value).origin;
    return value === origin || value === origin + '/';
  })).optional(),
});

export function parseEnv(values: NodeJS.ProcessEnv) {
  const result = environment.safeParse(values);
  if (!result.success) {
    const fields = result.error.issues.map(issue => issue.path.join('.'));
    throw new Error('Invalid environment settings: ' + fields.join(', '));
  }

  const { CLIENT_ORIGIN, ...settings } = result.data;
  if (!CLIENT_ORIGIN && settings.NODE_ENV === 'production') {
    throw new Error('Set CLIENT_ORIGIN in production');
  }
  return {
    ...settings,
    CLIENT_ORIGIN: new URL(CLIENT_ORIGIN ?? 'http://localhost:3000').origin,
  };
}

export default parseEnv(process.env);
