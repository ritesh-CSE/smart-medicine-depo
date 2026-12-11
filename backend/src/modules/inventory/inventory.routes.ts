import { Router, type Request } from 'express';
import { z } from 'zod';
import { InventoryChangeType, NotificationType, Prisma, Role } from '@prisma/client';
import { authenticate, authorize, optionalAuth, requireUser } from '../../middleware/auth';
import { idParamSchema, paginationSchema, parseWith, validateBody } from '../../lib/validation';
import { buildPagination, sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { recordAudit } from '../../lib/audit';
import { notify, type NewNotification } from '../notifications/notify';
import { classifyStock, defaultStockFreshness, summariseStock, type StockStatus } from './stockStatus';
import { searchInventory, searchQuerySchema } from './inventory.search';

export const inventoryRouter = Router();

const DAY_MS = 24 * 60 * 60 * 1000;

/** GET /api/inventory/search - public medicine availability search. */
inventoryRouter.get('/search', optionalAuth, async (req, res) => {
  const query = parseWith(searchQuerySchema, req.query);
  const result = await searchInventory(query, req.user?.id ?? null);
  sendSuccess(res, result.items, 200, result.meta);
});

// ── Owner-side management ──

const managerRoles = [Role.PHARMACY_OWNER, Role.ADMIN] as const;

/** Loads a pharmacy the caller may manage (its owner, or an admin). 404 otherwise, so ids are not leaked. */
async function assertManagesPharmacy(req: Request, pharmacyId: number, tx: Prisma.TransactionClient = prisma) {
  const user = requireUser(req);
  const pharmacy = await tx.pharmacy.findUnique({ where: { id: pharmacyId }, select: { id: true, name: true, ownerId: true, status: true } });
  if (!pharmacy || (user.role !== Role.ADMIN && pharmacy.ownerId !== user.id)) throw AppError.notFound('Pharmacy not found');
  return pharmacy;
}

const inventorySelect = {
  id: true,
  pharmacyId: true,
  quantity: true,
  price: true,
  batchNumber: true,
  expiryDate: true,
  isAvailable: true,
  lowStockThreshold: true,
  lastVerifiedAt: true,
  updatedAt: true,
  updatedBy: { select: { id: true, name: true } },
  medicine: {
    select: { id: true, name: true, genericName: true, brandName: true, strength: true, dosageForm: true, isRare: true, category: { select: { id: true, name: true } } },
  },
} satisfies Prisma.PharmacyInventorySelect;

type InventoryRow = Prisma.PharmacyInventoryGetPayload<{ select: typeof inventorySelect }>;

function decorate(row: InventoryRow, now = new Date()) {
  return { ...row, price: Number(row.price), ...classifyStock(row, now) };
}

const pharmacyQuery = z.object({ pharmacyId: z.coerce.number().int().positive() });

/** GET /api/inventory/mine?pharmacyId= - full inventory of one of the caller's pharmacies. */
inventoryRouter.get('/mine', authenticate, authorize(...managerRoles), async (req, res) => {
  const { pharmacyId } = parseWith(pharmacyQuery, req.query);
  await assertManagesPharmacy(req, pharmacyId);
  const now = new Date();
  const rows = await prisma.pharmacyInventory.findMany({ where: { pharmacyId }, orderBy: { medicine: { name: 'asc' } }, select: inventorySelect });
  const decorated = rows.map((row) => decorate(row, now));
  sendSuccess(res, decorated, 200, { summary: summariseStock(rows, now), freshness: defaultStockFreshness() });
});

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .transform((value) => new Date(`${value}T00:00:00.000Z`))
  .refine((date) => !Number.isNaN(date.getTime()), 'Invalid date');

const stockFields = {
  quantity: z.number().int().min(0).max(1_000_000),
  price: z.number().min(0).max(1_000_000).multipleOf(0.01, 'At most 2 decimal places'),
  batchNumber: z.string().trim().min(1).max(40).nullable(),
  expiryDate: isoDate.nullable(),
  isAvailable: z.boolean(),
  lowStockThreshold: z.number().int().min(0).max(100_000),
};

const createBody = z
  .object({
    pharmacyId: z.number().int().positive(),
    medicineId: z.number().int().positive(),
    ...stockFields,
    batchNumber: stockFields.batchNumber.optional(),
    expiryDate: stockFields.expiryDate.optional(),
    isAvailable: stockFields.isAvailable.default(true),
    lowStockThreshold: stockFields.lowStockThreshold.default(10),
  })
  .strict();

/** POST /api/inventory - list a medicine at a pharmacy. History and audit rows are written in the same transaction. */
inventoryRouter.post('/', authenticate, authorize(...managerRoles), validateBody(createBody), async (req, res) => {
  const user = requireUser(req);
  const body = req.body as z.infer<typeof createBody>;
  const medicine = await prisma.medicine.findUnique({ where: { id: body.medicineId }, select: { isActive: true, name: true } });
  if (!medicine || !medicine.isActive) {
    throw AppError.badRequest('Unknown or inactive medicine', [{ path: 'medicineId', message: 'Choose a medicine from the catalogue' }]);
  }

  const created = await prisma.$transaction(async (tx) => {
    await assertManagesPharmacy(req, body.pharmacyId, tx);
    const row = await tx.pharmacyInventory.create({
      data: { ...body, lastVerifiedAt: new Date(), updatedById: user.id },
      select: inventorySelect,
    });
    await tx.inventoryHistory.create({
      data: {
        inventoryId: row.id,
        pharmacyId: body.pharmacyId,
        medicineId: body.medicineId,
        changeType: InventoryChangeType.CREATED,
        newQuantity: body.quantity,
        newPrice: body.price,
        changedById: user.id,
      },
    });
    await recordAudit(
      { actorId: user.id, action: 'INVENTORY_CREATED', entityType: 'pharmacy_inventory', entityId: row.id, details: { pharmacyId: body.pharmacyId, medicineId: body.medicineId, quantity: body.quantity }, req },
      tx,
    );
    return row;
  });
  sendSuccess(res, decorate(created), 201);
});

const updateBody = z
  .object({ ...stockFields, note: z.string().trim().max(255).optional() })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).some((key) => key !== 'note'), 'Provide at least one field to update');

type UpdateInput = z.infer<typeof updateBody>;

/** Picks the most meaningful change type for the history log. */
export function deriveChangeType(
  before: { quantity: number; price: number; isAvailable: boolean; batchNumber: string | null; expiryDate: Date | null },
  input: UpdateInput,
): InventoryChangeType {
  if (input.isAvailable !== undefined && input.isAvailable !== before.isAvailable) {
    return input.isAvailable ? InventoryChangeType.MARKED_AVAILABLE : InventoryChangeType.MARKED_UNAVAILABLE;
  }
  if (input.quantity !== undefined && input.quantity !== before.quantity) {
    return input.quantity > before.quantity ? InventoryChangeType.RESTOCK : InventoryChangeType.QUANTITY_ADJUSTMENT;
  }
  if (input.price !== undefined && input.price !== before.price) return InventoryChangeType.PRICE_CHANGE;
  const expiryChanged = input.expiryDate !== undefined && (input.expiryDate?.getTime() ?? null) !== (before.expiryDate?.getTime() ?? null);
  if ((input.batchNumber !== undefined && input.batchNumber !== before.batchNumber) || expiryChanged) {
    return InventoryChangeType.BATCH_UPDATE;
  }
  // Saving with nothing changed still confirms the figures.
  return InventoryChangeType.VERIFIED;
}

const isAvailableStatus = (status: StockStatus) => status === 'IN_STOCK' || status === 'LOW_STOCK';

/**
 * PUT /api/inventory/:id - update stock. The row is locked (SELECT ... FOR UPDATE) so concurrent
 * edits are serialised and the history row always records the true previous quantity.
 */
inventoryRouter.put('/:id', authenticate, authorize(...managerRoles), validateBody(updateBody), async (req, res) => {
  const user = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const { note, ...changes } = req.body as UpdateInput;

  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM pharmacy_inventory WHERE id = ${id} FOR UPDATE`;
    if (locked.length === 0) throw AppError.notFound('Inventory item not found');
    const before = await tx.pharmacyInventory.findUniqueOrThrow({ where: { id }, select: { ...inventorySelect, pharmacy: { select: { id: true, name: true, ownerId: true } } } });
    if (user.role !== Role.ADMIN && before.pharmacy.ownerId !== user.id) throw AppError.notFound('Inventory item not found');

    const now = new Date();
    const beforeStatus = classifyStock(before, now).status;
    const previousPrice = Number(before.price);
    const changeType = deriveChangeType({ ...before, price: previousPrice }, changes);

    const after = await tx.pharmacyInventory.update({
      where: { id },
      data: { ...changes, lastVerifiedAt: now, updatedById: user.id },
      select: inventorySelect,
    });
    const afterStatus = classifyStock(after, now).status;

    await tx.inventoryHistory.create({
      data: {
        inventoryId: id,
        pharmacyId: before.pharmacyId,
        medicineId: before.medicine.id,
        changeType,
        previousQuantity: before.quantity,
        newQuantity: after.quantity,
        previousPrice,
        newPrice: after.price,
        note: note ?? null,
        changedById: user.id,
      },
    });
    await recordAudit(
      { actorId: user.id, action: 'INVENTORY_UPDATED', entityType: 'pharmacy_inventory', entityId: id, details: { changeType, fields: Object.keys(changes), from: beforeStatus, to: afterStatus }, req },
      tx,
    );

    const notifications: NewNotification[] = [];
    const link = `/pharmacies/${before.pharmacyId}`;
    if ((afterStatus === 'LOW_STOCK' || afterStatus === 'OUT_OF_STOCK') && afterStatus !== beforeStatus) {
      notifications.push({
        userId: before.pharmacy.ownerId,
        type: NotificationType.RESTOCK_NEEDED,
        title: afterStatus === 'OUT_OF_STOCK' ? `${after.medicine.name} is out of stock` : `${after.medicine.name} is running low`,
        message: `${before.pharmacy.name} now has ${after.quantity} unit(s) of ${after.medicine.name} (low-stock threshold ${after.lowStockThreshold}).`,
        link: '/owner/inventory',
        metadata: { inventoryId: id, pharmacyId: before.pharmacyId },
      });
    }
    if (isAvailableStatus(afterStatus) && !isAvailableStatus(beforeStatus)) {
      // Users who saved this pharmacy learn that a medicine is reported available again.
      const followers = await tx.favorite.findMany({ where: { pharmacyId: before.pharmacyId }, select: { userId: true } });
      for (const follower of followers) {
        notifications.push({
          userId: follower.userId,
          type: NotificationType.AVAILABILITY_CHANGED,
          title: `${after.medicine.name} reported available`,
          message: `${before.pharmacy.name} reports ${after.medicine.name} in stock. Please call the pharmacy to confirm before visiting.`,
          link,
          metadata: { inventoryId: id, pharmacyId: before.pharmacyId, medicineId: after.medicine.id },
        });
      }
    }
    await notify(notifications, tx);
    return { row: after, changeType, previousStatus: beforeStatus };
  });

  sendSuccess(res, { ...decorate(result.row), changeType: result.changeType, previousStatus: result.previousStatus });
});

const verifyBody = z.object({ note: z.string().trim().max(255).optional() }).strict();

/** POST /api/inventory/:id/verify - confirm the current figures are still correct (refreshes freshness). */
inventoryRouter.post('/:id/verify', authenticate, authorize(...managerRoles), validateBody(verifyBody), async (req, res) => {
  const user = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const { note } = req.body as z.infer<typeof verifyBody>;
  const row = await prisma.$transaction(async (tx) => {
    const existing = await tx.pharmacyInventory.findUnique({ where: { id }, select: { pharmacyId: true, medicineId: true, quantity: true, price: true, pharmacy: { select: { ownerId: true } } } });
    if (!existing || (user.role !== Role.ADMIN && existing.pharmacy.ownerId !== user.id)) throw AppError.notFound('Inventory item not found');
    const updated = await tx.pharmacyInventory.update({ where: { id }, data: { lastVerifiedAt: new Date(), updatedById: user.id }, select: inventorySelect });
    await tx.inventoryHistory.create({
      data: {
        inventoryId: id,
        pharmacyId: existing.pharmacyId,
        medicineId: existing.medicineId,
        changeType: InventoryChangeType.VERIFIED,
        previousQuantity: existing.quantity,
        newQuantity: existing.quantity,
        previousPrice: existing.price,
        newPrice: existing.price,
        note: note ?? null,
        changedById: user.id,
      },
    });
    await recordAudit({ actorId: user.id, action: 'INVENTORY_VERIFIED', entityType: 'pharmacy_inventory', entityId: id, req }, tx);
    return updated;
  });
  sendSuccess(res, decorate(row));
});

const historyQuery = paginationSchema.extend({
  pharmacyId: z.coerce.number().int().positive(),
  inventoryId: z.coerce.number().int().positive().optional(),
  medicineId: z.coerce.number().int().positive().optional(),
});

/** GET /api/inventory/history?pharmacyId= - change log for one of the caller's pharmacies. */
inventoryRouter.get('/history', authenticate, authorize(...managerRoles), async (req, res) => {
  const { page, pageSize, pharmacyId, inventoryId, medicineId } = parseWith(historyQuery, req.query);
  await assertManagesPharmacy(req, pharmacyId);
  const where: Prisma.InventoryHistoryWhereInput = { pharmacyId, ...(inventoryId ? { inventoryId } : {}), ...(medicineId ? { medicineId } : {}) };
  const [items, total] = await Promise.all([
    prisma.inventoryHistory.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        inventoryId: true,
        changeType: true,
        previousQuantity: true,
        newQuantity: true,
        previousPrice: true,
        newPrice: true,
        note: true,
        createdAt: true,
        medicine: { select: { id: true, name: true, strength: true } },
        changedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.inventoryHistory.count({ where }),
  ]);
  sendSuccess(
    res,
    items.map((h) => ({ ...h, previousPrice: h.previousPrice === null ? null : Number(h.previousPrice), newPrice: h.newPrice === null ? null : Number(h.newPrice) })),
    200,
    buildPagination(page, pageSize, total),
  );
});

const analyticsQuery = pharmacyQuery.extend({ days: z.coerce.number().int().min(7).max(180).default(30) });

/**
 * GET /api/inventory/analytics?pharmacyId= - dashboard figures.
 * Demand figures come from the (synthetic, clearly flagged) demand history; search interest from real search logs.
 */
inventoryRouter.get('/analytics', authenticate, authorize(...managerRoles), async (req, res) => {
  const { pharmacyId, days } = parseWith(analyticsQuery, req.query);
  await assertManagesPharmacy(req, pharmacyId);
  const now = new Date();

  const [inventory, latestDemand] = await Promise.all([
    prisma.pharmacyInventory.findMany({ where: { pharmacyId }, select: { medicineId: true, quantity: true, lowStockThreshold: true, isAvailable: true, lastVerifiedAt: true, expiryDate: true } }),
    prisma.medicineDemandHistory.findFirst({ where: { pharmacyId }, orderBy: { date: 'desc' }, select: { date: true } }),
  ]);
  const medicineIds = inventory.map((row) => row.medicineId);

  // Window ends at the latest recorded day, so the chart is meaningful even if no data was recorded today.
  const windowEnd = latestDemand?.date ?? now;
  const windowStart = new Date(windowEnd.getTime() - (days - 1) * DAY_MS);
  const searchSince = new Date(now.getTime() - days * DAY_MS);

  const [daily, topSold, searches, syntheticRows, recentChanges] = await Promise.all([
    prisma.medicineDemandHistory.groupBy({
      by: ['date'],
      where: { pharmacyId, date: { gte: windowStart, lte: windowEnd } },
      _sum: { unitsDemanded: true, unitsSold: true, restockQuantity: true },
      _count: { _all: true },
      orderBy: { date: 'asc' },
    }),
    prisma.medicineDemandHistory.groupBy({
      by: ['medicineId'],
      where: { pharmacyId, date: { gte: windowStart, lte: windowEnd } },
      _sum: { unitsSold: true, unitsDemanded: true },
      orderBy: { _sum: { unitsSold: 'desc' } },
      take: 8,
    }),
    medicineIds.length
      ? prisma.medicineSearchLog.groupBy({
          by: ['medicineId'],
          where: { medicineId: { in: medicineIds }, createdAt: { gte: searchSince } },
          _count: { _all: true },
          orderBy: { _count: { medicineId: 'desc' } },
          take: 8,
        })
      : Promise.resolve([]),
    prisma.medicineDemandHistory.count({ where: { pharmacyId, isSynthetic: true, date: { gte: windowStart, lte: windowEnd } } }),
    prisma.inventoryHistory.count({ where: { pharmacyId, createdAt: { gte: searchSince } } }),
  ]);

  const stockouts = await prisma.medicineDemandHistory.groupBy({
    by: ['date'],
    where: { pharmacyId, stockout: true, date: { gte: windowStart, lte: windowEnd } },
    _count: { _all: true },
  });
  const stockoutsByDay = new Map(stockouts.map((s) => [s.date.toISOString().slice(0, 10), s._count._all]));

  const nameIds = [...new Set([...topSold.map((t) => t.medicineId), ...searches.map((s) => s.medicineId).filter((v): v is number => v !== null)])];
  const names = new Map(
    (await prisma.medicine.findMany({ where: { id: { in: nameIds } }, select: { id: true, name: true, strength: true } })).map((m) => [m.id, `${m.name} ${m.strength}`]),
  );

  sendSuccess(res, {
    stockSummary: summariseStock(inventory, now),
    expiringSoon: inventory.filter((row) => classifyStock(row, now).expiringSoon).length,
    recentChanges,
    window: { days, from: windowStart.toISOString().slice(0, 10), to: windowEnd.toISOString().slice(0, 10) },
    demandIsSynthetic: syntheticRows > 0,
    dailyDemand: daily.map((d) => {
      const date = d.date.toISOString().slice(0, 10);
      return {
        date,
        unitsDemanded: d._sum.unitsDemanded ?? 0,
        unitsSold: d._sum.unitsSold ?? 0,
        restocked: d._sum.restockQuantity ?? 0,
        stockouts: stockoutsByDay.get(date) ?? 0,
      };
    }),
    topMedicines: topSold.map((t) => ({
      medicineId: t.medicineId,
      name: names.get(t.medicineId) ?? `#${t.medicineId}`,
      unitsSold: t._sum.unitsSold ?? 0,
      unitsDemanded: t._sum.unitsDemanded ?? 0,
    })),
    searchInterest: searches
      .filter((s) => s.medicineId !== null)
      .map((s) => ({ medicineId: s.medicineId as number, name: names.get(s.medicineId as number) ?? `#${s.medicineId}`, searches: s._count._all })),
  });
});
