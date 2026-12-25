import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const originItemSchema = z.string().refine(
  (value) => {
    if (value === '*') {
      return true;
    }
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  },
  { message: 'Each CORS origin must be "*" or a valid http/https URL' },
);

const smtpSchema = z.object({
  SMTP_HOST: z.string().trim().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().trim().min(1),
  SMTP_PASS: z.string().min(1),
  SMTP_FROM: z.email(),
});

export type SmtpConfig = z.infer<typeof smtpSchema>;

function parseSmtp(rawEnv: NodeJS.ProcessEnv): SmtpConfig | undefined {
  if (!Object.keys(smtpSchema.shape).some((key) => rawEnv[key] !== undefined)) {
    return undefined;
  }
  const result = smtpSchema.safeParse(rawEnv);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.'));
    throw new Error('Invalid or missing SMTP settings: ' + fields.join(', '));
  }
  return result.data;
}

const envSchema = z.object({
  MONGODB_URI: z
    .string()
    .regex(
      /^mongodb(?:\+srv)?:\/\/[^/?#]+\/[a-zA-Z][a-zA-Z0-9_-]{0,62}(?:\?[^#]*)?$/,
      'Expected a MongoDB URI with a database name',
    )
    .optional(),
  RABBITMQ_URL: z.url({ protocol: /^amqps?$/ }).optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  SERVICE_NAME: z.string().trim().min(1).default('notification-service'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:5173'),
});

function parseCorsOrigins(rawCorsOrigin: string): string[] {
  const origins = rawCorsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.length === 0) {
    throw new Error(
      'Invalid environment configuration:\n- CORS_ORIGIN: At least one origin is required',
    );
  }

  for (const origin of origins) {
    const result = originItemSchema.safeParse(origin);
    if (!result.success) {
      throw new Error(
        `Invalid environment configuration:\n- CORS_ORIGIN: ${result.error.issues[0]?.message ?? 'Invalid origin'} (${origin})`,
      );
    }
  }

  return origins;
}

export interface EnvConfig {
  mongodbUri?: string;
  rabbitmqUrl?: string;
  smtp?: SmtpConfig;
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  serviceName: string;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  corsOrigins: string[];
  isDevelopment: boolean;
  isTest: boolean;
  isProduction: boolean;
}

export function parseEnv(rawEnv: NodeJS.ProcessEnv = process.env): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const formattedIssues = parsed.error.issues
      .map((issue) => `- ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formattedIssues}`);
  }

  const corsOrigins = parseCorsOrigins(parsed.data.CORS_ORIGIN);

  const smtp = parseSmtp(rawEnv);
  if (parsed.data.NODE_ENV === 'production' && (!smtp || !parsed.data.RABBITMQ_URL))
    throw new Error('Production OTP delivery requires SMTP and RABBITMQ_URL');
  if (parsed.data.RABBITMQ_URL && !smtp)
    throw new Error('RabbitMQ OTP delivery requires SMTP settings');

  return {
    mongodbUri: parsed.data.MONGODB_URI,
    rabbitmqUrl: parsed.data.RABBITMQ_URL,
    smtp,
    nodeEnv: parsed.data.NODE_ENV,
    port: parsed.data.PORT,
    serviceName: parsed.data.SERVICE_NAME,
    logLevel: parsed.data.LOG_LEVEL,
    corsOrigins,
    isDevelopment: parsed.data.NODE_ENV === 'development',
    isTest: parsed.data.NODE_ENV === 'test',
    isProduction: parsed.data.NODE_ENV === 'production',
  };
}

export const env: EnvConfig = parseEnv();
