import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';
import { ERROR_CODES, RESPONSE_MESSAGES } from '../constants/index.js';
import { AppError } from '../errors/app.error.js';

export interface ValidationSchemas {
  body?: z.ZodType;
  params?: z.ZodType;
  query?: z.ZodType;
}

interface ValidationIssueDetail {
  location: 'body' | 'params' | 'query';
  path: string;
  message: string;
}

function mapZodIssues(
  location: 'body' | 'params' | 'query',
  issues: z.core.$ZodIssue[],
): ValidationIssueDetail[] {
  return issues.map((issue) => ({
    location,
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const errors: ValidationIssueDetail[] = [];

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        errors.push(...mapZodIssues('params', result.error.issues));
      } else {
        req.params = result.data as Request['params'];
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        errors.push(...mapZodIssues('query', result.error.issues));
      } else {
        res.locals['validatedQuery'] = result.data;
      }
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        errors.push(...mapZodIssues('body', result.error.issues));
      } else {
        req.body = result.data;
      }
    }

    if (errors.length > 0) {
      next(
        AppError.badRequest(
          RESPONSE_MESSAGES.VALIDATION_FAILED,
          ERROR_CODES.VALIDATION_ERROR,
          errors,
        ),
      );
      return;
    }

    next();
  };
}
