export const RESPONSE_MESSAGES = {
  BAD_REQUEST: 'Invalid request data',
  VALIDATION_FAILED: 'Validation failed',
  INVALID_JSON: 'Malformed JSON in request body',
  NOT_FOUND: 'Resource not found',
  INTERNAL_SERVER_ERROR: 'Internal server error',
  routeNotFound: (method: string, path: string): string => `Route ${method} ${path} not found`,
} as const;

export const LOG_MESSAGES = {
  SERVER_STARTED: 'HTTP server started',
  SERVER_START_FAILED: 'Failed to start HTTP server',
  SERVER_SHUTDOWN_SIGNAL: 'Shutdown signal received, closing HTTP server',
  SERVER_SHUTDOWN_FORCED: 'Forced shutdown due to timeout waiting for open connections',
  SERVER_CLOSE_ERROR: 'Error closing HTTP server',
  SERVER_CLOSED: 'HTTP server closed gracefully',
  UNHANDLED_REJECTION: 'Unhandled promise rejection',
  UNCAUGHT_EXCEPTION: 'Uncaught exception detected',
  REQUEST_COMPLETED: 'HTTP request completed',
  REQUEST_CLIENT_ERROR: 'HTTP request completed with client error',
  REQUEST_FAILED: 'HTTP request failed',
  MALFORMED_JSON: 'Malformed JSON request body',
  VALIDATION_FAILED: 'Validation failed',
  UNEXPECTED_ERROR: 'Unexpected internal server error',
} as const;
