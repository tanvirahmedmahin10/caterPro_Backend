import mongoose from 'mongoose';
import env from './env.js';

const connectDB = async (): Promise<void> => {
  try {
    await mongoose.connect(env.DATABASE_URL,{
      dbName:'caterPro'
    }
    );
    console.log('MongoDB connected successfully');
  } catch (error) {
    console.error('MongoDB connection failed:', error);
    throw error;
  }
};
export default connectDB;