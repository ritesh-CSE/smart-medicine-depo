import { loadTestEnv } from './test-env';

// Runs in every test worker before test files import the app.
loadTestEnv();
