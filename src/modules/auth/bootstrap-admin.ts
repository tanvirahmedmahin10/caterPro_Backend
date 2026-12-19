import mongoose from 'mongoose';
import connectDB from '../../config/db.js';

async function bootstrapAdmin() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || process.argv.length !== 3) {
    console.error('Usage: npm run bootstrap:admin -- <registered-email>');
    process.exitCode = 1;
    return;
  }

  try {
    await connectDB();
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB database unavailable');
    const users = db.collection('user');

    // A second bootstrap cannot promote another account, even if both see no admin.
    await users.createIndex({ bootstrapAdmin: 1 }, {
      unique: true,
      partialFilterExpression: { bootstrapAdmin: true },
    });
    if (await users.findOne({ role: 'ADMIN' }, { projection: { _id: 1 } })) {
      console.error('An admin already exists.');
      process.exitCode = 1;
      return;
    }

    const result = await users.updateOne(
      { email, role: 'CUSTOMER', active: { $ne: false } },
      { $set: { role: 'ADMIN', bootstrapAdmin: true, updatedAt: new Date() } },
    );
    if (result.modifiedCount !== 1) {
      console.error('No active customer matched that email.');
      process.exitCode = 1;
      return;
    }
    console.log('First admin initialized successfully.');
  } catch (error) {
    console.error(error instanceof mongoose.mongo.MongoServerError && error.code === 11000
      ? 'The first admin has already been initialized.'
      : 'Could not initialize the first admin. Check MongoDB connectivity and permissions.');
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

void bootstrapAdmin();
