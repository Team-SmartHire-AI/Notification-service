import { setTimeout as delay } from 'node:timers/promises';
import { connect } from 'amqp-connection-manager';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { logger } from '../config/logger.js';
import { OTP_CONSUMER, OTP_EMAIL_ROUTE } from '../constants/index.js';
import type { OtpEmailEventDto } from '../dtos/send-email.dto.js';
import { EmailDeliveryError } from '../errors/email-delivery.error.js';
import { otpEmailEventSchema } from '../validators/email.validator.js';

type Route = Record<keyof typeof OTP_EMAIL_ROUTE, string>;
type Handler = (payload: OtpEmailEventDto) => Promise<void>;
type Failure = 'invalid' | 'expired' | 'delivery_failed';

export async function declareOtpRoute(channel: ConfirmChannel, route: Route = OTP_EMAIL_ROUTE) {
  await channel.assertExchange(route.exchange, 'direct', { durable: true });
  await channel.assertQueue(route.queue, { durable: true });
  await channel.assertQueue(route.deadQueue, {
    durable: true,
    messageTtl: OTP_CONSUMER.failureRetentionMs,
  });
  await channel.bindQueue(route.queue, route.exchange, route.key);
}

export async function deliverOtp(
  content: Buffer,
  handle: Handler,
  isClosed = () => false,
): Promise<Failure | undefined> {
  let payload: unknown;
  try {
    payload = JSON.parse(content.toString('utf8'));
  } catch {
    return 'invalid';
  }
  const event = otpEmailEventSchema.safeParse(payload);
  if (!event.success) return 'invalid';
  for (let attempt = 1; attempt <= OTP_CONSUMER.maxAttempts; attempt++) {
    if (isClosed()) throw new Error('Delivery channel closed');
    if (Date.parse(event.data.expiresAt) <= Date.now()) return 'expired';
    try {
      await handle(event.data);
      return;
    } catch (error) {
      if (!(error instanceof EmailDeliveryError) || !error.retryable) return 'delivery_failed';
      if (attempt < OTP_CONSUMER.maxAttempts) await delay(attempt * OTP_CONSUMER.retryDelayMs);
    }
  }
  return 'delivery_failed';
}

export function startOtpConsumer(url: string, handle: Handler, route: Route = OTP_EMAIL_ROUTE) {
  const connection = connect([url], {
    heartbeatIntervalInSeconds: OTP_CONSUMER.heartbeatSeconds,
    reconnectTimeInSeconds: OTP_CONSUMER.reconnectSeconds,
    connectionOptions: { timeout: OTP_CONSUMER.connectionTimeoutMs },
  });
  let stopping = false;
  let cancel: (() => Promise<unknown>) | undefined;
  const inFlight = new Set<Promise<void>>();
  connection.on('connectFailed', () => logger.warn('RabbitMQ connection failed, retrying'));
  connection.on('disconnect', () => {
    if (!stopping) logger.warn('RabbitMQ disconnected, retrying');
  });

  let recovery: NodeJS.Timeout | undefined;
  function reconnect() {
    if (stopping || recovery) return;
    recovery = setTimeout(() => {
      recovery = undefined;
      if (!stopping) connection.reconnect();
    }, OTP_CONSUMER.reconnectSeconds * 1000);
  }

  const wrapper = connection.createChannel({
    confirm: true,
    setup: async (channel: ConfirmChannel) => {
      clearTimeout(recovery);
      recovery = undefined;
      let closed = false;
      channel.once('close', () => {
        closed = true;
        reconnect();
      });
      await declareOtpRoute(channel, route);
      await channel.prefetch(OTP_CONSUMER.prefetch);
      if (stopping) return;

      async function processMessage(message: ConsumeMessage) {
        const reason = await deliverOtp(message.content, handle, () => closed);
        if (reason) {
          // Never dead-letter the original body, which contains the OTP.
          const report = { reason, failedAt: new Date().toISOString() };
          channel.sendToQueue(route.deadQueue, Buffer.from(JSON.stringify(report)), {
            persistent: true,
            contentType: 'application/json',
          });
          await channel.waitForConfirms();
          logger.warn({ reason }, 'OTP email event failed');
        }
        channel.ack(message);
      }

      const { consumerTag } = await channel.consume(
        route.queue,
        (message) => {
          if (stopping) return;
          if (!message) {
            reconnect();
            return;
          }
          const task = processMessage(message).catch(() => {
            // A closed channel requeues its unacknowledged deliveries.
            if (!closed) reconnect();
          });
          inFlight.add(task);
          void task.finally(() => inFlight.delete(task));
        },
        { noAck: false },
      );

      cancel = () => channel.cancel(consumerTag);
      logger.info({ queue: route.queue }, 'RabbitMQ OTP consumer ready');
    },
  });
  wrapper.on('error', () => {
    logger.error('RabbitMQ channel setup failed');
    reconnect();
  });
  return {
    ready: () => wrapper.waitForConnect(),
    async stop() {
      stopping = true;
      clearTimeout(recovery);
      await cancel?.().catch(() => undefined);
      await Promise.allSettled(inFlight);
      await connection.close();
    },
  };
}
