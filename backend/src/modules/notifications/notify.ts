import { NotificationType, Prisma, Role } from '@prisma/client';
import { prisma } from '../../lib/prisma';

export interface NewNotification {
  userId: number;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  metadata?: Prisma.InputJsonValue;
}

/** In-app notifications only: no email/SMS provider is configured. */
export async function notify(rows: NewNotification[], tx: Prisma.TransactionClient = prisma): Promise<number> {
  if (rows.length === 0) return 0;
  const result = await tx.notification.createMany({ data: rows });
  return result.count;
}

export async function notifyAdmins(
  notification: Omit<NewNotification, 'userId'>,
  tx: Prisma.TransactionClient = prisma,
): Promise<number> {
  const admins = await tx.user.findMany({ where: { role: Role.ADMIN, isActive: true }, select: { id: true } });
  return notify(admins.map((admin) => ({ ...notification, userId: admin.id })), tx);
}
