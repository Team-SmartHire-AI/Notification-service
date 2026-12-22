import type { Response } from 'express';
import type { ApiErrorResponse, ApiSuccessResponse } from '../types/api-response.type.js';

export function buildSuccessResponse<T>(message: string, data: T): ApiSuccessResponse<T> {
  return {
    success: true,
    message,
    data,
  };
}

export function buildErrorResponse(
  message: string,
  code: string,
  details?: unknown,
): ApiErrorResponse {
  return {
    success: false,
    message,
    error: details !== undefined ? { code, details } : { code },
  };
}

export function sendSuccess<T>(
  res: Response,
  statusCode: number,
  message: string,
  data: T,
): Response<ApiSuccessResponse<T>> {
  return res.status(statusCode).json(buildSuccessResponse(message, data));
}

export function sendError(
  res: Response,
  statusCode: number,
  message: string,
  code: string,
  details?: unknown,
): Response<ApiErrorResponse> {
  return res.status(statusCode).json(buildErrorResponse(message, code, details));
}
