/**
 * Client-side checks mirroring the backend Zod rules, for instant feedback.
 * The backend remains the source of truth and re-validates everything.
 */
export type FieldErrors<T extends string = string> = Partial<Record<T, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9][0-9\s-]{6,18}$/;

export function validateEmail(email: string): string | undefined {
  if (!email.trim()) return 'Email is required';
  if (!EMAIL_RE.test(email.trim())) return 'Enter a valid email address';
  return undefined;
}

export function validateName(name: string): string | undefined {
  if (name.trim().length < 2) return 'Name must be at least 2 characters';
  if (name.trim().length > 120) return 'Name must be at most 120 characters';
  return undefined;
}

export function validatePhone(phone: string): string | undefined {
  if (!phone.trim()) return undefined;
  if (!PHONE_RE.test(phone.trim())) return 'Use digits, spaces, dashes and an optional leading +';
  return undefined;
}

export function passwordProblems(password: string): string[] {
  const problems: string[] = [];
  if (password.length < 8) problems.push('at least 8 characters');
  if (password.length > 72) problems.push('at most 72 characters');
  if (!/[a-z]/.test(password)) problems.push('a lowercase letter');
  if (!/[A-Z]/.test(password)) problems.push('an uppercase letter');
  if (!/[0-9]/.test(password)) problems.push('a digit');
  return problems;
}

export function validatePassword(password: string): string | undefined {
  const problems = passwordProblems(password);
  return problems.length ? `Password needs ${problems.join(', ')}` : undefined;
}

export function hasErrors(errors: FieldErrors): boolean {
  return Object.values(errors).some(Boolean);
}
