import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env';

const valid = {
  DATABASE_URL: 'mysql://user:pass@localhost:3306/db',
  JWT_SECRET: 'x'.repeat(40),
};

describe('environment validation', () => {
  it('accepts a minimal valid configuration and applies defaults', () => {
    const env = parseEnv(valid);
    expect(env.PORT).toBe(4000);
    expect(env.STOCK_FRESH_HOURS).toBe(24);
    expect(env.STOCK_STALE_HOURS).toBe(72);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173']);
  });

  it('splits comma separated CORS origins', () => {
    const env = parseEnv({ ...valid, CORS_ORIGINS: 'http://a.test, http://b.test' });
    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
  });

  it('rejects a short JWT secret', () => {
    expect(() => parseEnv({ ...valid, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('rejects a non-MySQL database URL', () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: 'postgres://x' })).toThrow(/DATABASE_URL/);
  });

  it('rejects a stale threshold that is not after the fresh threshold', () => {
    expect(() => parseEnv({ ...valid, STOCK_FRESH_HOURS: '48', STOCK_STALE_HOURS: '24' })).toThrow(/STOCK_STALE_HOURS/);
  });

  it('rejects the example JWT secret in production', () => {
    expect(() =>
      parseEnv({ ...valid, NODE_ENV: 'production', JWT_SECRET: 'replace-with-a-long-random-string-of-at-least-32-characters' }),
    ).toThrow(/example value/);
  });
});
