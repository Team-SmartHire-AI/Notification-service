import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { expect, test } from '@playwright/test';
import { connect } from 'amqplib';
import nodemailer from 'nodemailer';
import { SMTPServer } from 'smtp-server';
import { createOtpEmailHandler } from '../../src/handlers/otp-email.handler.js';
import { OTP_EMAIL_ROUTE as route } from '../../src/constants/index.js';
import { publishFailure, startOtpConsumer } from '../../src/messaging/otp.consumer.js';
import { EmailService } from '../../src/services/email.service.js';

test('routes OTP through RabbitMQ to local SMTP and sanitizes failed events', async () => {
  test.setTimeout(60000);
  const url = process.env['RABBITMQ_TEST_URL'];
  test.skip(!url, 'Set RABBITMQ_TEST_URL to run with a real test broker');
  if (!url) return;
  expect(new URL(url).pathname).toBe('/notification-test');
  const connection = await connect(url);
  const channel = await connection.createConfirmChannel();
  const messages: string[] = [];
  const smtp = new SMTPServer({
    disabledCommands: ['AUTH', 'STARTTLS'],
    logger: false,
    onRcptTo(address, _session, done) {
      if (address.address === 'reject@example.com')
        return done(Object.assign(new Error('Rejected'), { responseCode: 550 }));
      done();
    },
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
  );
  try {
    await consumer.ready();
    // Deleting our isolated queue simulates a broker cancelling the subscription.
    await channel.deleteQueue(route.queue);
    await expect
      .poll(
        async () => {
          // A passive check on a missing queue closes only this probe channel.
          const probe = await connection.createChannel();
          probe.on('error', () => {});
          try {
            return (await probe.checkQueue(route.queue)).consumerCount;
          } catch (error) {
            if ((error as { code?: number }).code !== 404) throw error;
            return 0;
          } finally {
            await probe.close().catch(() => undefined);
          }
        },
        { timeout: 15000 },
      )
      .toBe(1);
    const event = {
      to: 'test@example.com',
      otp: '012345',
      purpose: 'PASSWORD_RESET',
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    };
    const invalidId = randomUUID();
    const rejectedId = randomUUID();
    function publish(body: string, messageId?: string) {
      channel.publish(route.exchange, route.key, Buffer.from(body), {
        messageId,
        persistent: true,
        contentType: 'application/json',
      });
    }
    publish(JSON.stringify(event), randomUUID());
    publish('bad JSON', invalidId);
    publish(JSON.stringify({ ...event, to: 'reject@example.com', eventId: rejectedId }));
    const expected = new Map([
      [invalidId, 'invalid'],
      [rejectedId, 'delivery_failed'],
    ]);
    // Check correlation across a batch without relying on delivery order.
    while (expected.size < 100) {
      const eventId = randomUUID();
      const expired = expected.size % 2 === 0;
      const fields = expired ? { expiresAt: new Date(0).toISOString() } : { otp: 'invalid' };
      publish(JSON.stringify({ ...event, eventId, ...fields }));
      expected.set(eventId, expired ? 'expired' : 'invalid');
    }
    await channel.waitForConfirms();
    await expect.poll(() => messages.length).toBe(1);
    expect(messages[0]).toContain(event.otp);
    expect(messages[0]).toContain('password reset');
    await expect
      .poll(async () => (await channel.checkQueue(route.deadQueue)).messageCount, {
        timeout: 15000,
      })
      .toBe(expected.size);
    let lastReport: Parameters<typeof publishFailure>[2] | undefined;
    while (expected.size) {
      const message = await channel.get(route.deadQueue, { noAck: true });
      if (!message) throw new Error('No failure report');
      const report = JSON.parse(message.content.toString());
      expect(expected.has(report.eventId)).toBe(true);
      expect(report).toEqual({
        eventId: report.eventId,
        type: route.key,
        reason: expected.get(report.eventId),
        failedAt: expect.any(String),
      });
      expected.delete(report.eventId);
      lastReport = report;
    }
    await test.step('distinguish concurrent returned and routed reports', async () => {
      if (!lastReport) throw new Error('Missing failure report');
      const results = await Promise.allSettled([
        publishFailure(channel, randomUUID(), lastReport), // deliberately unroutable
        publishFailure(channel, route.deadQueue, lastReport),
      ]);
      expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled']);
      expect((await channel.checkQueue(route.deadQueue)).messageCount).toBe(1);
    });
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
