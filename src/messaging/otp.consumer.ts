import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { connect } from 'amqp-connection-manager';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { logger } from '../config/logger.js';
import { OTP_CONSUMER, OTP_EMAIL_ROUTE } from '../constants/index.js';
import type { OtpEmailEventDto } from '../dtos/send-email.dto.js';
import { EmailDeliveryError } from '../errors/email-delivery.error.js';
import { eventIdSchema, otpEmailEventSchema } from '../validators/email.validator.js';

import { declareOtpRoute, type Route } from './otp.route.js';
type Handler = (payload: OtpEmailEventDto) => Promise<void>;
type Failure = 'invalid' | 'expired' | 'delivery_failed';

// RabbitMQ returns unroutable mandatory messages before the individual confirm.
export async function publishFailure(
  channel: ConfirmChannel,
  queue: string,
  report: { eventId: string; type: string; reason: Failure; failedAt: string },
) {
  const messageId = randomUUID();
  let returned = false;
  const onReturn = (message: { properties: { messageId?: string } }) => {
    if (message.properties.messageId === messageId) returned = true;
  };
  channel.on('return', onReturn);
  try {
    await new Promise<void>((resolve, reject) => {
      channel.sendToQueue(
        queue,
        Buffer.from(JSON.stringify(report)),
        {
          persistent: true,
          mandatory: true,
          messageId,
          contentType: 'application/json',
        },
        (error: unknown) => {
          if (error || returned) reject(new Error('Failure report was not routed'));
          else resolve();
        },
      );
    });
  } finally {
    channel.off('return', onReturn);
  }
}

export async function deliverOtp(
  content: Buffer,
  handle: Handler,
  isClosed = () => false,
): Promise<Failure | undefined> {
  return deliverPayload(parseBody(content), handle, isClosed);
}

function parseBody(content: Buffer): unknown {
  try {
    return JSON.parse(content.toString('utf8'));
  } catch {
    return undefined;
  }
}

function failureEventId(payload: unknown, messageId: unknown) {
  const id =
    payload && typeof payload === 'object' && 'eventId' in payload ? payload.eventId : undefined;
  return (
    eventIdSchema.safeParse(id).data ?? eventIdSchema.safeParse(messageId).data ?? randomUUID()
  );
}

async function deliverPayload(
  payload: unknown,
  handle: Handler,
  isClosed: () => boolean,
): Promise<Failure | undefined> {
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
  let subscribed = false;
  let stopping = false;
  let cancel: (() => Promise<unknown>) | undefined;
  const inFlight = new Set<Promise<void>>();
  connection.on('connectFailed', () => logger.warn('RabbitMQ connection failed, retrying'));
  connection.on('disconnect', () => {
    subscribed = false;
    if (!stopping) logger.warn('RabbitMQ disconnected, retrying');
  });

  let recovery: NodeJS.Timeout | undefined;
  function reconnect() {
    subscribed = false;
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
        const payload = parseBody(message.content);
        const reason = await deliverPayload(payload, handle, () => closed);
        if (reason) {
          // Never dead-letter the original body, which contains the OTP.
          const report = {
            eventId: failureEventId(payload, message.properties.messageId),
            type: route.key,
            reason,
            failedAt: new Date().toISOString(),
          };
          await publishFailure(channel, route.deadQueue, report);
          logger.warn(report, 'OTP email event failed');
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
            if (!closed) {
              logger.warn('OTP processing interrupted, reconnecting without acknowledgement');
              reconnect();
            }
          });
          inFlight.add(task);
          void task.finally(() => inFlight.delete(task));
        },
        { noAck: false },
      );

      subscribed = !closed && !stopping;
      cancel = () => channel.cancel(consumerTag);
      logger.info({ queue: route.queue }, 'RabbitMQ OTP consumer ready');
    },
  });
  wrapper.on('error', () => {
    logger.error('RabbitMQ channel setup failed');
    reconnect();
  });
  return {
    isReady: () => subscribed && !stopping,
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
