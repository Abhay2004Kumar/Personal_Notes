import mongoose from 'mongoose';

let listenersBound = false;

function bindConnectionListeners(): void {
  if (listenersBound) return;
  listenersBound = true;

  mongoose.connection.on('connected', () => {
    console.log('[MongoDB] Connected to database:', mongoose.connection.name);
  });

  mongoose.connection.on('error', (err) => {
    console.error('[MongoDB] Connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected from database');
  });
}

export async function connectDatabase(mongoUri: string): Promise<typeof mongoose> {
  bindConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  try {
    return await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10_000,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[MongoDB] Failed to establish initial connection:', message);
    throw err;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDatabaseStatus(): 'connected' | 'disconnected' {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}
