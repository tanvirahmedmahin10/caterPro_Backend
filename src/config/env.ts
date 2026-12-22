import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config({ quiet: true });

function invalid(field: string): never {
  throw new Error('Invalid environment settings: ' + field);
}

export function parseEnv(values: NodeJS.ProcessEnv) {
  const port = values.PORT ?? '5000';
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) invalid('PORT');

  const NODE_ENV = values.NODE_ENV ?? 'development';
  if (NODE_ENV !== 'development' && NODE_ENV !== 'test' && NODE_ENV !== 'production') {
    invalid('NODE_ENV');
  }

  const DATABASE_URL = values.DATABASE_URL;
  if (!DATABASE_URL) invalid('DATABASE_URL');
  try {
    // Parse with the driver Mongoose uses, without opening a connection.
    new mongoose.mongo.MongoClient(DATABASE_URL);
  } catch {
    invalid('DATABASE_URL');
  }

  const DATABASE_NAME = (values.DATABASE_NAME ?? 'caterPro').trim();
  if (!DATABASE_NAME) invalid('DATABASE_NAME');

  if (!values.CLIENT_ORIGIN && NODE_ENV === 'production') invalid('CLIENT_ORIGIN');
  const origin = values.CLIENT_ORIGIN ?? 'http://localhost:3000';
  const url = URL.parse(origin);
  if (!url || !['http:', 'https:'].includes(url.protocol) ||
      (origin !== url.origin && origin !== url.origin + '/')) {
    invalid('CLIENT_ORIGIN');
  }

  const authOrigin = values.BETTER_AUTH_URL ?? (NODE_ENV === 'production' ? '' : `http://localhost:${port}`);
  const authURL = URL.parse(authOrigin);
  if (!authURL || !['http:', 'https:'].includes(authURL.protocol) ||
      (authOrigin !== authURL.origin && authOrigin !== authURL.origin + '/') ||
      (NODE_ENV === 'production' && authURL.protocol !== 'https:')) {
    invalid('BETTER_AUTH_URL');
  }
  const BETTER_AUTH_SECRET = values.BETTER_AUTH_SECRET?.trim();
  if (!BETTER_AUTH_SECRET || BETTER_AUTH_SECRET.length < 32) invalid('BETTER_AUTH_SECRET');

  return {
    PORT: Number(port), NODE_ENV, DATABASE_URL, DATABASE_NAME, CLIENT_ORIGIN: url.origin,
    BETTER_AUTH_URL: authURL.origin, BETTER_AUTH_SECRET,
    IMGBB_API_KEY: values.IMGBB_API_KEY?.trim(),
    GOOGLE_CLIENT_ID: values.GOOGLE_CLIENT_ID?.trim(),
    GOOGLE_CLIENT_KEY: values.GOOGLE_CLIENT_KEY?.trim(),
  };
}
const getEnvValue=(key:string)=>{

  const value=process.env[key]
  return value
}

export const getGeminiKey=()=>{
  const values={
    gemini_api_key:getEnvValue('GEMINI_API_KEY'),
    gemini_model:getEnvValue('GEMINI_AI_MODEL')
  }
  return values
}
export default parseEnv(process.env);
