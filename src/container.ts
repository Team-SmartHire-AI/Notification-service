import { env } from './config/env.js';
import { createApiRouter } from './routes/index.js';
import { createEmailService } from './services/email.service.js';

export function createContainer() {
  const emailService = env.smtp ? createEmailService(env.smtp) : undefined;
  return { apiRouter: createApiRouter(), emailService };
}

export type AppContainer = ReturnType<typeof createContainer>;
