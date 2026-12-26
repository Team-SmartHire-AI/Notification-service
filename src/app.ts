import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { API_ROUTES, APP_LIMITS, HTTP_STATUS } from './constants/index.js';
import { createContainer, type AppContainer } from './container.js';
import { errorMiddleware } from './middlewares/error.middleware.js';
import { notFoundMiddleware } from './middlewares/not-found.middleware.js';
import { requestLoggerMiddleware } from './middlewares/request-logger.middleware.js';

export function createApp(
  container: AppContainer = createContainer(),
  isReady: () => Promise<boolean> = async () => false,
): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins.includes('*') ? '*' : env.corsOrigins,
    }),
  );

  app.use(requestLoggerMiddleware);
  app.get('/health', (_req, res) => {
    res.json({ status: 'alive' });
  });
  app.get('/ready', async (_req, res) => {
    const ready = await isReady();
    res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not_ready' });
  });
  app.use(express.json({ limit: APP_LIMITS.JSON_BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: APP_LIMITS.URLENCODED_BODY_LIMIT }));
  app.get(API_ROUTES.FAVICON, (_req, res) => {
    res.status(HTTP_STATUS.NO_CONTENT).end();
  });

  app.use(API_ROUTES.API_V1_PREFIX, container.apiRouter);

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
