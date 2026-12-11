import { Router } from 'express';
import { authenticate, requireUser } from '../../middleware/auth';
import { idParamSchema, paginationSchema, parseWith, queryBoolean } from '../../lib/validation';
import { buildPagination, sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

const listQuery = paginationSchema.extend({ unreadOnly: queryBoolean.optional() });

/** GET /api/notifications - the caller's notifications, newest first. meta.unreadCount drives the bell badge. */
notificationsRouter.get('/', async (req, res) => {
  const userId = requireUser(req).id;
  const { page, pageSize, unreadOnly } = parseWith(listQuery, req.query);
  const where = { userId, ...(unreadOnly ? { isRead: false } : {}) };
  const [items, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, type: true, title: true, message: true, link: true, isRead: true, createdAt: true },
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ]);
  sendSuccess(res, items, 200, { ...buildPagination(page, pageSize, total), unreadCount });
});

notificationsRouter.patch('/read-all', async (req, res) => {
  const result = await prisma.notification.updateMany({
    where: { userId: requireUser(req).id, isRead: false },
    data: { isRead: true },
  });
  sendSuccess(res, { updated: result.count });
});

notificationsRouter.patch('/:id/read', async (req, res) => {
  const { id } = parseWith(idParamSchema, req.params);
  // Scoped by userId: another user's notification behaves as "not found".
  const result = await prisma.notification.updateMany({
    where: { id, userId: requireUser(req).id },
    data: { isRead: true },
  });
  if (result.count === 0) throw AppError.notFound('Notification not found');
  sendSuccess(res, { id, isRead: true });
});

