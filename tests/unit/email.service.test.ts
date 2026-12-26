import { createOtpEmailHandler } from '../../src/handlers/otp-email.handler.js';
import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import nodemailer from 'nodemailer';
import { createSmtpTransport } from '../../src/config/smtp.js';
import { EmailService } from '../../src/services/email.service.js';

describe('SMTP configuration', () => {
  it('allows unconfigured development and rejects partial settings', () => {
    expect(parseEnv({}).smtp).toBeUndefined();
    expect(() => parseEnv({ SMTP_HOST: 'smtp.example.com' })).toThrow('SMTP_PASS');
  });

  it('sets explicit timeouts on the SMTP transport', () => {
    const transport = vi.spyOn(nodemailer, 'createTransport');
    try {
      createSmtpTransport({
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: 587,
        SMTP_USER: 'demo',
        SMTP_PASS: 'test-only',
        SMTP_FROM: 'notifications@example.com',
      });
      expect(transport).toHaveBeenCalledWith(
        expect.objectContaining({
          dnsTimeout: 5000,
          connectionTimeout: 5000,
          greetingTimeout: 5000,
          socketTimeout: 10000,
        }),
      );
    } finally {
      transport.mockRestore();
    }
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
  const to = 'candidate@example.com';
  const from = 'notifications@example.com';
  const otp = '012345';
  const expiresAt = '2099-01-01T13:00:00+05:30';

  function setup() {
    const sendMail = vi.fn().mockResolvedValue({});
    const service = new EmailService({ sendMail }, from);
    return { sendMail, service, handle: createOtpEmailHandler(service) };
  }

  it('preserves leading zeros and puts the code and UTC expiry only in the bodies', async () => {
    const { sendMail, handle } = setup();
    await handle({ to, otp, expiresAt });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0][0];
    expect(mail).toMatchObject({ to, from, subject: 'Verify your SmartHire email' });
    for (const body of [mail.text, mail.html]) {
      expect(body).toContain(otp);
      expect(body).toContain('01 Jan 2099 07:30:00 GMT');
    }
  });

  it.each(['PASSWORD_RESET', 'RESET_PASSWORD'])(
    'renders a password reset email for %s',
    async (purpose) => {
      const { sendMail, handle } = setup();
      await handle({ to, otp, expiresAt, purpose });
      const mail = sendMail.mock.calls[0][0];
      expect(mail.subject).toBe('Reset your SmartHire password');
      for (const body of [mail.text, mail.html]) {
        expect(body).toContain('password reset screen');
        expect(body).toContain(otp);
        expect(body).toContain('01 Jan 2099 07:30:00 GMT');
        expect(body).not.toContain('signing up');
      }
    },
  );

  it('refuses delivery at and after expiry, even for a delayed event', async () => {
    const { sendMail, handle } = setup();
    for (const delay of [0, 60000]) {
      await expect(
        handle({ to, otp, expiresAt: new Date(Date.now() - delay).toISOString() }),
      ).rejects.toThrow('expired');
    }
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('uses the same sender and layout for interviews and escapes the role', async () => {
    const { sendMail, service } = setup();
    await service.sendEmail(to, 'otp', { otp, expiresAt });
    await service.sendEmail(to, 'interview', { role: 'R&D <Lead>', interviewDate: '2030-11-02' });
    const mail = sendMail.mock.calls[1][0];
    expect(mail.subject).toContain('2030-11-02');
    expect(mail.text).toContain('R&D <Lead>');
    expect(mail.html).toContain('R&amp;D &lt;Lead&gt;');
    expect(mail.html.split('<h1')[0]).toEqual(sendMail.mock.calls[0][0].html.split('<h1')[0]);
  });

  it('validates recipients and interview dates even for direct calls', async () => {
    const { sendMail, service } = setup();
    await expect(
      service.sendEmail('a@example.com,b@example.com', 'otp', { otp, expiresAt }),
    ).rejects.toThrow();
    await expect(
      service.sendEmail(to, 'interview', { role: 'Dev', interviewDate: '2030-02-30' }),
    ).rejects.toThrow();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('does not expose SMTP response content on failure', async () => {
    const { sendMail, handle } = setup();
    sendMail.mockRejectedValue(new Error('Rejected ' + otp));
    await expect(handle({ to, otp, expiresAt })).rejects.toThrow(/^Email delivery failed$/);
  });
});
