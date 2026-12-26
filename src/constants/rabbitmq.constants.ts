export const OTP_EMAIL_ROUTE = {
  exchange: 'smarthire.identity',
  key: 'identity.email.otp.requested',
  queue: 'notification.email.otp',
  deadQueue: 'notification.email.otp.dead',
} as const;

export const OTP_CONSUMER = {
  prefetch: 5,
  maxAttempts: 3,
  retryDelayMs: 1000,
  failureRetentionMs: 24 * 60 * 60 * 1000,
  reconnectSeconds: 5,
  heartbeatSeconds: 10,
  connectionTimeoutMs: 5000,
} as const;
