import { Router } from 'express';
import { z } from 'zod';
import { ApprovalStatus, BloodGroup, NotificationType, Prisma, Role } from '@prisma/client';
import { authenticate, authorize, optionalAuth, requireUser } from '../../middleware/auth';
import { idParamSchema, paginationSchema, parseWith, queryBoolean, validateBody } from '../../lib/validation';
import { buildPagination, sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { recordAudit } from '../../lib/audit';
import { distanceKm, type Coordinates } from '../../lib/geo';
import { notify, notifyAdmins } from '../notifications/notify';
import { facilityLocationFields, licenseNumberSchema } from '../facilities/facility.schemas';
import { BLOOD_DISCLAIMER, BLOOD_GROUP_NOTICE, BLOOD_GROUPS, bloodConfig, bloodStatusRank, classifyBlood, type BloodStatus } from './availability';
import { profileChangeEffects } from './facilityHelpers';

/** Public blood search: mounted at /api/blood. */
export const bloodSearchRouter = Router();
/** Blood bank profiles and operator inventory: mounted at /api/blood-banks (after the /mine router). */
export const bloodBanksRouter = Router();

const operatorRoles = [Role.BLOOD_BANK_OPERATOR, Role.HOSPITAL_OPERATOR, Role.ADMIN] as const;

export const publicBloodBankSelect = {
  id: true,
  name: true,
  address: true,
  city: true,
  state: true,
  pincode: true,
  latitude: true,
  longitude: true,
  phone: true,
  email: true,
  is24x7: true,
  status: true,
  isDemo: true,
  locationVerified: true,
  hospital: { select: { id: true, name: true } },
} satisfies Prisma.BloodBankSelect;

const searchQuery = z
  .object({
    bloodGroup: z.nativeEnum(BloodGroup),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce.number().positive().max(200).optional(),
    availableOnly: queryBoolean.optional(),
    sort: z.enum(['relevance', 'distance', 'units', 'freshness']).default('relevance'),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), { message: 'Provide both lat and lng', path: ['lat'] })
  .refine((v) => (v.radiusKm === undefined && v.sort !== 'distance') || v.lat !== undefined, {
    message: 'Distance filtering and sorting need your location (lat and lng)',
    path: ['lat'],
  });

/**
 * GET /api/blood/search?bloodGroup= - approved blood banks reporting the exact group requested.
 * Only aggregate unit counts reported by the facility are stored; there is no donor data anywhere in the system.
 */
bloodSearchRouter.get('/search', async (req, res) => {
  const q = parseWith(searchQuery, req.query);
  const now = new Date();
  const config = bloodConfig();
  const origin: Coordinates | null = q.lat !== undefined && q.lng !== undefined ? { latitude: q.lat, longitude: q.lng } : null;

  const rows = await prisma.bloodInventory.findMany({
    where: { bloodGroup: q.bloodGroup, bloodBank: { status: ApprovalStatus.APPROVED } },
    select: { id: true, bloodGroup: true, units: true, lastVerifiedAt: true, bloodBank: { select: publicBloodBankSelect } },
  });

  const counts: Record<BloodStatus, number> = { AVAILABLE: 0, LOW: 0, NONE: 0, UNVERIFIED_STALE: 0 };
  const results = rows
    .map((row) => {
      const status = classifyBlood(row.units, row.lastVerifiedAt, now, config);
      return {
        inventoryId: row.id,
        bloodGroup: row.bloodGroup,
        status,
        units: status === 'UNVERIFIED_STALE' ? null : row.units,
        unitsConfirmed: status !== 'UNVERIFIED_STALE',
        lastVerifiedAt: row.lastVerifiedAt,
        bloodBank: row.bloodBank,
        distanceKm: distanceKm(origin, row.bloodBank),
      };
    })
    .filter((r) => q.radiusKm === undefined || (r.distanceKm !== null && r.distanceKm <= q.radiusKm));
  for (const r of results) counts[r.status] += 1;

  const filtered = results.filter((r) => !q.availableOnly || r.status === 'AVAILABLE' || r.status === 'LOW');
  const dist = (a: (typeof filtered)[number], b: (typeof filtered)[number]) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
  const fresh = (a: (typeof filtered)[number], b: (typeof filtered)[number]) => b.lastVerifiedAt.getTime() - a.lastVerifiedAt.getTime();
  filtered.sort((a, b) => {
    switch (q.sort) {
      case 'distance':
        return dist(a, b) || bloodStatusRank[a.status] - bloodStatusRank[b.status];
      case 'units':
        return (b.units ?? -1) - (a.units ?? -1);
      case 'freshness':
        return fresh(a, b);
      default:
        return bloodStatusRank[a.status] - bloodStatusRank[b.status] || dist(a, b) || fresh(a, b);
    }
  });

  sendSuccess(res, filtered, 200, {
    total: filtered.length,
    counts,
    config,
    generatedAt: now.toISOString(),
    disclaimer: BLOOD_DISCLAIMER,
    groupNotice: BLOOD_GROUP_NOTICE,
  });
});

const inventorySelect = {
  id: true,
  bloodGroup: true,
  units: true,
  lastVerifiedAt: true,
  updatedBy: { select: { id: true, name: true } },
} satisfies Prisma.BloodInventorySelect;

function decorateInventory(rows: Prisma.BloodInventoryGetPayload<{ select: typeof inventorySelect }>[], now: Date, hideStale: boolean) {
  const config = bloodConfig();
  const byGroup = new Map(rows.map((r) => [r.bloodGroup, r]));
  // Always return all eight groups; groups never reported are explicit, not zero.
  return BLOOD_GROUPS.map((group) => {
    const row = byGroup.get(group);
    if (!row) return { bloodGroup: group, reported: false as const, status: null, units: null, lastVerifiedAt: null };
    const status = classifyBlood(row.units, row.lastVerifiedAt, now, config);
    return {
      bloodGroup: group,
      reported: true as const,
      id: row.id,
      status,
      units: hideStale && status === 'UNVERIFIED_STALE' ? null : row.units,
      lastVerifiedAt: row.lastVerifiedAt,
      ...(hideStale ? {} : { updatedBy: row.updatedBy }),
    };
  });
}

/** Loads a blood bank the caller operates (or any, for admins). 404 otherwise so ids are not leaked. */
async function assertOperates(user: { id: number; role: Role }, bloodBankId: number, tx: Prisma.TransactionClient = prisma) {
  const bank = await tx.bloodBank.findUnique({ where: { id: bloodBankId }, select: { id: true, name: true, operatorId: true, status: true, latitude: true, longitude: true } });
  if (!bank || (user.role !== Role.ADMIN && bank.operatorId !== user.id)) throw AppError.notFound('Blood bank not found');
  return bank;
}

/** GET /api/blood-banks/:id - public profile with all eight groups. Unapproved banks only for their operator/admin. */
bloodBanksRouter.get('/:id', optionalAuth, async (req, res) => {
  const { id } = parseWith(idParamSchema, req.params);
  const bank = await prisma.bloodBank.findUnique({ where: { id }, select: { ...publicBloodBankSelect, operatorId: true, inventory: { select: inventorySelect } } });
  const privileged = Boolean(req.user && (req.user.role === Role.ADMIN || req.user.id === bank?.operatorId));
  if (!bank || (bank.status !== ApprovalStatus.APPROVED && !privileged)) throw AppError.notFound('Blood bank not found');
  const { operatorId: _op, inventory, ...profile } = bank;
  sendSuccess(res, {
    ...profile,
    canManage: privileged,
    inventory: decorateInventory(inventory, new Date(), !privileged),
    config: bloodConfig(),
    disclaimer: BLOOD_DISCLAIMER,
  });
});

const unitsBody = z.object({ units: z.number().int().min(0).max(100_000), note: z.string().trim().max(255).optional() }).strict();
const groupParams = idParamSchema.extend({ bloodGroup: z.nativeEnum(BloodGroup) });

/**
 * PUT /api/blood-banks/:id/inventory/:bloodGroup - set reported units for one group.
 * Locks the row so concurrent updates record the true previous value; creates the row on first report.
 */
bloodBanksRouter.put('/:id/inventory/:bloodGroup', authenticate, authorize(...operatorRoles), validateBody(unitsBody), async (req, res) => {
  const user = requireUser(req);
  const { id, bloodGroup } = parseWith(groupParams, req.params);
  const { units, note } = req.body as z.infer<typeof unitsBody>;

  const result = await prisma.$transaction(async (tx) => {
    const bank = await assertOperates(user, id, tx);
    const now = new Date();
    const locked = await tx.$queryRaw<{ id: number; units: number; last_verified_at: Date }[]>`
      SELECT id, units, last_verified_at FROM blood_inventory WHERE blood_bank_id = ${id} AND blood_group = ${bloodGroup} FOR UPDATE`;
    const before = locked[0];
    const row = before
      ? await tx.bloodInventory.update({ where: { id: before.id }, data: { units, lastVerifiedAt: now, updatedById: user.id }, select: inventorySelect })
      : await tx.bloodInventory.create({ data: { bloodBankId: id, bloodGroup, units, lastVerifiedAt: now, updatedById: user.id }, select: inventorySelect });
    await tx.bloodInventoryHistory.create({
      data: { bloodInventoryId: row.id, previousUnits: before?.units ?? 0, newUnits: units, note: note ?? (before ? null : 'First report'), changedById: user.id },
    });
    await recordAudit(
      { actorId: user.id, action: 'BLOOD_UNITS_UPDATED', entityType: 'blood_inventory', entityId: row.id, details: { bloodBankId: id, bloodGroup, from: before?.units ?? null, to: units }, req },
      tx,
    );

    const config = bloodConfig();
    const prevStatus = before ? classifyBlood(before.units, before.last_verified_at, now, config) : null;
    const newStatus = classifyBlood(units, now, now, config);
    if ((newStatus === 'LOW' || newStatus === 'NONE') && newStatus !== prevStatus) {
      await notify(
        [
          {
            userId: bank.operatorId,
            type: NotificationType.RESTOCK_NEEDED,
            title: `${bloodGroup.replace('_POS', '+').replace('_NEG', '-')} blood ${newStatus === 'NONE' ? 'exhausted' : 'running low'}`,
            message: `${bank.name} now reports ${units} unit(s) of ${bloodGroup.replace('_POS', '+').replace('_NEG', '-')} (low threshold ${config.lowUnits}).`,
            link: `/operator/blood?bank=${id}`,
            metadata: { bloodBankId: id, bloodGroup },
          },
        ],
        tx,
      );
    }
    return { row, status: newStatus, previousUnits: before?.units ?? null };
  });
  sendSuccess(res, { ...result.row, status: result.status, previousUnits: result.previousUnits });
});

const verifyBody = z.object({ note: z.string().trim().max(255).optional() }).strict();

/** POST /api/blood-banks/:id/verify - confirm every reported group is still accurate. */
bloodBanksRouter.post('/:id/verify', authenticate, authorize(...operatorRoles), validateBody(verifyBody), async (req, res) => {
  const user = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const { note } = req.body as z.infer<typeof verifyBody>;
  const count = await prisma.$transaction(async (tx) => {
    await assertOperates(user, id, tx);
    const rows = await tx.bloodInventory.findMany({ where: { bloodBankId: id }, select: { id: true, units: true } });
    if (rows.length === 0) throw AppError.badRequest('Report units for at least one blood group first');
    const now = new Date();
    await tx.bloodInventory.updateMany({ where: { bloodBankId: id }, data: { lastVerifiedAt: now, updatedById: user.id } });
    await tx.bloodInventoryHistory.createMany({
      data: rows.map((r) => ({ bloodInventoryId: r.id, previousUnits: r.units, newUnits: r.units, note: note ?? 'Verified unchanged', changedById: user.id })),
    });
    await recordAudit({ actorId: user.id, action: 'BLOOD_INVENTORY_VERIFIED', entityType: 'blood_bank', entityId: id, details: { groups: rows.length }, req }, tx);
    return rows.length;
  });
  sendSuccess(res, { verifiedGroups: count });
});

const historyQuery = paginationSchema.extend({ bloodGroup: z.nativeEnum(BloodGroup).optional() });

/** GET /api/blood-banks/:id/history - change log (operator/admin). */
bloodBanksRouter.get('/:id/history', authenticate, authorize(...operatorRoles), async (req, res) => {
  const user = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const { page, pageSize, bloodGroup } = parseWith(historyQuery, req.query);
  await assertOperates(user, id);
  const where: Prisma.BloodInventoryHistoryWhereInput = { bloodInventory: { bloodBankId: id, ...(bloodGroup ? { bloodGroup } : {}) } };
  const [items, total] = await Promise.all([
    prisma.bloodInventoryHistory.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, previousUnits: true, newUnits: true, note: true, createdAt: true, bloodInventory: { select: { bloodGroup: true } }, changedBy: { select: { id: true, name: true } } },
    }),
    prisma.bloodInventoryHistory.count({ where }),
  ]);
  sendSuccess(
    res,
    items.map(({ bloodInventory, ...h }) => ({ ...h, bloodGroup: bloodInventory.bloodGroup })),
    200,
    buildPagination(page, pageSize, total),
  );
});

const registerBody = z
  .object({
    ...facilityLocationFields,
    licenseNumber: licenseNumberSchema,
    is24x7: z.boolean().default(false),
    hospitalId: z.number().int().positive().nullable().optional(),
  })
  .strict();

/** POST /api/blood-banks - register a blood bank (PENDING admin approval, location unverified). */
bloodBanksRouter.post('/', authenticate, authorize(Role.BLOOD_BANK_OPERATOR, Role.HOSPITAL_OPERATOR), validateBody(registerBody), async (req, res) => {
  const user = requireUser(req);
  const body = req.body as z.infer<typeof registerBody>;
  if (body.hospitalId) {
    const hospital = await prisma.hospital.findUnique({ where: { id: body.hospitalId }, select: { operatorId: true } });
    if (!hospital || hospital.operatorId !== user.id) {
      throw AppError.badRequest('You can only link a blood bank to a hospital you operate', [{ path: 'hospitalId', message: 'Choose one of your hospitals' }]);
    }
  }
  const bank = await prisma.$transaction(async (tx) => {
    const created = await tx.bloodBank.create({
      data: { ...body, operatorId: user.id, status: ApprovalStatus.PENDING, locationVerified: false, isDemo: false },
      select: { ...publicBloodBankSelect, licenseNumber: true },
    });
    await recordAudit({ actorId: user.id, action: 'BLOOD_BANK_REGISTERED', entityType: 'blood_bank', entityId: created.id, req }, tx);
    await notifyAdmins(
      { type: NotificationType.APPROVAL_STATUS, title: 'New blood bank awaiting approval', message: `${created.name} (${created.city}) was registered by ${user.name} and needs review.`, metadata: { bloodBankId: created.id } },
      tx,
    );
    return created;
  });
  sendSuccess(res, bank, 201);
});

const updateBody = z
  .object({ ...facilityLocationFields, is24x7: z.boolean() })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update');

/** PUT /api/blood-banks/:id - edit profile. Coordinates change clears verification; editing a rejected bank resubmits it. */
bloodBanksRouter.put('/:id', authenticate, authorize(...operatorRoles), validateBody(updateBody), async (req, res) => {
  const user = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const body = req.body as z.infer<typeof updateBody>;
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await assertOperates(user, id, tx);
    const effects = profileChangeEffects(user, existing, body);
    const bank = await tx.bloodBank.update({ where: { id }, data: { ...body, ...effects.data }, select: { ...publicBloodBankSelect, licenseNumber: true, rejectionReason: true } });
    await recordAudit({ actorId: user.id, action: effects.resubmit ? 'BLOOD_BANK_RESUBMITTED' : 'BLOOD_BANK_UPDATED', entityType: 'blood_bank', entityId: id, details: { fields: Object.keys(body) }, req }, tx);
    if (effects.resubmit) {
      await notifyAdmins({ type: NotificationType.APPROVAL_STATUS, title: 'Blood bank resubmitted', message: `${bank.name} was updated and resubmitted for approval.`, metadata: { bloodBankId: id } }, tx);
    }
    return bank;
  });
  sendSuccess(res, updated);
});
