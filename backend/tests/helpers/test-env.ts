import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

/**
 * Resolve the environment used by the test suite. Tests NEVER touch the
 * development database: DATABASE_URL is replaced by TEST_DATABASE_URL.
 * Safe to call more than once (global setup and every worker call it).
 */
export function loadTestEnv(): NodeJS.ProcessEnv {
  const envFile = path.resolve(__dirname, '../../.env');
  const fileValues = fs.existsSync(envFile) ? dotenv.parse(fs.readFileSync(envFile)) : {};
  dotenv.config({ path: envFile });

  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) {
    throw new Error('TEST_DATABASE_URL must be set (see backend/.env.example) to run the test suite.');
  }
  const developmentUrl = fileValues.DATABASE_URL;
  if (developmentUrl && testUrl === developmentUrl) {
    throw new Error('TEST_DATABASE_URL must point to a different database than DATABASE_URL.');
  }
  process.env.DATABASE_URL = testUrl;
  process.env.NODE_ENV = 'test';
  return process.env;
}
