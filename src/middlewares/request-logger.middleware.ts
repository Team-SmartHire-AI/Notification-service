import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../config/logger.js';
import { APP_LIMITS, HTTP_HEADERS, HTTP_STATUS, LOG_MESSAGES } from '../constants/index.js';
import { getSanitizedRequestPath } from '../utils/request.util.js';

export function requestLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingRequestId = req.header(HTTP_HEADERS.REQUEST_ID);
  const requestId =
    incomingRequestId &&
    incomingRequestId.trim().length > 0 &&
    incomingRequestId.length <= APP_LIMITS.MAX_REQUEST_ID_LENGTH
      ? incomingRequestId.trim()
      : randomUUID();

  res.setHeader(HTTP_HEADERS.REQUEST_ID, requestId);
  res.locals['requestId'] = requestId;

  const startTime = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;
    const roundedDurationMs = Math.round(durationMs * 100) / 100;

    const logPayload = {
      requestId,
      method: req.method,
      path: getSanitizedRequestPath(req),
      statusCode: res.statusCode,
      durationMs: roundedDurationMs,
    };

    if (res.statusCode >= HTTP_STATUS.INTERNAL_SERVER_ERROR) {
      logger.error(logPayload, LOG_MESSAGES.REQUEST_FAILED);
    } else if (res.statusCode >= HTTP_STATUS.BAD_REQUEST) {
      logger.warn(logPayload, LOG_MESSAGES.REQUEST_CLIENT_ERROR);
    } else {
      logger.info(logPayload, LOG_MESSAGES.REQUEST_COMPLETED);
    }
  });

  next();
}
