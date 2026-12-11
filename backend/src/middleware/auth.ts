import type { Request, RequestHandler } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { verifyAccessToken } from '../lib/jwt';
import { AppError } from '../lib/errors';
import type { AuthUser } from '../modules/auth/auth.types';

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  return token;
}

/**
 * Resolves the user behind a token. The user is re-read from the database on
 * every request so that deactivation or role changes take effect immediately
 * instead of when the token expires.
 */
async function resolveUser(token: string): Promise<AuthUser> {
  let userId: number;
  try {
    userId = Number(verifyAccessToken(token).sub);
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Your session is invalid or has expired. Please log in again.');
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) {
    throw new AppError(401, 'INVALID_TOKEN', 'Your session is no longer valid. Please log in again.');
  }
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

/** Requires a valid Bearer token. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const token = extractBearerToken(req);
  if (!token) throw AppError.unauthorized();
  req.user = await resolveUser(token);
  next();
};

/** Attaches req.user when a valid token is present; anonymous access otherwise. */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const token = extractBearerToken(req);
  if (token) {
    try {
      req.user = await resolveUser(token);
    } catch {
      // An invalid token on a public endpoint is treated as anonymous.
    }
  }
  next();
};

/** Restricts a route to the given roles. Must run after authenticate. */
export function authorize(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw AppError.unauthorized();
    if (!roles.includes(req.user.role)) throw AppError.forbidden();
    next();
  };
}

export function requireUser(req: Request): AuthUser {
  if (!req.user) throw AppError.unauthorized();
  return req.user;
}
