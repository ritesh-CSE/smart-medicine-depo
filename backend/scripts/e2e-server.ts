/**
 * Starts the API for Playwright end-to-end tests against the TEST database
 * (never the development database), after applying migrations and loading the
 * demo seed so every E2E run starts from the same data.
 *
 * Ports and the ML service URL come from E2E_* variables set by e2e/playwright.config.ts.
 */
import globalSetup from '../tests/helpers/global-setup';
import { loadTestEnv } from '../tests/helpers/test-env';

loadTestEnv();
process.env.PORT = process.env.E2E_API_PORT ?? '4100';
process.env.CORS_ORIGINS = process.env.E2E_WEB_ORIGIN ?? 'http://localhost:5174';
process.env.ML_SERVICE_URL = process.env.E2E_ML_URL ?? 'http://localhost:8100';
// Each spec signs in several times; keep the production-style limiter but with E2E headroom.
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.RATE_LIMIT_MAX = '10000';

globalSetup();
console.log('[e2e] test database migrated and seeded');
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('../src/server');
