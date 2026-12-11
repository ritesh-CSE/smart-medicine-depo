import { Router, type Request } from 'express';
import { z } from 'zod';
import { NotificationType, Prisma, RiskLevel, Role } from '@prisma/client';
import { authenticate, authorize, requireUser } from '../../middleware/auth';
import { idParamSchema, paginationSchema, parseWith, validateBody } from '../../lib/validation';
import { buildPagination, sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { recordAudit } from '../../lib/audit';
import { mlClient, type MlHistoryDay, type MlPrediction, type MlPredictRequest } from '../../lib/mlClient';
import { notify } from '../notifications/notify';

export const predictionsRouter = Router();
predictionsRouter.use(authenticate, authorize(Role.PHARMACY_OWNER, Role.ADMIN));

/** Days of history sent to the model: 28-day features plus margin. */
export const HISTORY_DAYS = 56;
const DAY_MS = 86_400_000;

export const PREDICTION_DISCLAIMER =
  'Shortage risk is a statistical estimate from past demand and stock records, not a guarantee. ' +
  'The demo model is trained on synthetic data, so its outputs illustrate the method and are not real supply forecasts.';

async function assertManagesPharmacy(req: Request, pharmacyId: number) {
  const user = requireUser(req);
  const pharmacy = await prisma.pharmacy.findUnique({ where: { id: pharmacyId }, select: { id: true, name: true, ownerId: true, status: true } });
  if (!pharmacy || (user.role !== Role.ADMIN && pharmacy.ownerId !== user.id)) throw AppError.notFound('Pharmacy not found');
  return pharmacy;
}

type HistoryRow = Prisma.MedicineDemandHistoryGetPayload<object>;

const toMlDay = (r: HistoryRow): MlHistoryDay => ({
  date: r.date.toISOString().slice(0, 10),
  closing_stock: r.closingStock,
  units_demanded: r.unitsDemanded,
  units_sold: r.unitsSold,
  restock_quantity: r.restockQuantity,
  search_count: r.searchCount,
  stockout: r.stockout,
});

/** Builds model inputs for a pharmacy's inventory: recent history plus the live stock count. */
async function buildRequests(pharmacyId: number, medicineIds?: number[]) {
  const inventory = await prisma.pharmacyInventory.findMany({
    where: { pharmacyId, ...(medicineIds ? { medicineId: { in: medicineIds } } : {}), medicine: { isActive: true } },
    select: { medicineId: true, quantity: true, lowStockThreshold: true, medicine: { select: { isRare: true, requiresPrescription: true } } },
  });
  const latest = await prisma.medicineDemandHistory.aggregate({ where: { pharmacyId }, _max: { date: true } });
  const history = latest._max.date
    ? await prisma.medicineDemandHistory.findMany({
        where: { pharmacyId, date: { gte: new Date(latest._max.date.getTime() - (HISTORY_DAYS - 1) * DAY_MS) }, ...(medicineIds ? { medicineId: { in: medicineIds } } : {}) },
        orderBy: { date: 'asc' },
      })
    : [];
  const byMedicine = new Map<number, HistoryRow[]>();
  for (const row of history) byMedicine.set(row.medicineId, [...(byMedicine.get(row.medicineId) ?? []), row]);

  const requests: MlPredictRequest[] = [];
  const skipped: { medicineId: number; reason: string }[] = [];
  for (const item of inventory) {
    const rows = byMedicine.get(item.medicineId) ?? [];
    if (rows.length < 14) {
      skipped.push({ medicineId: item.medicineId, reason: `Needs at least 14 days of demand history (has ${rows.length})` });
      continue;
    }
    requests.push({
      key: String(item.medicineId),
      history: rows.map(toMlDay),
      is_rare: item.medicine.isRare,
      requires_prescription: item.medicine.requiresPrescription,
      low_stock_threshold: item.lowStockThreshold,
      current_stock: item.quantity,
    });
  }
  return { requests, skipped, demandByMedicine: new Map([...byMedicine].map(([id, rows]) => [id, rows.map((r) => r.unitsDemanded)])) };
}

function toCreate(pharmacyId: number, medicineId: number, p: MlPrediction, requestedById: number, extra: Record<string, unknown> = {}): Prisma.ShortagePredictionCreateManyInput {
  return {
    pharmacyId,
    medicineId,
    riskLevel: p.riskLevel as RiskLevel,
    probability: p.probability,
    forecastWindowDays: p.forecastWindowDays,
    restockUrgency: p.restockUrgency,
    contributingFactors: p.contributingFactors as unknown as Prisma.InputJsonValue,
    inputFeatures: { features: p.features, baseline: p.baseline, ...extra } as Prisma.InputJsonValue,
    modelName: p.modelName,
    modelVersion: p.modelVersion,
    requestedById,
  };
}

const predictionSelect = {
  id: true,
  riskLevel: true,
  probability: true,
  forecastWindowDays: true,
  restockUrgency: true,
  contributingFactors: true,
  inputFeatures: true,
  modelName: true,
  modelVersion: true,
  createdAt: true,
  medicine: { select: { id: true, name: true, genericName: true, strength: true, isRare: true } },
  pharmacy: { select: { id: true, name: true, city: true } },
} satisfies Prisma.ShortagePredictionSelect;

async function notifyHighRisk(ownerId: number | null, pharmacy: { id: number; name: string }, high: number) {
  if (!ownerId || high === 0) return;
  await notify([
    {
      userId: ownerId,
      type: NotificationType.SHORTAGE_RISK,
      title: `${high} medicine(s) at high shortage risk`,
      message: `${pharmacy.name}: the latest shortage estimate flags ${high} medicine(s) as high risk within the forecast window. Review stock and reorder where needed.`,
      link: `/owner/predictions?pharmacy=${pharmacy.id}`,
      metadata: { pharmacyId: pharmacy.id, high },
    },
  ]);
}

async function runForPharmacy(req: Request, pharmacyId: number) {
  const user = requireUser(req);
  const pharmacy = await prisma.pharmacy.findUniqueOrThrow({ where: { id: pharmacyId }, select: { id: true, name: true, ownerId: true } });
  const { requests, skipped } = await buildRequests(pharmacyId);
  if (requests.length === 0) return { pharmacyId, created: 0, counts: { LOW: 0, MEDIUM: 0, HIGH: 0 }, skipped, errors: [] as { medicineId: number; reason: string }[] };
  const { results, errors } = await mlClient.predictBatch(requests);
  await prisma.shortagePrediction.createMany({ data: results.map((p) => toCreate(pharmacyId, Number(p.key), p, user.id)) });
  const counts = { LOW: 0, MEDIUM: 0, HIGH: 0 };
  for (const p of results) counts[p.riskLevel] += 1;
  await notifyHighRisk(pharmacy.ownerId, pharmacy, counts.HIGH);
  await recordAudit({ actorId: user.id, action: 'SHORTAGE_PREDICTIONS_RUN', entityType: 'pharmacy', entityId: pharmacyId, details: { created: results.length, ...counts }, req });
  return { pharmacyId, created: results.length, counts, skipped, errors: errors.map((e) => ({ medicineId: Number(e.key), reason: e.error })) };
}

/** GET /api/predictions/model - model status and evaluation metrics (never fails: reports unavailability instead). */
predictionsRouter.get('/model', async (_req, res) => {
  try {
    const [health, info] = await Promise.all([mlClient.health(), mlClient.modelInfo()]);
    sendSuccess(res, { available: true, health, info, disclaimer: PREDICTION_DISCLAIMER });
  } catch (error) {
    sendSuccess(res, { available: false, message: error instanceof AppError ? error.message : 'Prediction service unavailable', disclaimer: PREDICTION_DISCLAIMER });
  }
});

/** POST /api/predictions/pharmacies/:id/run - estimate shortage risk for every medicine a pharmacy stocks. */
predictionsRouter.post('/pharmacies/:id/run', async (req, res) => {
  const { id } = parseWith(idParamSchema, req.params);
  await assertManagesPharmacy(req, id);
  sendSuccess(res, await runForPharmacy(req, id), 201);
});

/** POST /api/predictions/run-all - admin: run for every approved pharmacy. */
predictionsRouter.post('/run-all', authorize(Role.ADMIN), async (req, res) => {
  const pharmacies = await prisma.pharmacy.findMany({ where: { status: 'APPROVED' }, select: { id: true }, orderBy: { id: 'asc' } });
  const results = [];
  for (const p of pharmacies) results.push(await runForPharmacy(req, p.id));
  const totals = results.reduce(
    (acc, r) => ({ created: acc.created + r.created, LOW: acc.LOW + r.counts.LOW, MEDIUM: acc.MEDIUM + r.counts.MEDIUM, HIGH: acc.HIGH + r.counts.HIGH }),
    { created: 0, LOW: 0, MEDIUM: 0, HIGH: 0 },
  );
  sendSuccess(res, { pharmacies: results.length, ...totals }, 201);
});

const singleBody = z.object({ pharmacyId: z.number().int().positive(), medicineId: z.number().int().positive() }).strict();

/** POST /api/predictions/run - one medicine at one pharmacy, including similar historical demand patterns (KNN). */
predictionsRouter.post('/run', validateBody(singleBody), async (req, res) => {
  const user = requireUser(req);
  const { pharmacyId, medicineId } = req.body as z.infer<typeof singleBody>;
  const pharmacy = await assertManagesPharmacy(req, pharmacyId);
  const { requests, skipped, demandByMedicine } = await buildRequests(pharmacyId, [medicineId]);
  if (requests.length === 0) {
    if (skipped.length) throw new AppError(422, 'INSUFFICIENT_HISTORY', skipped[0].reason);
    throw AppError.notFound('This pharmacy does not list that medicine');
  }
  const prediction = await mlClient.predict(requests[0]);
  const demand = demandByMedicine.get(medicineId) ?? [];
  const similar = demand.length >= 28 ? await mlClient.similar(demand, 5, { pharmacyId, medicineId }) : null;
  const saved = await prisma.shortagePrediction.create({
    data: toCreate(pharmacyId, medicineId, prediction, user.id, { similar }) as Prisma.ShortagePredictionUncheckedCreateInput,
    select: predictionSelect,
  });
  if (prediction.riskLevel === 'HIGH') await notifyHighRisk(pharmacy.ownerId, pharmacy, 1);
  await recordAudit({ actorId: user.id, action: 'SHORTAGE_PREDICTION_RUN', entityType: 'shortage_prediction', entityId: saved.id, details: { pharmacyId, medicineId, riskLevel: prediction.riskLevel }, req });
  sendSuccess(res, await describe(saved, user.role === Role.ADMIN ? null : user.id), 201);
});

type SavedPrediction = Prisma.ShortagePredictionGetPayload<{ select: typeof predictionSelect }>;

/** Adds names to KNN neighbours. Other owners' pharmacies are not named. */
async function describe(p: SavedPrediction, viewerOwnerId: number | null) {
  const extra = (p.inputFeatures ?? {}) as { similar?: { neighbours: { pharmacyId: number; medicineId: number }[] } | null };
  const neighbours = extra.similar?.neighbours ?? [];
  if (neighbours.length === 0) return p;
  const [medicines, pharmacies] = await Promise.all([
    prisma.medicine.findMany({ where: { id: { in: neighbours.map((n) => n.medicineId) } }, select: { id: true, name: true } }),
    prisma.pharmacy.findMany({ where: { id: { in: neighbours.map((n) => n.pharmacyId) } }, select: { id: true, name: true, ownerId: true } }),
  ]);
  const medName = new Map(medicines.map((m) => [m.id, m.name]));
  const pharm = new Map(pharmacies.map((ph) => [ph.id, ph]));
  const named = neighbours.map((n) => {
    const ph = pharm.get(n.pharmacyId);
    const visible = viewerOwnerId === null || ph?.ownerId === viewerOwnerId;
    return { ...n, medicineName: medName.get(n.medicineId) ?? 'Unknown', pharmacyName: visible ? (ph?.name ?? 'Unknown') : 'Another pharmacy' };
  });
  return { ...p, inputFeatures: { ...extra, similar: { ...extra.similar, neighbours: named } } };
}

const listQuery = paginationSchema.extend({
  pharmacyId: z.coerce.number().int().positive().optional(),
  riskLevel: z.nativeEnum(RiskLevel).optional(),
});

/** Latest prediction id per (pharmacy, medicine) within a filter. */
async function latestIds(where: Prisma.ShortagePredictionWhereInput) {
  const groups = await prisma.shortagePrediction.groupBy({ by: ['pharmacyId', 'medicineId'], where, _max: { id: true } });
  return groups.map((g) => g._max.id).filter((id): id is number => id !== null);
}

const riskOrder: Prisma.ShortagePredictionOrderByWithRelationInput[] = [{ probability: 'desc' }, { id: 'desc' }];

/** GET /api/predictions?pharmacyId&riskLevel - latest estimate per medicine. Owners see only their pharmacies. */
predictionsRouter.get('/', async (req, res) => {
  const user = requireUser(req);
  const q = parseWith(listQuery, req.query);
  if (user.role !== Role.ADMIN && !q.pharmacyId) throw AppError.badRequest('pharmacyId is required');
  if (q.pharmacyId) await assertManagesPharmacy(req, q.pharmacyId);
  const ids = await latestIds(q.pharmacyId ? { pharmacyId: q.pharmacyId } : {});
  const where: Prisma.ShortagePredictionWhereInput = { id: { in: ids }, ...(q.riskLevel ? { riskLevel: q.riskLevel } : {}) };
  const [total, items, grouped] = await Promise.all([
    prisma.shortagePrediction.count({ where }),
    prisma.shortagePrediction.findMany({ where, select: predictionSelect, orderBy: riskOrder, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    prisma.shortagePrediction.groupBy({ by: ['riskLevel'], where: { id: { in: ids } }, _count: { _all: true } }),
  ]);
  const counts = { LOW: 0, MEDIUM: 0, HIGH: 0 };
  for (const g of grouped) counts[g.riskLevel] = g._count._all;
  const lastRun = await prisma.shortagePrediction.aggregate({ where: { id: { in: ids } }, _max: { createdAt: true } });
  sendSuccess(res, items, 200, { ...buildPagination(q.page, q.pageSize, total), counts, lastRunAt: lastRun._max.createdAt, disclaimer: PREDICTION_DISCLAIMER });
});

/** GET /api/predictions/overview - admin summary across all pharmacies. */
predictionsRouter.get('/overview', authorize(Role.ADMIN), async (_req, res) => {
  const ids = await latestIds({});
  const [grouped, top, byMedicine] = await Promise.all([
    prisma.shortagePrediction.groupBy({ by: ['riskLevel'], where: { id: { in: ids } }, _count: { _all: true } }),
    prisma.shortagePrediction.findMany({ where: { id: { in: ids }, riskLevel: 'HIGH' }, select: predictionSelect, orderBy: riskOrder, take: 10 }),
    prisma.shortagePrediction.groupBy({ by: ['medicineId'], where: { id: { in: ids }, riskLevel: 'HIGH' }, _count: { _all: true }, orderBy: { _count: { medicineId: 'desc' } }, take: 8 }),
  ]);
  const names = new Map((await prisma.medicine.findMany({ where: { id: { in: byMedicine.map((b) => b.medicineId) } }, select: { id: true, name: true } })).map((m) => [m.id, m.name]));
  const counts = { LOW: 0, MEDIUM: 0, HIGH: 0 };
  for (const g of grouped) counts[g.riskLevel] = g._count._all;
  sendSuccess(res, {
    counts,
    top,
    medicinesAtRisk: byMedicine.map((b) => ({ medicineId: b.medicineId, name: names.get(b.medicineId) ?? 'Unknown', pharmacies: b._count._all })),
    disclaimer: PREDICTION_DISCLAIMER,
  });
});

/** GET /api/predictions/:id - one estimate with its factors and similar patterns. */
predictionsRouter.get('/:id', async (req, res) => {
  const user = requireUser(req);
  const { id } = parseWith(idParamSchema, req.params);
  const p = await prisma.shortagePrediction.findUnique({ where: { id }, select: { ...predictionSelect, pharmacy: { select: { id: true, name: true, city: true, ownerId: true } } } });
  if (!p || !p.pharmacy || (user.role !== Role.ADMIN && p.pharmacy.ownerId !== user.id)) throw AppError.notFound('Prediction not found');
  const { ownerId: _o, ...pharmacy } = p.pharmacy;
  sendSuccess(res, await describe({ ...p, pharmacy }, user.role === Role.ADMIN ? null : user.id));
});
