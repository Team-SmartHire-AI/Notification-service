import { createApiRouter } from './routes/index.js';

export function createContainer() {
  return { apiRouter: createApiRouter() };
}

export type AppContainer = ReturnType<typeof createContainer>;
