import mongoose from 'mongoose';
import AppError from '../../errors/AppError.js';

const checkHealth = async () => {
  const { db, readyState } = mongoose.connection;
  const unavailable = new AppError(503, 'Service unavailable');
  if (!db || readyState !== 1) throw unavailable;

  try {
    await db.command({ ping: 1 }, { timeoutMS: 2000 });
  } catch {
    throw unavailable;
  }

  return { status: 'ok' };
};

export const HealthService = { checkHealth };
