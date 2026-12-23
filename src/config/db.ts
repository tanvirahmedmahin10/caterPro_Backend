import mongoose from 'mongoose';
import env from './env.js';

const connectDB = async (): Promise<void> => {
  await mongoose.connect(env.DATABASE_URL, {
    dbName: env.DATABASE_NAME,
    serverSelectionTimeoutMS: 7000,
  });
  console.log('MongoDB connected successfully');
};

export default connectDB;
