import { createRequire } from 'node:module';
import pino, { type Logger, type LoggerOptions } from 'pino';
import { env } from './env.js';

const require = createRequire(import.meta.url);

function resolvePrettyTransport(): LoggerOptions['transport'] | undefined {
  if (!env.isDevelopment) {
    return undefined;
  }

  try {
    require.resolve('pino-pretty');
    return {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:standard',
        ignore: 'pid,hostname',
      },
    };
  } catch {
    return undefined;
  }
}

const loggerOptions: LoggerOptions = {
  level: env.isTest ? 'silent' : env.logLevel,
  base: {
    service: env.serviceName,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["set-cookie"]',
      'req.headers["x-api-key"]',
      'otp',
      '*.otp',
      '*.data.otp',
      '*.password',
      '*.token',
      '*.secret',
      '*.authorization',
      '*.cookie',
    ],
    censor: '[REDACTED]',
  },
};

const transport = resolvePrettyTransport();
if (transport) {
  loggerOptions.transport = transport;
}

export const logger: Logger = pino(loggerOptions);
