import nodemailer from 'nodemailer';
import type { SmtpConfig } from './env.js';
export function createSmtpTransport(config: SmtpConfig) {
  const secure = config.SMTP_PORT === 465;
  return nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure,
    dnsTimeout: 5_000,
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 10_000,
    requireTLS: !secure,
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
