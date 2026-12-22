import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import {
  ERROR_CODES,
  HTTP_HEADERS,
  HTTP_STATUS,
  LOG_MESSAGES,
  RESPONSE_MESSAGES,
} from '../constants/index.js';
import { AppError } from '../errors/app.error.js';
import { sendError } from '../utils/api-response.js';
import { getSanitizedRequestPath } from '../utils/request.util.js';

interface BodyParserSyntaxError extends SyntaxError {
  status?: number;
  type?: string;
}

function isMalformedJsonError(err: unknown): err is BodyParserSyntaxError {
  if (!(err instanceof SyntaxError)) {
    return false;
  }
  const syntaxErr = err as BodyParserSyntaxError;
  return syntaxErr.type === 'entity.parse.failed' || syntaxErr.status === HTTP_STATUS.BAD_REQUEST;
}

export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const requestId =
    typeof res.locals['requestId'] === 'string'
      ? res.locals['requestId']
      : res.getHeader(HTTP_HEADERS.REQUEST_ID);

  if (res.headersSent) {
    next(err);
    return;
  }

  const sanitizedPath = getSanitizedRequestPath(req);

  if (err instanceof AppError) {
    const logContext = {
      requestId,
      method: req.method,
      path: sanitizedPath,
      statusCode: err.statusCode,
      code: err.code,
    };

    if (err.statusCode >= HTTP_STATUS.INTERNAL_SERVER_ERROR) {
      logger.error({ ...logContext, err }, err.message);
    } else {
      logger.warn(logContext, err.message);
    }

    sendError(res, err.statusCode, err.message, err.code, err.details);
    return;
  }

  if (isMalformedJsonError(err)) {
    logger.warn(
      {
        requestId,
        method: req.method,
        path: sanitizedPath,
        statusCode: HTTP_STATUS.BAD_REQUEST,
        code: ERROR_CODES.INVALID_JSON,
      },
      LOG_MESSAGES.MALFORMED_JSON,
    );
    sendError(
      res,
      HTTP_STATUS.BAD_REQUEST,
      RESPONSE_MESSAGES.INVALID_JSON,
      ERROR_CODES.INVALID_JSON,
    );
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    logger.warn(
      {
        requestId,
        method: req.method,
        path: sanitizedPath,
        statusCode: HTTP_STATUS.BAD_REQUEST,
        code: ERROR_CODES.VALIDATION_ERROR,
      },
      LOG_MESSAGES.VALIDATION_FAILED,
    );
    sendError(
      res,
      HTTP_STATUS.BAD_REQUEST,
      RESPONSE_MESSAGES.VALIDATION_FAILED,
      ERROR_CODES.VALIDATION_ERROR,
      details,
    );
    return;
  }

  logger.error(
    {
      err,
      requestId,
      method: req.method,
      path: sanitizedPath,
      statusCode: HTTP_STATUS.INTERNAL_SERVER_ERROR,
    },
    LOG_MESSAGES.UNEXPECTED_ERROR,
  );

  sendError(
    res,
    HTTP_STATUS.INTERNAL_SERVER_ERROR,
    RESPONSE_MESSAGES.INTERNAL_SERVER_ERROR,
    ERROR_CODES.INTERNAL_SERVER_ERROR,
  );
}
