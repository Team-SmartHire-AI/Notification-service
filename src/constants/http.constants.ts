export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

export const HTTP_HEADERS = {
  REQUEST_ID: 'X-Request-Id',
  CACHE_CONTROL: 'Cache-Control',
  PRAGMA: 'Pragma',
  EXPIRES: 'Expires',
} as const;

export const CACHE_CONTROL_VALUES = {
  NO_STORE: 'no-store, no-cache, must-revalidate, proxy-revalidate',
  NO_CACHE: 'no-cache',
  EXPIRES_ZERO: '0',
} as const;

export const APP_LIMITS = {
  JSON_BODY_LIMIT: '1mb',
  URLENCODED_BODY_LIMIT: '1mb',
  MAX_REQUEST_ID_LENGTH: 128,
  SHUTDOWN_TIMEOUT_MS: 10_000,
} as const;
