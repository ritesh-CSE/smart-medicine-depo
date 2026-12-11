import { Router } from 'express';
import { z } from 'zod';
import { ApprovalStatus, Prisma, Role } from '@prisma/client';
import { authenticate, authorize, requireUser } from '../../middleware/auth';
import { idParamSchema, paginationSchema, parseWith, validateBody } from '../../lib/validation';
import { buildPagination, sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { recordAudit } from '../../lib/audit';
import { publicUserSelect } from '../auth/auth.types';

export const adminRouter = Router();
// Every admin route requires an authenticated ADMIN, enforced server-side.
adminRouter.use(authenticate, authorize(Role.ADMIN));

function countByStatus(rows: { status: ApprovalStatus; _count: { _all: number } }[]) {
  const result: Record<ApprovalStatus, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0, SUSPENDED: 0 };
  for (const row of rows) result[row.status] = row._count._all;
  return result;
}

/** GET /api/admin/dashboard - platform-wide counts and the latest audit events. */
adminRouter.get('/dashboard', async (_req, res) => {
  const [usersByRole, inactiveUsers, pharmacies, hospitals, bloodBanks, medicines, inventoryRows, recentAudit] =
    await Promise.all([
      prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
      prisma.user.count({ where: { isActive: false } }),
      prisma.pharmacy.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.hospital.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.bloodBank.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.medicine.count(),
      prisma.pharmacyInventory.count(),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          createdAt: true,
          actor: { select: { id: true, name: true, role: true } },
        },
      }),
    ]);

  const roles = Object.fromEntries(Object.values(Role).map((role) => [role, 0])) as Record<Role, number>;
  for (const row of usersByRole) roles[row.role] = row._count._all;
  const facilities = {
    pharmacies: countByStatus(pharmacies),
    hospitals: countByStatus(hospitals),
    bloodBanks: countByStatus(bloodBanks),
  };

  sendSuccess(res, {
    users: { total: Object.values(roles).reduce((a, b) => a + b, 0), inactive: inactiveUsers, byRole: roles },
    facilities,
    pendingApprovals: facilities.pharmacies.PENDING + facilities.hospitals.PENDING + facilities.bloodBanks.PENDING,
    catalogue: { medicines, inventoryRows },
    recentAudit,
  });
});

const listUsersQuery = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  role: z.nativeEnum(Role).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

/** GET /api/admin/users - paginated, filterable user list. */
adminRouter.get('/users', async (req, res) => {
  const { page, pageSize, search, role, status } = parseWith(listUsersQuery, req.query);
  const where: Prisma.UserWhereInput = {
    ...(role ? { role } : {}),
    ...(status ? { isActive: status === 'active' } : {}),
    ...(search ? { OR: [{ name: { contains: search } }, { email: { contains: search } }] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: publicUserSelect,
    }),
    prisma.user.count({ where }),
  ]);
  sendSuccess(res, items, 200, buildPagination(page, pageSize, total));
});

const statusBody = z.object({ isActive: z.boolean(), reason: z.string().trim().max(255).optional() }).strict();

/** PATCH /api/admin/users/:id/status - activate or deactivate an account. */
adminRouter.patch('/users/:id/status', validateBody(statusBody), async (req, res) => {
  const admin = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const { isActive, reason } = req.body as z.infer<typeof statusBody>;
  if (id === admin.id) throw AppError.badRequest('You cannot change the status of your own account');

  const updated = await prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { id }, select: { id: true } });
    if (!target) throw AppError.notFound('User not found');
    const user = await tx.user.update({ where: { id }, data: { isActive }, select: publicUserSelect });
    await recordAudit(
      {
        actorId: admin.id,
        action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        entityType: 'user',
        entityId: id,
        details: reason ? { reason } : undefined,
        req,
      },
      tx,
    );
    return user;
  });
  sendSuccess(res, updated);
});
