import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { expect, test } from '@playwright/test';
import { connect } from 'amqplib';
import nodemailer from 'nodemailer';
import { SMTPServer } from 'smtp-server';
import { createOtpEmailHandler } from '../../src/handlers/otp-email.handler.js';
import { OTP_EMAIL_ROUTE } from '../../src/constants/index.js';
import { publishFailure, startOtpConsumer } from '../../src/messaging/otp.consumer.js';
import { EmailService } from '../../src/services/email.service.js';

test('routes OTP through RabbitMQ to local SMTP and sanitizes failed events', async () => {
  const url = process.env['RABBITMQ_TEST_URL'];
  test.skip(!url, 'Set RABBITMQ_TEST_URL to run with a real test broker');
  if (!url) return;
  const prefix = randomUUID();
  const route = {
    ...OTP_EMAIL_ROUTE,
    exchange: prefix,
    queue: prefix + '.otp',
    deadQueue: prefix + '.dead',
  };
  const connection = await connect(url);
  const channel = await connection.createConfirmChannel();
  const messages: string[] = [];
  const smtp = new SMTPServer({
    disabledCommands: ['AUTH', 'STARTTLS'],
    logger: false,
    onData(stream, _session, done) {
      let body = '';
      stream.on('data', (chunk) => {
        body += chunk.toString();
      });
      stream.once('end', () => {
        messages.push(body);
        done();
      });
    },
  });
  smtp.listen(0, '127.0.0.1');
  await once(smtp.server, 'listening');
  const address = smtp.server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test port');
  const transport = nodemailer.createTransport({
    host: '127.0.0.1',
    port: address.port,
    secure: false,
    ignoreTLS: true,
  });
  const consumer = startOtpConsumer(
    url,
    createOtpEmailHandler(new EmailService(transport, 'sender@example.com')),
    route,
  );
  try {
    await consumer.ready();
    // Deleting our isolated queue simulates a broker cancelling the subscription.
    await channel.deleteQueue(route.queue);
    await expect
      .poll(async () => (await channel.assertQueue(route.queue, { durable: true })).consumerCount, {
        timeout: 15000,
      })
      .toBe(1);
    const event = { to: 'test@example.com', otp: '012345', expiresAt: '2099-01-01T00:00:00Z' };
    for (const body of [
      JSON.stringify(event),
      'bad JSON',
      JSON.stringify({ ...event, expiresAt: '2000-01-01T00:00:00Z' }),
    ]) {
      channel.publish(route.exchange, route.key, Buffer.from(body), {
        persistent: true,
        contentType: 'application/json',
      });
    }
    await channel.waitForConfirms();
    await expect.poll(() => messages.length).toBe(1);
    expect(messages[0]).toContain(event.otp);
    await expect.poll(async () => (await channel.checkQueue(route.deadQueue)).messageCount).toBe(2);
    const reasons = [];
    for (let i = 0; i < 2; i++) {
      const message = await channel.get(route.deadQueue, { noAck: true });
      if (!message) throw new Error('No failure report');
      const report = JSON.parse(message.content.toString());
      expect(Object.keys(report).sort()).toEqual(['failedAt', 'reason']);
      reasons.push(report.reason);
    }
    expect(reasons.sort()).toEqual(['expired', 'invalid']);
  } finally {
    await consumer.stop();
    const remaining = await channel.deleteQueue(route.queue);
    await channel.deleteQueue(route.deadQueue);
    await channel.deleteExchange(route.exchange);
    await connection.close();
    await new Promise<void>((resolve) => smtp.close(resolve));
    expect(remaining.messageCount).toBe(0);
  }
});

test('distinguishes concurrent routed and returned failure reports', async () => {
  const url = process.env.RABBITMQ_TEST_URL;
  test.skip(!url, 'Set RABBITMQ_TEST_URL');
  if (!url) return;
  const connection = await connect(url);
  try {
    const ch = await connection.createConfirmChannel();
    const { queue } = await ch.assertQueue('', { exclusive: true });
    const report = { reason: 'expired' as const, failedAt: new Date().toISOString() };
    const results = await Promise.allSettled([
      publishFailure(ch, randomUUID(), report),
      publishFailure(ch, queue, report),
    ]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled']);
    expect((await ch.checkQueue(queue)).messageCount).toBe(1);
  } finally {
    await connection.close();
  }
});
