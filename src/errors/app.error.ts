import { ERROR_CODES, HTTP_STATUS, RESPONSE_MESSAGES } from '../constants/index.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode: number = HTTP_STATUS.INTERNAL_SERVER_ERROR,
    code: string = ERROR_CODES.INTERNAL_SERVER_ERROR,
    details?: unknown,
    isOperational = true,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  public static badRequest(
    message: string = RESPONSE_MESSAGES.BAD_REQUEST,
    code: string = ERROR_CODES.BAD_REQUEST,
    details?: unknown,
  ): AppError {
    return new AppError(message, HTTP_STATUS.BAD_REQUEST, code, details);
  }

  public static notFound(
    message: string = RESPONSE_MESSAGES.NOT_FOUND,
    code: string = ERROR_CODES.NOT_FOUND,
  ): AppError {
    return new AppError(message, HTTP_STATUS.NOT_FOUND, code);
  }

  public static internal(
    message: string = RESPONSE_MESSAGES.INTERNAL_SERVER_ERROR,
    code: string = ERROR_CODES.INTERNAL_SERVER_ERROR,
  ): AppError {
    return new AppError(message, HTTP_STATUS.INTERNAL_SERVER_ERROR, code, undefined, false);
  }
}
