import { setTimeout as delay } from 'node:timers/promises';
import 'dotenv/config';
import { connect } from 'amqplib';
import { declareOtpRoute } from './otp.route.js';
import { OTP_EMAIL_ROUTE } from '../constants/rabbitmq.constants.js';

async function setup() {
  const url = process.env.RABBITMQ_URL;
  if (!url) throw new Error('Missing RABBITMQ_URL');
  const connection = await connect(url, { timeout: 10000 });
  connection.on('error', () => console.error('RabbitMQ connection error'));
  try {
    const channel = await connection.createConfirmChannel();
    channel.on('error', () => console.error('RabbitMQ channel error'));
    await declareOtpRoute(channel);
    await channel.close();
  } finally {
    await connection.close();
  }
  console.info('OTP queues and binding initialized');

  // Management access belongs only to this one-time deployment job.
  const { RABBITMQ_MANAGEMENT_URL, RABBITMQ_ADMIN_USER, RABBITMQ_ADMIN_PASSWORD } = process.env;
  if (!RABBITMQ_MANAGEMENT_URL || !RABBITMQ_ADMIN_USER || !RABBITMQ_ADMIN_PASSWORD) {
    console.error(
      'Supply management URL and credentials to apply the required OTP retention policy.',
    );
    process.exitCode = 1;
    return;
  }
  const base = new URL(RABBITMQ_MANAGEMENT_URL);
  if (
    base.protocol !== 'https:' &&
    !(base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname))
  )
    throw new Error('HTTPS required');
  const vhost = encodeURIComponent(decodeURIComponent(new URL(url).pathname.slice(1) || '/'));
  const headers = {
    Authorization:
      'Basic ' +
      Buffer.from(RABBITMQ_ADMIN_USER + ':' + RABBITMQ_ADMIN_PASSWORD).toString('base64'),
    'Content-Type': 'application/json',
  };
  const name = 'notification-otp-retention';
  const queue = OTP_EMAIL_ROUTE.queue;
  const ttl = 7 * 60 * 1000;
  async function inspect() {
    const response = await fetch(new URL('/api/queues/' + vhost + '/' + queue, base), {
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error('Cannot check queue');
    return (await response.json()) as {
      policy?: string;
      effective_policy_definition?: Record<string, number>;
    };
  }
  let current = await inspect();
  for (let i = 0; !current && i < 12; i++) {
    await delay(500);
    current = await inspect();
  }
  if (!current) throw new Error('Queue unavailable');
  if (current.policy && current.policy !== name) {
    console.error('Another queue policy exists. Merge the TTL into that policy before deploying.');
    process.exitCode = 1;
    return;
  }
  const result = await fetch(new URL('/api/policies/' + vhost + '/' + name, base), {
    method: 'PUT',
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      pattern: '^' + queue.replaceAll('.', '\\.') + '$',
      definition: { 'message-ttl': ttl },
      'apply-to': 'queues',
      priority: 0,
    }),
  });
  if (!result.ok) throw new Error('Policy write failed');
  // The management API can lag behind the broker after a policy update.
  for (let i = 0; i < 24; i++) {
    const state = await inspect();
    if (state?.policy === name && state.effective_policy_definition?.['message-ttl'] === ttl) {
      console.info('Verified seven-minute OTP queue policy');
      return;
    }
    await delay(500);
  }
  throw new Error('Policy check failed');
}
setup().catch(() => {
  console.error('OTP setup failed. Check broker settings, permissions and queue policy.');
  process.exitCode = 1;
});
