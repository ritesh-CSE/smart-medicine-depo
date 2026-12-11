import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load backend/.env (does not override variables already set by the host).
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: positiveInt(4000),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),

  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine((value) => value.startsWith('mysql://'), 'DATABASE_URL must be a mysql:// connection string'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(8).max(15).default(10),

  RATE_LIMIT_WINDOW_MS: positiveInt(15 * 60 * 1000),
  RATE_LIMIT_MAX: positiveInt(300),
  AUTH_RATE_LIMIT_MAX: positiveInt(20),

  STOCK_FRESH_HOURS: positiveInt(24),
  STOCK_STALE_HOURS: positiveInt(72),
  BLOOD_STALE_HOURS: positiveInt(24),
  BEDS_STALE_HOURS: positiveInt(12),
  /** A blood group at or below this many units is reported as LOW. */
  BLOOD_LOW_UNITS: positiveInt(5),

  ML_SERVICE_URL: z.string().url().default('http://localhost:8000'),
  ML_REQUEST_TIMEOUT_MS: positiveInt(5000),
  SHORTAGE_FORECAST_DAYS: positiveInt(7),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = result.data;
  if (env.STOCK_STALE_HOURS <= env.STOCK_FRESH_HOURS) {
    throw new Error('Invalid environment configuration:\n  - STOCK_STALE_HOURS must be greater than STOCK_FRESH_HOURS');
  }
  if (env.NODE_ENV === 'production' && env.JWT_SECRET.startsWith('replace-with')) {
    throw new Error('Invalid environment configuration:\n  - JWT_SECRET still has the example value');
  }
  return env;
}

export const env = parseEnv(process.env);
