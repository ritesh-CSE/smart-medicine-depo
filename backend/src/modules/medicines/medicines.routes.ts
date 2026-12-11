import { Router } from 'express';
import { z } from 'zod';
import { ApprovalStatus, DosageForm, Prisma, Role } from '@prisma/client';
import { authenticate, authorize, optionalAuth, requireUser } from '../../middleware/auth';
import { idParamSchema, paginationSchema, parseWith, queryBoolean, validateBody } from '../../lib/validation';
import { buildPagination, sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { recordAudit } from '../../lib/audit';
import { classifyStock, defaultStockFreshness } from '../inventory/stockStatus';
import { matchScore, medicineTextWhere } from './medicineMatch';

export const medicinesRouter = Router();

export const medicineListSelect = {
  id: true,
  name: true,
  genericName: true,
  brandName: true,
  dosageForm: true,
  strength: true,
  manufacturer: true,
  requiresPrescription: true,
  isRare: true,
  isActive: true,
  category: { select: { id: true, name: true } },
} satisfies Prisma.MedicineSelect;

/** GET /api/medicines/categories */
medicinesRouter.get('/categories', async (_req, res) => {
  const categories = await prisma.medicineCategory.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true, description: true, _count: { select: { medicines: { where: { isActive: true } } } } },
  });
  sendSuccess(
    res,
    categories.map(({ _count, ...category }) => ({ ...category, medicineCount: _count.medicines })),
  );
});

const suggestQuery = z.object({
  q: z.string().trim().min(1, 'Type at least 1 character').max(80),
  limit: z.coerce.number().int().min(1).max(15).default(8),
  rareOnly: queryBoolean.optional(),
});

/** GET /api/medicines/suggest?q= - typeahead suggestions ranked by match quality. */
medicinesRouter.get('/suggest', async (req, res) => {
  const { q, limit, rareOnly } = parseWith(suggestQuery, req.query);
  const candidates = await prisma.medicine.findMany({
    where: { isActive: true, ...(rareOnly ? { isRare: true } : {}), ...medicineTextWhere(q) },
    select: { id: true, name: true, genericName: true, brandName: true, strength: true, dosageForm: true, isRare: true },
    take: 50,
  });
  const ranked = candidates
    .map((m) => ({ ...m, score: matchScore(m, q) }))
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ score: _score, ...m }) => m);
  sendSuccess(res, ranked);
});

const listQuery = paginationSchema.extend({
  q: z.string().trim().max(80).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  isRare: queryBoolean.optional(),
  requiresPrescription: queryBoolean.optional(),
  includeInactive: queryBoolean.optional(),
});

/** GET /api/medicines - catalogue browse. Inactive medicines are visible to admins only. */
medicinesRouter.get('/', optionalAuth, async (req, res) => {
  const { page, pageSize, q, categoryId, isRare, requiresPrescription, includeInactive } = parseWith(listQuery, req.query);
  const showInactive = includeInactive && req.user?.role === Role.ADMIN;
  const where: Prisma.MedicineWhereInput = {
    ...(showInactive ? {} : { isActive: true }),
    ...(categoryId ? { categoryId } : {}),
    ...(isRare !== undefined ? { isRare } : {}),
    ...(requiresPrescription !== undefined ? { requiresPrescription } : {}),
    ...(q ? medicineTextWhere(q) : {}),
  };
  const [items, total] = await Promise.all([
    prisma.medicine.findMany({
      where,
      orderBy: [{ name: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { ...medicineListSelect, description: true },
    }),
    prisma.medicine.count({ where }),
  ]);
  sendSuccess(res, items, 200, buildPagination(page, pageSize, total));
});

/** GET /api/medicines/:id - detail, availability summary and other brands of the same generic. */
medicinesRouter.get('/:id', optionalAuth, async (req, res) => {
  const { id } = parseWith(idParamSchema, req.params);
  const medicine = await prisma.medicine.findUnique({
    where: { id },
    select: { ...medicineListSelect, description: true, createdAt: true, updatedAt: true },
  });
  if (!medicine || (!medicine.isActive && req.user?.role !== Role.ADMIN)) throw AppError.notFound('Medicine not found');

  const now = new Date();
  const config = defaultStockFreshness();
  const [inventory, sameGeneric] = await Promise.all([
    prisma.pharmacyInventory.findMany({
      where: { medicineId: id, pharmacy: { status: ApprovalStatus.APPROVED } },
      select: { quantity: true, lowStockThreshold: true, isAvailable: true, lastVerifiedAt: true, expiryDate: true, price: true },
    }),
    prisma.medicine.findMany({
      where: { genericName: medicine.genericName, id: { not: id }, isActive: true },
      select: medicineListSelect,
      orderBy: { name: 'asc' },
    }),
  ]);

  const counts = { IN_STOCK: 0, LOW_STOCK: 0, OUT_OF_STOCK: 0, UNVERIFIED_STALE: 0 };
  const confirmedPrices: number[] = [];
  let lastVerifiedAt: Date | null = null;
  for (const row of inventory) {
    const { status } = classifyStock(row, now, config);
    counts[status] += 1;
    if (status === 'IN_STOCK' || status === 'LOW_STOCK') confirmedPrices.push(Number(row.price));
    if (!lastVerifiedAt || row.lastVerifiedAt > lastVerifiedAt) lastVerifiedAt = row.lastVerifiedAt;
  }

  sendSuccess(res, {
    ...medicine,
    availability: {
      pharmaciesListing: inventory.length,
      ...counts,
      // Price range only from confirmed (fresh or ageing, available) stock.
      priceRange: confirmedPrices.length ? { min: Math.min(...confirmedPrices), max: Math.max(...confirmedPrices) } : null,
      lastVerifiedAt,
    },
    sameGeneric,
    sameGenericNotice:
      'These products share the same generic name. They are listed for information only and are not a substitution recommendation. ' +
      'Only a qualified healthcare professional can decide whether one product may replace another.',
  });
});

// ── Admin catalogue management ──

const medicineBody = z
  .object({
    name: z.string().trim().min(2).max(160),
    genericName: z.string().trim().min(2).max(160),
    brandName: z.string().trim().min(1).max(120),
    categoryId: z.number().int().positive(),
    dosageForm: z.nativeEnum(DosageForm),
    strength: z.string().trim().min(1).max(60),
    manufacturer: z.string().trim().min(2).max(120),
    requiresPrescription: z.boolean(),
    isRare: z.boolean().default(false),
    description: z.string().trim().max(2000).nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .strict();

async function assertCategory(categoryId: number | undefined) {
  if (categoryId === undefined) return;
  const exists = await prisma.medicineCategory.count({ where: { id: categoryId } });
  if (!exists) throw AppError.badRequest('Unknown medicine category', [{ path: 'categoryId', message: 'Unknown category' }]);
}

medicinesRouter.post('/', authenticate, authorize(Role.ADMIN), validateBody(medicineBody), async (req, res) => {
  const admin = requireUser(req);
  const body = req.body as z.infer<typeof medicineBody>;
  await assertCategory(body.categoryId);
  const created = await prisma.$transaction(async (tx) => {
    const medicine = await tx.medicine.create({ data: body, select: { ...medicineListSelect, description: true } });
    await recordAudit({ actorId: admin.id, action: 'MEDICINE_CREATED', entityType: 'medicine', entityId: medicine.id, details: { name: medicine.name }, req }, tx);
    return medicine;
  });
  sendSuccess(res, created, 201);
});

const medicineUpdateBody = medicineBody.partial().strict().refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update');

medicinesRouter.put('/:id', authenticate, authorize(Role.ADMIN), validateBody(medicineUpdateBody), async (req, res) => {
  const admin = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const body = req.body as z.infer<typeof medicineUpdateBody>;
  await assertCategory(body.categoryId);
  const updated = await prisma.$transaction(async (tx) => {
    const medicine = await tx.medicine.update({ where: { id }, data: body, select: { ...medicineListSelect, description: true } });
    await recordAudit(
      { actorId: admin.id, action: 'MEDICINE_UPDATED', entityType: 'medicine', entityId: id, details: { fields: Object.keys(body) }, req },
      tx,
    );
    return medicine;
  });
  sendSuccess(res, updated);
});
