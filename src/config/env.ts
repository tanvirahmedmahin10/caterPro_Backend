import dotenv from 'dotenv';

dotenv.config();

interface EnvConfig {
  PORT: number;
  NODE_ENV: string;
  DATABASE_URL:string
}
const env: EnvConfig = {
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV:process.env.NODE_ENV as string,
  DATABASE_URL:process.env.DATABASE_URL as string
};
export default env;