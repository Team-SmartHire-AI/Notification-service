import { once } from 'node:events';
import { expect, test } from '@playwright/test';
import nodemailer from 'nodemailer';
import { SMTPServer } from 'smtp-server';
import { createOtpEmailHandler } from '../../src/handlers/otp-email.handler.js';
import { EmailService } from '../../src/services/email.service.js';

test('Identity event delivers a multipart verification message to local SMTP', async () => {
  const messages: string[] = [];
  const server = new SMTPServer({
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
  server.listen(0, '127.0.0.1');
  try {
    await once(server.server, 'listening');
    const address = server.server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test port');
    const transport = nodemailer.createTransport({
      host: '127.0.0.1',
      port: address.port,
      secure: false,
      ignoreTLS: true,
    });
    const handle = createOtpEmailHandler(new EmailService(transport, 'sender@example.com'));
    const event = { to: 'candidate@example.com', otp: '012345', expiresAt: '2099-01-01T12:00:00Z' };
    await handle(event);
    await expect(handle({ ...event, expiresAt: '2000-01-01T00:00:00Z' })).rejects.toThrow(
      'expired',
    );
    expect(messages).toHaveLength(1);
    const [headers, ...parts] = messages[0]!.split('\r\n\r\n');
    expect(headers).toContain('To: candidate@example.com');
    expect(headers).toContain('Subject: Verify your SmartHire email');
    expect(headers).not.toContain(event.otp);
    const body = parts.join('\n').replace(/=\r\n/g, '');
    expect(body).toContain('text/plain');
    expect(body).toContain('text/html');
    expect(body.split(event.otp)).toHaveLength(3);
    expect(body.split('01 Jan 2099 12:00:00 GMT')).toHaveLength(3);
  } finally {
    await new Promise<void>((resolve) => server.close(resolve));
  }
});
