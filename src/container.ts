import { env } from './config/env.js';
import { createOtpEmailHandler } from './handlers/otp-email.handler.js';
import { createApiRouter } from './routes/index.js';
import { createEmailService } from './services/email.service.js';

export function createContainer() {
  const emailService = env.smtp ? createEmailService(env.smtp) : undefined;
  const handleOtpEmail = emailService ? createOtpEmailHandler(emailService) : undefined;
  return { apiRouter: createApiRouter(), emailService, handleOtpEmail };
}

export type AppContainer = ReturnType<typeof createContainer>;
