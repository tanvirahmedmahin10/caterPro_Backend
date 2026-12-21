import type { Server } from 'node:http';
import mongoose from 'mongoose';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import createApp from './app.js';
import { createAuth } from './modules/auth/auth.config.js';
import { Booking } from './modules/booking/booking.model.js';
import { Category } from './modules/category/category.model.js';
import { Payment } from './modules/payment/payment.model.js';
import { Review } from './modules/review/review.model.js';
import env from './config/env.js';
import connectDB from './config/db.js';

let server: Server | undefined;
let stopping = false;

async function shutdown() {
  if (stopping) return;
  stopping = true;

  // Bound the drain time if a request or database operation hangs.
  setTimeout(() => process.exit(1), 10000).unref();
  if (server?.listening) {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  }
  try {
    await mongoose.disconnect();
    console.log('Server stopped');
  } catch {
    console.error('Database shutdown failed');
    process.exitCode = 1;
  }
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const startServer = async (): Promise<void> => {
  try {
    await connectDB();
    if (stopping) return;
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB database unavailable');
    const topology = await db.command({ hello: 1 });
    await Promise.all([Category.init(), Booking.init(), Payment.init(), Review.init()]);
    if (stopping) return;
    const client = topology.setName || topology.msg === 'isdbgrid'
      ? mongoose.connection.getClient()
      : undefined;
    const app = createApp(createAuth(mongodbAdapter(db, { client })));
    server = app.listen(env.PORT, (error) => {
      if (error) {
        console.error('Could not listen on the configured port');
        process.exitCode = 1;
        void shutdown();
        return;
      }
      console.log(`Server running on port ${env.PORT}`);
    });
  } catch {
    console.error('Application startup failed. Check MongoDB connectivity and settings.');
    process.exitCode = 1;
    await shutdown();
  }
};

void startServer();
