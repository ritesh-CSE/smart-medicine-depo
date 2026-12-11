import { Router } from 'express';
import { z } from 'zod';
import { ApprovalStatus, NotificationType, Prisma, Role } from '@prisma/client';
import { authenticate, authorize, requireUser } from '../../middleware/auth';
import { paginationSchema, parseWith, validateBody } from '../../lib/validation';
import { buildPagination, sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { recordAudit } from '../../lib/audit';
import { notify } from '../notifications/notify';

/** Admin operations: facility approvals, location verification, audit log viewer, broadcast notices. */
export const adminOpsRouter = Router();
adminOpsRouter.use(authenticate, authorize(Role.ADMIN));

export const FACILITY_TYPES = ['pharmacy', 'hospital', 'blood_bank'] as const;
export type FacilityType = (typeof FACILITY_TYPES)[number];

const typeLabel: Record<FacilityType, string> = { pharmacy: 'Pharmacy', hospital: 'Hospital', blood_bank: 'Blood bank' };
const ownerLink: Record<FacilityType, string> = { pharmacy: '/dashboard/pharmacy', hospital: '/dashboard/hospital', blood_bank: '/dashboard/blood-bank' };

/**
 * Allowed review transitions. Rejected facilities return to PENDING only when the owner
 * edits and resubmits them, so an admin cannot approve a rejected record without changes.
 */
export const ALLOWED_TRANSITIONS: Record<ApprovalStatus, ApprovalStatus[]> = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['SUSPENDED'],
  SUSPENDED: ['APPROVED'],
  REJECTED: [],
};

const reviewer = { select: { id: true, name: true } } as const;
const ownerSel = { select: { id: true, name: true, email: true, phone: true, isActive: true } } as const;
const common = {
  id: true, name: true, address: true, city: true, state: true, pincode: true, phone: true, email: true, latitude: true, longitude: true,
  status: true, rejectionReason: true, reviewedAt: true, isDemo: true, locationVerified: true, createdAt: true, updatedAt: true,
} as const;

/** Normalised facility record so the admin UI handles all three types the same way. */
export interface AdminFacility {
  type: FacilityType;
  id: number;
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  email: string | null;
  latitude: number;
  longitude: number;
  status: ApprovalStatus;
  rejectionReason: string | null;
  reviewedAt: Date | null;
  isDemo: boolean;
  locationVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
  identifier: { label: string; value: string };
  owner: { id: number; name: string; email: string; phone: string | null; isActive: boolean };
  reviewedBy: { id: number; name: string } | null;
}

interface ListFilter {
  status?: ApprovalStatus;
  search?: string;
}

const textWhere = (search?: string) => (search ? { OR: [{ name: { contains: search } }, { city: { contains: search } }] } : {});

const store = {
  pharmacy: {
    async list(f: ListFilter, skip: number, take: number) {
      const where: Prisma.PharmacyWhereInput = { ...(f.status ? { status: f.status } : {}), ...textWhere(f.search) };
      const [rows, total] = await Promise.all([
        prisma.pharmacy.findMany({ where, skip, take, orderBy: [{ createdAt: 'desc' }], select: { ...common, licenseNumber: true, owner: ownerSel, reviewedBy: reviewer } }),
        prisma.pharmacy.count({ where }),
      ]);
      return { rows: rows.map(({ licenseNumber, ...r }): AdminFacility => ({ ...r, type: 'pharmacy', identifier: { label: 'Drug licence', value: licenseNumber } })), total };
    },
    async get(id: number) {
      const r = await prisma.pharmacy.findUnique({ where: { id }, select: { ...common, licenseNumber: true, owner: ownerSel, reviewedBy: reviewer } });
      if (!r) return null;
      const { licenseNumber, ...rest } = r;
      return { ...rest, type: 'pharmacy', identifier: { label: 'Drug licence', value: licenseNumber } } as AdminFacility;
    },
    update: (id: number, data: Prisma.PharmacyUncheckedUpdateInput, tx: Prisma.TransactionClient) => tx.pharmacy.update({ where: { id }, data }),
    counts: () => prisma.pharmacy.groupBy({ by: ['status'], _count: { _all: true } }),
  },
  hospital: {
    async list(f: ListFilter, skip: number, take: number) {
      const where: Prisma.HospitalWhereInput = { ...(f.status ? { status: f.status } : {}), ...textWhere(f.search) };
      const [rows, total] = await Promise.all([
        prisma.hospital.findMany({ where, skip, take, orderBy: [{ createdAt: 'desc' }], select: { ...common, registrationNumber: true, operator: ownerSel, reviewedBy: reviewer } }),
        prisma.hospital.count({ where }),
      ]);
      return { rows: rows.map(({ registrationNumber, operator, ...r }): AdminFacility => ({ ...r, owner: operator, type: 'hospital', identifier: { label: 'Registration no.', value: registrationNumber } })), total };
    },
    async get(id: number) {
      const r = await prisma.hospital.findUnique({ where: { id }, select: { ...common, registrationNumber: true, operator: ownerSel, reviewedBy: reviewer } });
      if (!r) return null;
      const { registrationNumber, operator, ...rest } = r;
      return { ...rest, owner: operator, type: 'hospital', identifier: { label: 'Registration no.', value: registrationNumber } } as AdminFacility;
    },
    update: (id: number, data: Prisma.HospitalUncheckedUpdateInput, tx: Prisma.TransactionClient) => tx.hospital.update({ where: { id }, data }),
    counts: () => prisma.hospital.groupBy({ by: ['status'], _count: { _all: true } }),
  },
  blood_bank: {
    async list(f: ListFilter, skip: number, take: number) {
      const where: Prisma.BloodBankWhereInput = { ...(f.status ? { status: f.status } : {}), ...textWhere(f.search) };
      const [rows, total] = await Promise.all([
        prisma.bloodBank.findMany({ where, skip, take, orderBy: [{ createdAt: 'desc' }], select: { ...common, licenseNumber: true, operator: ownerSel, reviewedBy: reviewer } }),
        prisma.bloodBank.count({ where }),
      ]);
      return { rows: rows.map(({ licenseNumber, operator, ...r }): AdminFacility => ({ ...r, owner: operator, type: 'blood_bank', identifier: { label: 'Blood bank licence', value: licenseNumber } })), total };
    },
    async get(id: number) {
      const r = await prisma.bloodBank.findUnique({ where: { id }, select: { ...common, licenseNumber: true, operator: ownerSel, reviewedBy: reviewer } });
      if (!r) return null;
      const { licenseNumber, operator, ...rest } = r;
      return { ...rest, owner: operator, type: 'blood_bank', identifier: { label: 'Blood bank licence', value: licenseNumber } } as AdminFacility;
    },
    update: (id: number, data: Prisma.BloodBankUncheckedUpdateInput, tx: Prisma.TransactionClient) => tx.bloodBank.update({ where: { id }, data }),
    counts: () => prisma.bloodBank.groupBy({ by: ['status'], _count: { _all: true } }),
  },
};

const typeParams = z.object({ type: z.enum(FACILITY_TYPES), id: z.coerce.number().int().positive() });

const listQuery = paginationSchema.extend({
  type: z.enum(FACILITY_TYPES).default('pharmacy'),
  status: z.nativeEnum(ApprovalStatus).optional(),
  search: z.string().trim().max(100).optional(),
});

/** GET /api/admin/facilities?type&status&search - facilities of one type for review. */
adminOpsRouter.get('/facilities', async (req, res) => {
  const q = parseWith(listQuery, req.query);
  const { rows, total } = await store[q.type].list({ status: q.status, search: q.search }, (q.page - 1) * q.pageSize, q.pageSize);
  const pending = await Promise.all(FACILITY_TYPES.map(async (t) => [t, (await store[t].counts()).find((c) => c.status === 'PENDING')?._count._all ?? 0] as const));
  sendSuccess(res, rows, 200, { ...buildPagination(q.page, q.pageSize, total), pendingByType: Object.fromEntries(pending) });
});

/** GET /api/admin/facilities/:type/:id */
adminOpsRouter.get('/facilities/:type/:id', async (req, res) => {
  const { type, id } = parseWith(typeParams, req.params);
  const facility = await store[type].get(id);
  if (!facility) throw AppError.notFound(`${typeLabel[type]} not found`);
  sendSuccess(res, { ...facility, allowedTransitions: ALLOWED_TRANSITIONS[facility.status] });
});

const statusBody = z
  .object({ status: z.enum(['APPROVED', 'REJECTED', 'SUSPENDED']), reason: z.string().trim().max(255).optional() })
  .strict()
  .refine((b) => b.status === 'APPROVED' || (b.reason && b.reason.length >= 5), { message: 'Give a reason of at least 5 characters', path: ['reason'] });

/** PATCH /api/admin/facilities/:type/:id/status - approve, reject or suspend. The owner is notified in-app. */
adminOpsRouter.patch('/facilities/:type/:id/status', validateBody(statusBody), async (req, res) => {
  const admin = requireUser(req);
  const { type, id } = parseWith(typeParams, req.params);
  const { status, reason } = req.body as z.infer<typeof statusBody>;
  const updated = await prisma.$transaction(async (tx) => {
    const facility = await store[type].get(id);
    if (!facility) throw AppError.notFound(`${typeLabel[type]} not found`);
    if (!ALLOWED_TRANSITIONS[facility.status].includes(status)) {
      throw new AppError(409, 'INVALID_TRANSITION', `A ${facility.status.toLowerCase()} ${typeLabel[type].toLowerCase()} cannot be moved to ${status.toLowerCase()}`);
    }
    await store[type].update(id, { status, rejectionReason: status === 'APPROVED' ? null : reason, reviewedAt: new Date(), reviewedById: admin.id }, tx);
    const verb = { APPROVED: 'approved', REJECTED: 'rejected', SUSPENDED: 'suspended' }[status];
    await notify(
      [
        {
          userId: facility.owner.id,
          type: NotificationType.APPROVAL_STATUS,
          title: `${typeLabel[type]} ${verb}`,
          message:
            status === 'APPROVED'
              ? `${facility.name} is approved and now appears in public search.`
              : `${facility.name} was ${verb}: ${reason}${status === 'REJECTED' ? ' Edit the details to resubmit.' : ''}`,
          link: ownerLink[type],
          metadata: { facilityType: type, facilityId: id, status },
        },
      ],
      tx,
    );
    await recordAudit({ actorId: admin.id, action: `FACILITY_${status}`, entityType: type, entityId: id, details: { from: facility.status, to: status, ...(reason ? { reason } : {}) }, req }, tx);
    return id;
  });
  const facility = await store[type].get(updated);
  sendSuccess(res, { ...facility!, allowedTransitions: ALLOWED_TRANSITIONS[facility!.status] });
});

const locationBody = z.object({ verified: z.boolean() }).strict();

/** PATCH /api/admin/facilities/:type/:id/location - mark the map position as checked (or not). */
adminOpsRouter.patch('/facilities/:type/:id/location', validateBody(locationBody), async (req, res) => {
  const admin = requireUser(req);
  const { type, id } = parseWith(typeParams, req.params);
  const { verified } = req.body as z.infer<typeof locationBody>;
  await prisma.$transaction(async (tx) => {
    const facility = await store[type].get(id);
    if (!facility) throw AppError.notFound(`${typeLabel[type]} not found`);
    await store[type].update(id, { locationVerified: verified }, tx);
    await recordAudit({ actorId: admin.id, action: verified ? 'LOCATION_VERIFIED' : 'LOCATION_UNVERIFIED', entityType: type, entityId: id, details: { latitude: facility.latitude, longitude: facility.longitude }, req }, tx);
  });
  const facility = await store[type].get(id);
  sendSuccess(res, { ...facility!, allowedTransitions: ALLOWED_TRANSITIONS[facility!.status] });
});

// ── Audit log ──

const auditQuery = paginationSchema.extend({
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(60).optional(),
  entityId: z.string().trim().max(64).optional(),
  actorId: z.coerce.number().int().positive().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

/** GET /api/admin/audit-logs - read-only, filterable. Audit rows are never edited or deleted through the API. */
adminOpsRouter.get('/audit-logs', async (req, res) => {
  const q = parseWith(auditQuery, req.query);
  const where: Prisma.AuditLogWhereInput = {
    ...(q.action ? { action: q.action } : {}),
    ...(q.entityType ? { entityType: q.entityType } : {}),
    ...(q.entityId ? { entityId: q.entityId } : {}),
    ...(q.actorId ? { actorId: q.actorId } : {}),
    ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { id: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: { id: true, action: true, entityType: true, entityId: true, details: true, ipAddress: true, createdAt: true, actor: { select: { id: true, name: true, role: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);
  sendSuccess(res, items, 200, buildPagination(q.page, q.pageSize, total));
});

/** GET /api/admin/audit-logs/facets - distinct actions and entity types for the filters. */
adminOpsRouter.get('/audit-logs/facets', async (_req, res) => {
  const [actions, entityTypes] = await Promise.all([
    prisma.auditLog.groupBy({ by: ['action'], _count: { _all: true }, orderBy: { action: 'asc' } }),
    prisma.auditLog.groupBy({ by: ['entityType'], _count: { _all: true }, orderBy: { entityType: 'asc' } }),
  ]);
  sendSuccess(res, {
    actions: actions.map((a) => ({ value: a.action, count: a._count._all })),
    entityTypes: entityTypes.map((e) => ({ value: e.entityType, count: e._count._all })),
  });
});

// ── Broadcast notices (in-app only) ──

const broadcastBody = z
  .object({
    title: z.string().trim().min(3).max(160),
    message: z.string().trim().min(5).max(500),
    roles: z.array(z.nativeEnum(Role)).max(5).optional(),
    link: z.string().trim().regex(/^\/[A-Za-z0-9/_?=&.-]*$/, 'Use an in-app path such as /blood').max(255).optional(),
  })
  .strict();

/** POST /api/admin/notifications/broadcast - in-app notice to active users (optionally by role). No email/SMS is sent. */
adminOpsRouter.post('/notifications/broadcast', validateBody(broadcastBody), async (req, res) => {
  const admin = requireUser(req);
  const body = req.body as z.infer<typeof broadcastBody>;
  const recipients = await prisma.user.findMany({ where: { isActive: true, ...(body.roles?.length ? { role: { in: body.roles } } : {}) }, select: { id: true } });
  const sent = await prisma.$transaction(async (tx) => {
    const count = await notify(recipients.map((u) => ({ userId: u.id, type: NotificationType.SYSTEM, title: body.title, message: body.message, link: body.link })), tx);
    await recordAudit({ actorId: admin.id, action: 'NOTIFICATION_BROADCAST', entityType: 'notification', details: { title: body.title, roles: body.roles ?? 'ALL', recipients: count }, req }, tx);
    return count;
  });
  sendSuccess(res, { recipients: sent, channel: 'in-app' }, 201);
});

