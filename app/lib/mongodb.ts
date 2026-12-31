import mongoose from 'mongoose';
import { ensureSeed } from './seed';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/solo-trackr';

if (!MONGODB_URI) {
  throw new Error('Please define the MONGODB_URI environment variable');
}

/**
 * Global is used here to maintain a cached connection across hot reloads
 * in development. This prevents connections growing exponentially
 * during API Route usage.
 */
let cached = (global as any).mongoose;

if (!cached) {
  cached = (global as any).mongoose = { conn: null, promise: null };
}

async function dbConnect() {
  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    const opts = {
      bufferCommands: false,
    };

    cached.promise = mongoose.connect(MONGODB_URI, opts).then((mongoose) => {
      return mongoose;
    });
  }
  try {
    cached.conn = await cached.promise;
  } catch (err) {
    // Forget the failed attempt so the next request retries; otherwise one
    // outage (e.g. MongoDB not started yet) breaks the app until a restart.
    cached.promise = null;
    throw err;
  }
  // Bootstraps the admin account on the very first connection of the process.
  await ensureSeed();
  return cached.conn;
}

export default dbConnect;
