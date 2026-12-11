import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

const limitedResponse = {
  success: false,
  error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later.' },
};

const skipInTests = () => env.NODE_ENV === 'test';

export const apiLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: limitedResponse,
  skip: skipInTests,
});

/** Stricter limiter for login/registration to slow brute-force attempts. */
export const authLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: limitedResponse,
  skip: skipInTests,
});
