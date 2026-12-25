import { createReadiness } from './config/readiness.js';
import { createServer, type Server } from 'node:http';
import { createApp } from './app.js';
import { connectMongo } from './config/mongodb.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { APP_LIMITS, LOG_MESSAGES } from './constants/index.js';
import { createContainer } from './container.js';
import { startOtpConsumer } from './messaging/otp.consumer.js';

const mongo = env.mongodbUri
  ? await connectMongo(env.mongodbUri).catch(() => {
      logger.fatal('MongoDB startup failed. Check the database settings and availability.');
      process.exit(1);
    })
  : undefined;
const container = createContainer(mongo?.db());
const app = createApp(
  container,
  createReadiness(container, () => consumer?.isReady() ?? false),
);
let consumer: ReturnType<typeof startOtpConsumer> | undefined;
const server: Server = createServer(app);

let isShuttingDown = false;
let shutdownExitCode = 0;

function gracefulShutdown(signal: string, exitCode = 0): void {
  if (exitCode !== 0) {
    shutdownExitCode = exitCode;
  }

  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ signal, exitCode: shutdownExitCode }, LOG_MESSAGES.SERVER_SHUTDOWN_SIGNAL);

  const forceExitTimer = setTimeout(() => {
    logger.error(
      { timeoutMs: APP_LIMITS.SHUTDOWN_TIMEOUT_MS },
      LOG_MESSAGES.SERVER_SHUTDOWN_FORCED,
    );
    process.exit(1);
  }, APP_LIMITS.SHUTDOWN_TIMEOUT_MS);

  forceExitTimer.unref();

  const drained = consumer?.stop().catch(() => {
    shutdownExitCode = 1;
    logger.error('RabbitMQ shutdown failed');
  });
  server.close(async (err) => {
    await drained;
    await mongo?.close().catch(() => {
      shutdownExitCode = 1;
      logger.error('MongoDB shutdown failed');
    });
    clearTimeout(forceExitTimer);
    if (err) {
      logger.error({ err }, LOG_MESSAGES.SERVER_CLOSE_ERROR);
      process.exit(1);
    }

    logger.info({ exitCode: shutdownExitCode }, LOG_MESSAGES.SERVER_CLOSED);
    process.exit(shutdownExitCode);
  });

  server.closeIdleConnections?.();
}

server.on('error', (err) => {
  logger.fatal({ err, port: env.port }, LOG_MESSAGES.SERVER_START_FAILED);
  gracefulShutdown('SERVER_START_FAILED', 1);
});

server.listen(env.port, () => {
  if (env.rabbitmqUrl && container.handleOtpEmail) {
    consumer = startOtpConsumer(env.rabbitmqUrl, container.handleOtpEmail);
  }
  logger.info(
    {
      port: env.port,
      environment: env.nodeEnv,
    },
    LOG_MESSAGES.SERVER_STARTED,
  );
});

process.on('SIGINT', () => gracefulShutdown('SIGINT', 0));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM', 0));

process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, LOG_MESSAGES.UNHANDLED_REJECTION);
  gracefulShutdown('UNHANDLED_REJECTION', 1);
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, LOG_MESSAGES.UNCAUGHT_EXCEPTION);
  gracefulShutdown('UNCAUGHT_EXCEPTION', 1);
});
