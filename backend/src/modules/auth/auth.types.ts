import type { Prisma, Role } from '@prisma/client';

/** Identity attached to req.user by the authenticate middleware. */
export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: Role;
}

/** Columns that are safe to return to clients. Never includes password_hash. */
export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

export type PublicUser = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;
