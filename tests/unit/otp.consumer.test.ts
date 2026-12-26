import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { deliverOtp } from '../../src/messaging/otp.consumer.js';
import { EmailDeliveryError } from '../../src/errors/email-delivery.error.js';
import { EmailService } from '../../src/services/email.service.js';
import { createOtpEmailHandler } from '../../src/handlers/otp-email.handler.js';

const event = { to: 'recipient@example.com', otp: '012345', expiresAt: '2099-01-01T00:00:00Z' };
const body = Buffer.from(JSON.stringify(event));

describe('OTP consumer', () => {
  it('allows standalone HTTP and requires SMTP when AMQP is enabled', () => {
    expect(parseEnv({}).rabbitmqUrl).toBeUndefined();
    expect(() => parseEnv({ RABBITMQ_URL: 'http://localhost' })).toThrow('RABBITMQ_URL');
    expect(() => parseEnv({ RABBITMQ_URL: 'amqp://localhost' })).toThrow('SMTP');
  });
  it('passes the OTP purpose to the handler', async () => {
    const payload = { ...event, purpose: 'verification' };
    const handle = vi.fn();
    await deliverOtp(Buffer.from(JSON.stringify(payload)), handle);
    expect(handle).toHaveBeenCalledWith(payload);
  });
  const { to, otp, expiresAt } = event;
  it.each([
    null,
    { ...event, purpose: 123 },
    { ...event, purpose: ' ' },
    { to, otp: 123456, expiresAt },
    { to, otp, expiresAt: 'tomorrow' },
    { to: 'a@example.com,b@example.com', otp, expiresAt },
    { to, otp: '123\n456', expiresAt },
  ])('rejects malformed input before touching SMTP', async (payload) => {
    const handle = vi.fn();
    expect(await deliverOtp(Buffer.from(JSON.stringify(payload)), handle)).toBe('invalid');
    expect(handle).not.toHaveBeenCalled();
  });

  it.each([{ responseCode: 550 }, { code: 'EAUTH' }, { code: 'ETLS' }, {}])(
    'does not retry permanent or unknown mail errors',
    async (error) => {
      const sendMail = vi.fn().mockRejectedValue(error);
      const handle = createOtpEmailHandler(new EmailService({ sendMail }, 'sender@example.com'));
      expect(await deliverOtp(body, handle)).toBe('delivery_failed');
      expect(sendMail).toHaveBeenCalledTimes(1);
    },
  );
  it.each([{ responseCode: 451, code: 'EENVELOPE' }, { code: 'ETIMEDOUT' }])(
    'recovers from temporary SMTP errors',
    async (error) => {
      const sendMail = vi.fn().mockRejectedValueOnce(error).mockResolvedValue({});
      const handle = createOtpEmailHandler(new EmailService({ sendMail }, 'sender@example.com'));
      expect(await deliverOtp(body, handle)).toBeUndefined();
      expect(sendMail).toHaveBeenCalledTimes(2);
    },
  );
  it('discards malformed or stale events before email submission', async () => {
    const handle = vi.fn();
    for (const input of ['{', '{}', JSON.stringify({ ...event, otp: 'bad' })]) {
      expect(await deliverOtp(Buffer.from(input), handle)).toBe('invalid');
    }
    expect(
      await deliverOtp(
        Buffer.from(JSON.stringify({ ...event, expiresAt: '2000-01-01T00:00:00Z' })),
        handle,
      ),
    ).toBe('expired');
    expect(handle).not.toHaveBeenCalled();
  });
  it('retries transient failures and stops after success', async () => {
    const handle = vi
      .fn()
      .mockRejectedValueOnce(new EmailDeliveryError(true))
      .mockResolvedValue(undefined);
    expect(await deliverOtp(body, handle)).toBeUndefined();
    expect(handle).toHaveBeenCalledTimes(2);
  });
  it('stops after three failed submissions', async () => {
    const handle = vi.fn().mockRejectedValue(new EmailDeliveryError(true));
    expect(await deliverOtp(body, handle)).toBe('delivery_failed');
    expect(handle).toHaveBeenCalledTimes(3);
  });
});

it('rejects missing production delivery settings', () => {
  const production = { NODE_ENV: 'production' };
  const smtp = {
    SMTP_HOST: 'smtp.example.com',
    SMTP_USER: 'demo',
    SMTP_PASS: 'test',
    SMTP_FROM: 'sender@example.com',
  };
  expect(() => parseEnv(production)).toThrow('SMTP');
  expect(() => parseEnv({ ...production, ...smtp })).toThrow('RABBITMQ_URL');
  expect(() => parseEnv({ ...production, RABBITMQ_URL: 'amqp://localhost' })).toThrow('SMTP');
  expect(parseEnv({ ...production, ...smtp, RABBITMQ_URL: 'amqp://localhost' }).isProduction).toBe(
    true,
  );
});

it('stops when the OTP expires while waiting for a retry', async () => {
  vi.useFakeTimers();
  try {
    const handle = vi.fn().mockRejectedValue(new EmailDeliveryError(true));
    const task = deliverOtp(
      Buffer.from(
        JSON.stringify({ ...event, expiresAt: new Date(Date.now() + 500).toISOString() }),
      ),
      handle,
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(await task).toBe('expired');
    expect(handle).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
