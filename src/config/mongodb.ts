import { setTimeout as wait } from 'node:timers/promises';
import { MongoClient } from 'mongodb';
import { logger } from './logger.js';

export async function connectMongo(uri: string): Promise<MongoClient> {
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
    appName: 'notification-service',
  });

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      await client.connect();
      await client.db().command({ ping: 1 }, { timeoutMS: 5000 });
      logger.info('MongoDB connected');
      return client;
    } catch {
      if (attempt === 4) break;
      const delayMs = 500 * 2 ** (attempt - 1);
      logger.warn({ attempt, delayMs }, 'MongoDB unavailable, retrying');
      await wait(delayMs);
    }
  }
  await client.close();
  throw new Error('MongoDB connection failed');
}
