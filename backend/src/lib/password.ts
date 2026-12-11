import bcrypt from 'bcrypt';
import { z } from 'zod';
import { env } from '../config/env';

/**
 * Password policy: 8-72 characters (bcrypt only uses the first 72 bytes),
 * with at least one lowercase letter, one uppercase letter and one digit.
 */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[0-9]/, 'Password must contain a digit');

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, env.BCRYPT_ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// Pre-computed hash used to keep login timing similar when the email does not exist.
let dummyHash: string | undefined;
export async function verifyAgainstDummy(plain: string): Promise<void> {
  dummyHash ??= await bcrypt.hash('timing-equaliser-not-a-real-password', env.BCRYPT_ROUNDS);
  await bcrypt.compare(plain, dummyHash);
}
