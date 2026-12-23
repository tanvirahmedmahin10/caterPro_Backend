import mongoose from 'mongoose';
import AppError from '../../errors/AppError.js';

const checkHealth = async () => {
  const { db } = mongoose.connection;
  const unavailable = new AppError(503, 'Service unavailable');
  if (!db) throw unavailable;

  try {
    // A suspended serverless instance can have an old heartbeat. Let the driver test the connection.
    await db.command({ ping: 1 }, { timeoutMS: 2000 });
  } catch (error) {
    console.warn('MongoDB readiness ping failed:', error instanceof Error ? error.name : 'Unknown error');
    throw unavailable;
  }

  return { status: 'ok' };
};

export const HealthService = { checkHealth };
