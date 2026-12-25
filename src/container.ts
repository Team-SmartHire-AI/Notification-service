import type { Db } from 'mongodb';
import { env } from './config/env.js';
import { createOtpEmailHandler } from './handlers/otp-email.handler.js';
import { createApiRouter } from './routes/index.js';
import { createSmtpTransport } from './config/smtp.js';
import { EmailService } from './services/email.service.js';

export function createContainer(db?: Db) {
  const smtp = env.smtp && createSmtpTransport(env.smtp);
  const emailService = smtp && env.smtp ? new EmailService(smtp, env.smtp.SMTP_FROM) : undefined;
  const handleOtpEmail = emailService ? createOtpEmailHandler(emailService) : undefined;
  return { smtp, db, apiRouter: createApiRouter(), emailService, handleOtpEmail };
}

export type AppContainer = ReturnType<typeof createContainer>;
