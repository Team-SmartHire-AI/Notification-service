import type { ConfirmChannel } from 'amqplib';
import { OTP_CONSUMER, OTP_EMAIL_ROUTE } from '../constants/index.js';
export type Route = Record<keyof typeof OTP_EMAIL_ROUTE, string>;
export async function declareOtpRoute(channel: ConfirmChannel, route: Route = OTP_EMAIL_ROUTE) {
  await channel.assertExchange(route.exchange, 'direct', { durable: true });
  await channel.assertQueue(route.queue, { durable: true });
  await channel.assertQueue(route.deadQueue, {
    durable: true,
    messageTtl: OTP_CONSUMER.failureRetentionMs,
  });
  await channel.bindQueue(route.queue, route.exchange, route.key);
}
