import { Router } from 'express';
import { z } from 'zod';
import { ApprovalStatus, NotificationType, Prisma, Role } from '@prisma/client';
import { authenticate, authorize, optionalAuth, requireUser } from '../../middleware/auth';
import { idParamSchema, paginationSchema, parseWith, validateBody } from '../../lib/validation';
import { buildPagination, sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { recordAudit } from '../../lib/audit';
import { distanceKm } from '../../lib/geo';
import { facilityLocationFields, licenseNumberSchema, optionalLatLngQuery } from '../facilities/facility.schemas';
import { classifyStock, defaultStockFreshness } from '../inventory/stockStatus';
import { notifyAdmins } from '../notifications/notify';

export const pharmaciesRouter = Router();

export const publicPharmacySelect = {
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
  openingHours: true,
  is24x7: true,
  status: true,
  isDemo: true,
  locationVerified: true,
} satisfies Prisma.PharmacySelect;

const listQuery = paginationSchema.extend({
  q: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
});

/** GET /api/pharmacies - approved pharmacies only. */
pharmaciesRouter.get('/', async (req, res) => {
  const { page, pageSize, q, city } = parseWith(listQuery, req.query);
  const origin = parseWith(optionalLatLngQuery, req.query);
  const where: Prisma.PharmacyWhereInput = {
    status: ApprovalStatus.APPROVED,
    ...(city ? { city: { contains: city } } : {}),
    ...(q ? { OR: [{ name: { contains: q } }, { address: { contains: q } }] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.pharmacy.findMany({ where, orderBy: { name: 'asc' }, skip: (page - 1) * pageSize, take: pageSize, select: publicPharmacySelect }),
    prisma.pharmacy.count({ where }),
  ]);
  const from = origin.lat !== undefined && origin.lng !== undefined ? { latitude: origin.lat, longitude: origin.lng } : null;
  sendSuccess(
    res,
    items.map((p) => ({ ...p, distanceKm: distanceKm(from, p) })),
    200,
    buildPagination(page, pageSize, total),
  );
});

/**
 * GET /api/pharmacies/:id - public profile with the medicines it lists.
 * Non-approved pharmacies are visible only to their owner and admins.
 */
pharmaciesRouter.get('/:id', optionalAuth, async (req, res) => {
  const { id } = parseWith(idParamSchema, req.params);
  const pharmacy = await prisma.pharmacy.findUnique({ where: { id }, select: { ...publicPharmacySelect, ownerId: true } });
  const canSeeUnapproved = req.user && (req.user.role === Role.ADMIN || req.user.id === pharmacy?.ownerId);
  if (!pharmacy || (pharmacy.status !== ApprovalStatus.APPROVED && !canSeeUnapproved)) {
    throw AppError.notFound('Pharmacy not found');
  }

  const now = new Date();
  const config = defaultStockFreshness();
  const [inventory, favorite] = await Promise.all([
    prisma.pharmacyInventory.findMany({
      where: { pharmacyId: id, medicine: { isActive: true } },
      orderBy: { medicine: { name: 'asc' } },
      select: {
        id: true,
        quantity: true,
        price: true,
        isAvailable: true,
        lowStockThreshold: true,
        lastVerifiedAt: true,
        expiryDate: true,
        medicine: { select: { id: true, name: true, genericName: true, strength: true, dosageForm: true, isRare: true, requiresPrescription: true } },
      },
    }),
    req.user ? prisma.favorite.findUnique({ where: { userId_pharmacyId: { userId: req.user.id, pharmacyId: id } } }) : null,
  ]);

  const { ownerId: _ownerId, ...publicFields } = pharmacy;
  sendSuccess(res, {
    ...publicFields,
    isFavorite: Boolean(favorite),
    freshness: config,
    inventory: inventory.map((item) => {
      const stock = classifyStock(item, now, config);
      const { lowStockThreshold: _threshold, ...row } = item;
      return {
        ...row,
        price: Number(row.price),
        ...stock,
        // Quantities are only confirmed for non-stale rows.
        quantityConfirmed: stock.status !== 'UNVERIFIED_STALE',
      };
    }),
  });
});

const createBody = z.object({
  ...facilityLocationFields,
  licenseNumber: licenseNumberSchema,
  openingHours: z.string().trim().max(120).nullable().optional(),
  is24x7: z.boolean().default(false),
}).strict();

/** POST /api/pharmacies - pharmacy owners register a pharmacy; it starts PENDING admin approval. */
pharmaciesRouter.post('/', authenticate, authorize(Role.PHARMACY_OWNER), validateBody(createBody), async (req, res) => {
  const owner = requireUser(req);
  const body = req.body as z.infer<typeof createBody>;
  const pharmacy = await prisma.$transaction(async (tx) => {
    const created = await tx.pharmacy.create({
      data: { ...body, ownerId: owner.id, status: ApprovalStatus.PENDING, locationVerified: false, isDemo: false },
      select: { ...publicPharmacySelect, licenseNumber: true, createdAt: true },
    });
    await recordAudit({ actorId: owner.id, action: 'PHARMACY_REGISTERED', entityType: 'pharmacy', entityId: created.id, req }, tx);
    await notifyAdmins(
      {
        type: NotificationType.APPROVAL_STATUS,
        title: 'New pharmacy awaiting approval',
        message: `${created.name} (${created.city}) was registered by ${owner.name} and needs review.`,
        metadata: { pharmacyId: created.id },
      },
      tx,
    );
    return created;
  });
  sendSuccess(res, pharmacy, 201);
});

const updateBody = z
  .object({
    ...facilityLocationFields,
    openingHours: z.string().trim().max(120).nullable(),
    is24x7: z.boolean(),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update');

/**
 * PUT /api/pharmacies/:id - owner (or admin) updates the profile.
 * Changing coordinates clears location_verified. Editing a REJECTED pharmacy resubmits it for review.
 */
pharmaciesRouter.put('/:id', authenticate, authorize(Role.PHARMACY_OWNER, Role.ADMIN), validateBody(updateBody), async (req, res) => {
  const user = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const body = req.body as z.infer<typeof updateBody>;

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.pharmacy.findUnique({ where: { id }, select: { ownerId: true, status: true, latitude: true, longitude: true, name: true } });
    if (!existing || (user.role !== Role.ADMIN && existing.ownerId !== user.id)) throw AppError.notFound('Pharmacy not found');

    const coordinatesChanged =
      (body.latitude !== undefined && body.latitude !== existing.latitude) ||
      (body.longitude !== undefined && body.longitude !== existing.longitude);
    const resubmit = existing.status === ApprovalStatus.REJECTED && user.role !== Role.ADMIN;

    const pharmacy = await tx.pharmacy.update({
      where: { id },
      data: {
        ...body,
        ...(coordinatesChanged ? { locationVerified: false } : {}),
        ...(resubmit ? { status: ApprovalStatus.PENDING, rejectionReason: null } : {}),
      },
      select: { ...publicPharmacySelect, licenseNumber: true, rejectionReason: true },
    });
    await recordAudit(
      { actorId: user.id, action: resubmit ? 'PHARMACY_RESUBMITTED' : 'PHARMACY_UPDATED', entityType: 'pharmacy', entityId: id, details: { fields: Object.keys(body) }, req },
      tx,
    );
    if (resubmit) {
      await notifyAdmins(
        { type: NotificationType.APPROVAL_STATUS, title: 'Pharmacy resubmitted', message: `${pharmacy.name} was updated and resubmitted for approval.`, metadata: { pharmacyId: id } },
        tx,
      );
    }
    return pharmacy;
  });
  sendSuccess(res, updated);
});
