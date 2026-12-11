import type { Request } from 'express';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { hashPassword, verifyAgainstDummy, verifyPassword } from '../../lib/password';
import { signAccessToken } from '../../lib/jwt';
import { recordAudit } from '../../lib/audit';
import { env } from '../../config/env';
import { publicUserSelect, type PublicUser } from './auth.types';
import type { ChangePasswordInput, LoginInput, RegisterInput, UpdateProfileInput } from './auth.schemas';

export interface AuthResult {
  token: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: PublicUser;
}

function buildAuthResult(user: PublicUser): AuthResult {
  return { token: signAccessToken(user), tokenType: 'Bearer', expiresIn: env.JWT_EXPIRES_IN, user };
}

export async function register(input: RegisterInput, req?: Request): Promise<AuthResult> {
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw AppError.conflict('An account with this email already exists');

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: { name: input.name, email: input.email, phone: input.phone, role: input.role, passwordHash },
      select: publicUserSelect,
    });
    await recordAudit(
      { actorId: created.id, action: 'USER_REGISTERED', entityType: 'user', entityId: created.id, details: { role: created.role }, req },
      tx,
    );
    return created;
  });
  return buildAuthResult(user);
}

const INVALID_CREDENTIALS = 'Invalid email or password';

export async function login(input: LoginInput): Promise<AuthResult> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) {
    await verifyAgainstDummy(input.password); // similar timing whether or not the email exists
    throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS);
  }
  if (!(await verifyPassword(input.password, user.passwordHash))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS);
  }
  // Only reveal the disabled state to someone who proved they know the password.
  if (!user.isActive) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been disabled. Contact the administrator.');
  }
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
    select: publicUserSelect,
  });
  return buildAuthResult(updated);
}

export async function getProfile(userId: number): Promise<PublicUser> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: publicUserSelect });
  if (!user) throw AppError.notFound('User not found');
  return user;
}

export async function updateProfile(userId: number, input: UpdateProfileInput, req?: Request): Promise<PublicUser> {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id: userId }, data: input, select: publicUserSelect });
    await recordAudit(
      { actorId: userId, action: 'PROFILE_UPDATED', entityType: 'user', entityId: userId, details: { fields: Object.keys(input) }, req },
      tx,
    );
    return user;
  });
}

export async function changePassword(userId: number, input: ChangePasswordInput, req?: Request): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user) throw AppError.notFound('User not found');
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect');
  }
  const passwordHash = await hashPassword(input.newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    await recordAudit({ actorId: userId, action: 'PASSWORD_CHANGED', entityType: 'user', entityId: userId, req }, tx);
  });
}
