import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { connectMongo } from '../../src/config/mongodb.js';
import { createContainer } from '../../src/container.js';

test('Notification can write and read an isolated collection using the service account', async () => {
  const uri = process.env['MONGODB_TEST_URI'];
  test.skip(!uri, 'Set MONGODB_TEST_URI to a development database');
  if (!uri) return;
  const client = await connectMongo(uri);
  try {
    const { db } = createContainer(client.db());
    if (!db) throw new Error('Missing database in container');
    const collection = await db.createCollection('test_notification_' + randomUUID());
    try {
      const { insertedId } = await collection.insertOne({ status: 'test' });
      expect(await collection.findOne({ _id: insertedId })).toMatchObject({ status: 'test' });
    } finally {
      await collection.drop();
    }
  } finally {
    await client.close();
  }
});
