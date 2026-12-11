import { Router } from 'express';
import { z } from 'zod';
import { ApprovalStatus, NotificationType, Prisma, Role } from '@prisma/client';
import { authenticate, authorize, optionalAuth, requireUser } from '../../middleware/auth';
import { idParamSchema, paginationSchema, parseWith, phoneSchema, queryBoolean, validateBody } from '../../lib/validation';
import { buildPagination, sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { recordAudit } from '../../lib/audit';
import { distanceKm, type Coordinates } from '../../lib/geo';
import { notifyAdmins } from '../notifications/notify';
import { facilityLocationFields } from '../facilities/facility.schemas';
import { BED_DISCLAIMER, bedConfig, bedStatusRank, classifyBeds, type BedStatus } from './availability';
import { profileChangeEffects } from './facilityHelpers';

/** Public bed search and categories: mounted at /api/beds. */
export const bedSearchRouter = Router();
/** Hospital profiles and operator bed management: mounted at /api/hospitals (after the /mine router). */
export const hospitalsRouter = Router();

const operatorRoles = [Role.HOSPITAL_OPERATOR, Role.ADMIN] as const;

export const publicHospitalSelect = {
  id: true,
  name: true,
  address: true,
  city: true,
  state: true,
  pincode: true,
  latitude: true,
  longitude: true,
  phone: true,
  emergencyPhone: true,
  email: true,
  hasEmergencyDept: true,
  status: true,
  isDemo: true,
  locationVerified: true,
} satisfies Prisma.HospitalSelect;

/** GET /api/beds/categories */
bedSearchRouter.get('/categories', async (_req, res) => {
  sendSuccess(res, await prisma.bedCategory.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, name: true, description: true } }));
});

const searchQuery = z
  .object({
    categoryId: z.coerce.number().int().positive().optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce.number().positive().max(200).optional(),
    emergencyOnly: queryBoolean.optional(),
    availableOnly: queryBoolean.optional(),
    sort: z.enum(['relevance', 'distance', 'available', 'freshness']).default('relevance'),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), { message: 'Provide both lat and lng', path: ['lat'] })
  .refine((v) => (v.radiusKm === undefined && v.sort !== 'distance') || v.lat !== undefined, {
    message: 'Distance filtering and sorting need your location (lat and lng)',
    path: ['lat'],
  });

/**
 * GET /api/beds/search - approved hospitals with reported beds, one row per hospital and category.
 * Stale reports never expose a live count.
 */
bedSearchRouter.get('/search', async (req, res) => {
  const q = parseWith(searchQuery, req.query);
  const now = new Date();
  const config = bedConfig();
  const origin: Coordinates | null = q.lat !== undefined && q.lng !== undefined ? { latitude: q.lat, longitude: q.lng } : null;

  const rows = await prisma.hospitalBed.findMany({
    where: {
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      hospital: { status: ApprovalStatus.APPROVED, ...(q.emergencyOnly ? { hasEmergencyDept: true } : {}) },
    },
    select: {
      id: true,
      totalBeds: true,
      availableBeds: true,
      lastUpdatedAt: true,
      category: { select: { id: true, name: true } },
      hospital: { select: publicHospitalSelect },
    },
  });

  const counts: Record<BedStatus, number> = { AVAILABLE: 0, FULL: 0, UNVERIFIED_STALE: 0 };
  const results = rows
    .map((row) => {
      const status = classifyBeds(row.availableBeds, row.lastUpdatedAt, now, config);
      const confirmed = status !== 'UNVERIFIED_STALE';
      return {
        bedId: row.id,
        category: row.category,
        status,
        availableBeds: confirmed ? row.availableBeds : null,
        totalBeds: row.totalBeds,
        countConfirmed: confirmed,
        lastUpdatedAt: row.lastUpdatedAt,
        hospital: row.hospital,
        distanceKm: distanceKm(origin, row.hospital),
      };
    })
    .filter((r) => q.radiusKm === undefined || (r.distanceKm !== null && r.distanceKm <= q.radiusKm));
  for (const r of results) counts[r.status] += 1;

  const filtered = results.filter((r) => !q.availableOnly || r.status === 'AVAILABLE');
  const dist = (a: (typeof filtered)[number], b: (typeof filtered)[number]) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
  const fresh = (a: (typeof filtered)[number], b: (typeof filtered)[number]) => b.lastUpdatedAt.getTime() - a.lastUpdatedAt.getTime();
  filtered.sort((a, b) => {
    switch (q.sort) {
      case 'distance':
        return dist(a, b) || bedStatusRank[a.status] - bedStatusRank[b.status];
      case 'available':
        return (b.availableBeds ?? -1) - (a.availableBeds ?? -1);
      case 'freshness':
        return fresh(a, b);
      default:
        return bedStatusRank[a.status] - bedStatusRank[b.status] || dist(a, b) || fresh(a, b);
    }
  });

  sendSuccess(res, filtered, 200, { total: filtered.length, counts, config, generatedAt: now.toISOString(), disclaimer: BED_DISCLAIMER });
});

const bedSelect = {
  id: true,
  totalBeds: true,
  occupiedBeds: true,
  availableBeds: true,
  lastUpdatedAt: true,
  category: { select: { id: true, name: true, sortOrder: true } },
  updatedBy: { select: { id: true, name: true } },
} satisfies Prisma.HospitalBedSelect;

type BedRow = Prisma.HospitalBedGetPayload<{ select: typeof bedSelect }>;

function decorateBed(row: BedRow, now: Date, hideStale: boolean) {
  const status = classifyBeds(row.availableBeds, row.lastUpdatedAt, now);
  const hide = hideStale && status === 'UNVERIFIED_STALE';
  const { updatedBy, ...rest } = row;
  return {
    ...rest,
    occupiedBeds: hide ? null : row.occupiedBeds,
    availableBeds: hide ? null : row.availableBeds,
    status,
    ...(hideStale ? {} : { updatedBy }),
  };
}

async function assertOperates(user: { id: number; role: Role }, hospitalId: number, tx: Prisma.TransactionClient = prisma) {
  const hospital = await tx.hospital.findUnique({ where: { id: hospitalId }, select: { id: true, name: true, operatorId: true, status: true, latitude: true, longitude: true } });
  if (!hospital || (user.role !== Role.ADMIN && hospital.operatorId !== user.id)) throw AppError.notFound('Hospital not found');
  return hospital;
}

/** GET /api/hospitals/:id - public profile with bed availability and linked blood banks. */
hospitalsRouter.get('/:id', optionalAuth, async (req, res) => {
  const { id } = parseWith(idParamSchema, req.params);
  const hospital = await prisma.hospital.findUnique({
    where: { id },
    select: {
      ...publicHospitalSelect,
      operatorId: true,
      beds: { select: bedSelect, orderBy: { category: { sortOrder: 'asc' } } },
      bloodBanks: { where: { status: ApprovalStatus.APPROVED }, select: { id: true, name: true } },
    },
  });
  const privileged = Boolean(req.user && (req.user.role === Role.ADMIN || req.user.id === hospital?.operatorId));
  if (!hospital || (hospital.status !== ApprovalStatus.APPROVED && !privileged)) throw AppError.notFound('Hospital not found');
  const now = new Date();
  const { operatorId: _op, beds, ...profile } = hospital;
  sendSuccess(res, { ...profile, canManage: privileged, beds: beds.map((b) => decorateBed(b, now, !privileged)), config: bedConfig(), disclaimer: BED_DISCLAIMER });
});

const bedBody = z
  .object({
    totalBeds: z.number().int().min(0).max(10_000),
    occupiedBeds: z.number().int().min(0).max(10_000),
    note: z.string().trim().max(255).optional(),
  })
  .strict()
  .refine((v) => v.occupiedBeds <= v.totalBeds, { message: 'Occupied beds cannot exceed total beds', path: ['occupiedBeds'] });

const bedParams = idParamSchema.extend({ categoryId: z.coerce.number().int().positive() });

/**
 * PUT /api/hospitals/:id/beds/:categoryId - report beds for one category.
 * available = total - occupied is computed on the server (and enforced again by a CHECK constraint).
 */
hospitalsRouter.put('/:id/beds/:categoryId', authenticate, authorize(...operatorRoles), validateBody(bedBody), async (req, res) => {
  const user = requireUser(req);
  const { id, categoryId } = parseWith(bedParams, req.params);
  const { totalBeds, occupiedBeds, note } = req.body as z.infer<typeof bedBody>;
  const availableBeds = totalBeds - occupiedBeds;
  if (!(await prisma.bedCategory.count({ where: { id: categoryId } }))) throw AppError.notFound('Bed category not found');

  const row = await prisma.$transaction(async (tx) => {
    await assertOperates(user, id, tx);
    const locked = await tx.$queryRaw<{ id: number; total_beds: number; occupied_beds: number; available_beds: number }[]>`
      SELECT id, total_beds, occupied_beds, available_beds FROM hospital_beds WHERE hospital_id = ${id} AND category_id = ${categoryId} FOR UPDATE`;
    const before = locked[0];
    const now = new Date();
    const data = { totalBeds, occupiedBeds, availableBeds, lastUpdatedAt: now, updatedById: user.id };
    const saved = before
      ? await tx.hospitalBed.update({ where: { id: before.id }, data, select: bedSelect })
      : await tx.hospitalBed.create({ data: { ...data, hospitalId: id, categoryId }, select: bedSelect });
    await tx.hospitalBedHistory.create({
      data: {
        hospitalBedId: saved.id,
        previousTotal: before?.total_beds ?? 0,
        previousOccupied: before?.occupied_beds ?? 0,
        previousAvailable: before?.available_beds ?? 0,
        newTotal: totalBeds,
        newOccupied: occupiedBeds,
        newAvailable: availableBeds,
        note: note ?? (before ? null : 'First report'),
        changedById: user.id,
      },
    });
    await recordAudit(
      { actorId: user.id, action: 'BEDS_UPDATED', entityType: 'hospital_bed', entityId: saved.id, details: { hospitalId: id, categoryId, totalBeds, occupiedBeds, availableBeds }, req },
      tx,
    );
    return saved;
  });
  sendSuccess(res, decorateBed(row, new Date(), false));
});

const verifyBody = z.object({ note: z.string().trim().max(255).optional() }).strict();

/** POST /api/hospitals/:id/verify - confirm all bed counts are still accurate. */
hospitalsRouter.post('/:id/verify', authenticate, authorize(...operatorRoles), validateBody(verifyBody), async (req, res) => {
  const user = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const { note } = req.body as z.infer<typeof verifyBody>;
  const count = await prisma.$transaction(async (tx) => {
    await assertOperates(user, id, tx);
    const rows = await tx.hospitalBed.findMany({ where: { hospitalId: id } });
    if (rows.length === 0) throw AppError.badRequest('Report at least one bed category first');
    await tx.hospitalBed.updateMany({ where: { hospitalId: id }, data: { lastUpdatedAt: new Date(), updatedById: user.id } });
    await tx.hospitalBedHistory.createMany({
      data: rows.map((r) => ({
        hospitalBedId: r.id,
        previousTotal: r.totalBeds,
        previousOccupied: r.occupiedBeds,
        previousAvailable: r.availableBeds,
        newTotal: r.totalBeds,
        newOccupied: r.occupiedBeds,
        newAvailable: r.availableBeds,
        note: note ?? 'Verified unchanged',
        changedById: user.id,
      })),
    });
    await recordAudit({ actorId: user.id, action: 'BEDS_VERIFIED', entityType: 'hospital', entityId: id, details: { categories: rows.length }, req }, tx);
    return rows.length;
  });
  sendSuccess(res, { verifiedCategories: count });
});

/** GET /api/hospitals/:id/history */
hospitalsRouter.get('/:id/history', authenticate, authorize(...operatorRoles), async (req, res) => {
  const user = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const { page, pageSize } = parseWith(paginationSchema, req.query);
  await assertOperates(user, id);
  const where: Prisma.HospitalBedHistoryWhereInput = { hospitalBed: { hospitalId: id } };
  const [items, total] = await Promise.all([
    prisma.hospitalBedHistory.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        previousTotal: true,
        previousOccupied: true,
        previousAvailable: true,
        newTotal: true,
        newOccupied: true,
        newAvailable: true,
        note: true,
        createdAt: true,
        hospitalBed: { select: { category: { select: { id: true, name: true } } } },
        changedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.hospitalBedHistory.count({ where }),
  ]);
  sendSuccess(res, items.map(({ hospitalBed, ...h }) => ({ ...h, category: hospitalBed.category })), 200, buildPagination(page, pageSize, total));
});

const registrationSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9/-]{4,64}$/, 'Registration number may contain letters, digits, / and -');

const registerBody = z
  .object({
    ...facilityLocationFields,
    registrationNumber: registrationSchema,
    emergencyPhone: phoneSchema.nullable().optional(),
    hasEmergencyDept: z.boolean().default(true),
  })
  .strict();

/** POST /api/hospitals - register a hospital (PENDING admin approval, location unverified). */
hospitalsRouter.post('/', authenticate, authorize(Role.HOSPITAL_OPERATOR), validateBody(registerBody), async (req, res) => {
  const user = requireUser(req);
  const body = req.body as z.infer<typeof registerBody>;
  const hospital = await prisma.$transaction(async (tx) => {
    const created = await tx.hospital.create({
      data: { ...body, operatorId: user.id, status: ApprovalStatus.PENDING, locationVerified: false, isDemo: false },
      select: { ...publicHospitalSelect, registrationNumber: true },
    });
    await recordAudit({ actorId: user.id, action: 'HOSPITAL_REGISTERED', entityType: 'hospital', entityId: created.id, req }, tx);
    await notifyAdmins(
      { type: NotificationType.APPROVAL_STATUS, title: 'New hospital awaiting approval', message: `${created.name} (${created.city}) was registered by ${user.name} and needs review.`, metadata: { hospitalId: created.id } },
      tx,
    );
    return created;
  });
  sendSuccess(res, hospital, 201);
});

const updateBody = z
  .object({ ...facilityLocationFields, emergencyPhone: phoneSchema.nullable(), hasEmergencyDept: z.boolean() })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update');

/** PUT /api/hospitals/:id - edit profile. */
hospitalsRouter.put('/:id', authenticate, authorize(...operatorRoles), validateBody(updateBody), async (req, res) => {
  const user = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const body = req.body as z.infer<typeof updateBody>;
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await assertOperates(user, id, tx);
    const effects = profileChangeEffects(user, existing, body);
    const hospital = await tx.hospital.update({ where: { id }, data: { ...body, ...effects.data }, select: { ...publicHospitalSelect, registrationNumber: true, rejectionReason: true } });
    await recordAudit({ actorId: user.id, action: effects.resubmit ? 'HOSPITAL_RESUBMITTED' : 'HOSPITAL_UPDATED', entityType: 'hospital', entityId: id, details: { fields: Object.keys(body) }, req }, tx);
    if (effects.resubmit) {
      await notifyAdmins({ type: NotificationType.APPROVAL_STATUS, title: 'Hospital resubmitted', message: `${hospital.name} was updated and resubmitted for approval.`, metadata: { hospitalId: id } }, tx);
    }
    return hospital;
  });
  sendSuccess(res, updated);
});
