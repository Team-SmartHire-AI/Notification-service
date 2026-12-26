import { describe, expect, it, vi } from 'vitest';
import { MongoClient } from 'mongodb';
import { parseEnv } from '../../src/config/env.js';
import { connectMongo } from '../../src/config/mongodb.js';

describe('MongoDB configuration', () => {
  it('supports standalone startup and an explicitly named database', () => {
    expect(parseEnv({}).mongodbUri).toBeUndefined();
    const uri = 'mongodb://localhost:27018/notification_db?authSource=notification_db';
    expect(parseEnv({ MONGODB_URI: uri }).mongodbUri).toBe(uri);
  });

  it.each(['http://localhost/mydb', 'mongodb://localhost:27017', 'mongodb://localhost/'])(
    'rejects an invalid database URI: %s',
    (uri) => {
      expect(() => parseEnv({ MONGODB_URI: uri })).toThrow('MONGODB_URI');
    },
  );

  it('bounds startup retries and closes the failed client without exposing the URI', async () => {
    const connect = vi
      .spyOn(MongoClient.prototype, 'connect')
      .mockRejectedValue(new Error('private details'));
    const close = vi.spyOn(MongoClient.prototype, 'close').mockResolvedValue();
    await expect(connectMongo('mongodb://localhost/notification_db')).rejects.toThrow(
      /^MongoDB connection failed$/,
    );
    expect(connect).toHaveBeenCalledTimes(4);
    expect(close).toHaveBeenCalledOnce();
  });
});
