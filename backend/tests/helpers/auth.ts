import request from 'supertest';
import type { Express } from 'express';

export const DEMO_PASSWORD = 'Demo@12345';

export const demoAccounts = {
  admin: 'admin@demo.local',
  user: 'user@demo.local',
  pharmacy: 'pharmacy@demo.local',
  hospital: 'hospital@demo.local',
  bloodbank: 'bloodbank@demo.local',
} as const;

export async function loginAs(app: Express, email: string, password = DEMO_PASSWORD): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.token as string;
}

let counter = 0;
/** Unique email per call so tests never collide with seed data or each other. */
export function uniqueEmail(prefix = 'test') {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@example.test`;
}

/** Recursively checks that no key looks like a password or hash. */
export function containsSecretKeys(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsSecretKeys);
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([key, inner]) => /password|hash|secret/i.test(key) || containsSecretKeys(inner));
  }
  return false;
}
