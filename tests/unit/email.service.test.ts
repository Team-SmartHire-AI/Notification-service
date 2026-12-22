import nodemailer from 'nodemailer';
import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { EmailService } from '../../src/services/email.service.js';

describe('SMTP configuration', () => {
  it('allows unconfigured development and rejects partial settings', () => {
    expect(parseEnv({}).smtp).toBeUndefined();
    expect(() => parseEnv({ SMTP_HOST: 'smtp.example.com' })).toThrow('SMTP_PASS');
  });

  it('defaults to port 587', () => {
    expect(
      parseEnv({
        SMTP_HOST: 'smtp.example.com',
        SMTP_USER: 'demo',
        SMTP_PASS: 'test-only',
        SMTP_FROM: 'notifications@example.com',
      }).smtp?.SMTP_PORT,
    ).toBe(587);
  });
});

describe('EmailService', () => {
  const message = { to: 'recipient@example.com', subject: 'Verification', text: 'Test message' };

  it('composes mail offline with the configured sender', async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const send = vi.spyOn(transport, 'sendMail');
    const service = new EmailService(transport, 'notifications@example.com');
    await service.sendEmail(message);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ ...message, from: 'notifications@example.com' }),
    );
  });

  it('rejects multiple recipients and propagates delivery errors', async () => {
    const sendMail = vi.fn().mockRejectedValue(new Error('SMTP unavailable'));
    const service = new EmailService({ sendMail }, 'notifications@example.com');
    await expect(
      service.sendEmail({ ...message, to: 'a@example.com,b@example.com' }),
    ).rejects.toThrow();
    expect(sendMail).not.toHaveBeenCalled();
    await expect(service.sendEmail(message)).rejects.toThrow('SMTP unavailable');
  });
});
