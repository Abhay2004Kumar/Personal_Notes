import mongoose from 'mongoose';
import { Page } from '../models/Page';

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

async function ensurePageShareTokenIndex(): Promise<void> {
  try {
    const indexes = await Page.collection.indexes();
    const existingShareIdx = indexes.find((idx) => idx.name === 'shareToken_1');

    if (existingShareIdx && !existingShareIdx.partialFilterExpression) {
      await Page.collection.dropIndex('shareToken_1');
      console.log('[MongoDB] Dropped legacy sparse shareToken_1 index on pages.');
    }

    await Page.updateMany({ shareToken: null }, { $unset: { shareToken: '' } });
    await Page.syncIndexes();
  } catch (err) {
    // Collection may not exist yet on a brand-new database; syncIndexes handles creation
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes('ns does not exist')) {
      console.warn('[MongoDB] Share index migration check warning:', msg);
    }
  }
}

export async function connectDatabase(mongoUri: string): Promise<typeof mongoose> {
  bindConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10_000,
    });
    await ensurePageShareTokenIndex();
    return mongoose;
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
