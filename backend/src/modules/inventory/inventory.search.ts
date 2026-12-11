import { z } from 'zod';
import { ApprovalStatus, Prisma, SearchType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { paginationSchema, queryBoolean } from '../../lib/validation';
import { distanceKm, type Coordinates } from '../../lib/geo';
import { buildPagination } from '../../lib/http';
import { matchedField, matchScore, medicineTextWhere } from '../medicines/medicineMatch';
import { publicPharmacySelect } from '../pharmacies/pharmacies.routes';
import { classifyStock, defaultStockFreshness, statusRank, type StockStatus } from './stockStatus';

const STATUSES = ['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK', 'UNVERIFIED_STALE'] as const;

export const searchQuerySchema = paginationSchema
  .extend({
    q: z.string().trim().min(2, 'Enter at least 2 characters').max(80).optional(),
    medicineId: z.coerce.number().int().positive().optional(),
    categoryId: z.coerce.number().int().positive().optional(),
    status: z
      .string()
      .transform((value) => value.split(',').map((s) => s.trim()).filter(Boolean))
      .pipe(z.array(z.enum(STATUSES)))
      .optional(),
    inStockOnly: queryBoolean.optional(),
    includeStale: queryBoolean.default('true'),
    rareOnly: queryBoolean.optional(),
    minPrice: z.coerce.number().min(0).optional(),
    maxPrice: z.coerce.number().min(0).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce.number().positive().max(200).optional(),
    sort: z.enum(['relevance', 'price_asc', 'price_desc', 'distance', 'freshness']).default('relevance'),
  })
  .refine((v) => v.q !== undefined || v.medicineId !== undefined, { message: 'Provide a search term (q) or medicineId', path: ['q'] })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), { message: 'Provide both lat and lng', path: ['lat'] })
  .refine((v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice, {
    message: 'minPrice must not exceed maxPrice',
    path: ['minPrice'],
  })
  .refine((v) => (v.radiusKm === undefined && v.sort !== 'distance') || v.lat !== undefined, {
    message: 'Distance filtering and sorting need your location (lat and lng)',
    path: ['lat'],
  });

export type SearchQuery = z.infer<typeof searchQuerySchema>;

/** Hard cap on rows considered per search; ranking and pagination happen in memory on this bounded set. */
const MAX_CANDIDATE_ROWS = 2000;

export async function searchInventory(query: SearchQuery, userId: number | null) {
  const now = new Date();
  const config = defaultStockFreshness();
  const origin: Coordinates | null = query.lat !== undefined && query.lng !== undefined ? { latitude: query.lat, longitude: query.lng } : null;

  const medicines = await prisma.medicine.findMany({
    where: {
      isActive: true,
      ...(query.medicineId ? { id: query.medicineId } : {}),
      ...(query.q ? medicineTextWhere(query.q) : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.rareOnly ? { isRare: true } : {}),
    },
    select: { id: true },
    take: 300,
  });
  const medicineIds = medicines.map((m) => m.id);

  const priceFilter: Prisma.DecimalFilter | undefined =
    query.minPrice !== undefined || query.maxPrice !== undefined
      ? { ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}), ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}) }
      : undefined;

  const rows = medicineIds.length
    ? await prisma.pharmacyInventory.findMany({
        where: {
          medicineId: { in: medicineIds },
          pharmacy: { status: ApprovalStatus.APPROVED },
          ...(priceFilter ? { price: priceFilter } : {}),
        },
        take: MAX_CANDIDATE_ROWS,
        select: {
          id: true,
          quantity: true,
          price: true,
          isAvailable: true,
          lowStockThreshold: true,
          lastVerifiedAt: true,
          expiryDate: true,
          pharmacy: { select: publicPharmacySelect },
          medicine: {
            select: {
              id: true,
              name: true,
              genericName: true,
              brandName: true,
              strength: true,
              dosageForm: true,
              isRare: true,
              requiresPrescription: true,
              category: { select: { id: true, name: true } },
            },
          },
        },
      })
    : [];

  const allowed = new Set<StockStatus>(query.status?.length ? query.status : STATUSES);
  if (query.inStockOnly) {
    allowed.delete('OUT_OF_STOCK');
    allowed.delete('UNVERIFIED_STALE');
  }
  if (!query.includeStale) allowed.delete('UNVERIFIED_STALE');

  const enriched = rows.map((row) => {
    const stock = classifyStock(row, now, config);
    const confirmed = stock.status !== 'UNVERIFIED_STALE';
    return {
      inventoryId: row.id,
      medicine: row.medicine,
      pharmacy: row.pharmacy,
      price: Number(row.price),
      // Stale rows never expose quantity as confirmed stock.
      quantity: confirmed ? row.quantity : null,
      lastReportedQuantity: row.quantity,
      quantityConfirmed: confirmed,
      ...stock,
      lastVerifiedAt: row.lastVerifiedAt,
      expiryDate: row.expiryDate,
      distanceKm: distanceKm(origin, row.pharmacy),
      matchedOn: query.q ? matchedField(row.medicine, query.q) : ('name' as const),
      score: query.q ? matchScore(row.medicine, query.q) : 0,
    };
  });

  // Status counts before the status filter, so the UI can show "12 in stock, 3 low…" facets.
  const facets: Record<StockStatus, number> = { IN_STOCK: 0, LOW_STOCK: 0, OUT_OF_STOCK: 0, UNVERIFIED_STALE: 0 };
  const inRadius = enriched.filter((r) => query.radiusKm === undefined || (r.distanceKm !== null && r.distanceKm <= query.radiusKm));
  for (const r of inRadius) facets[r.status] += 1;

  const filtered = inRadius.filter((r) => allowed.has(r.status));
  const byDistance = (a: (typeof filtered)[number], b: (typeof filtered)[number]) =>
    (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY);
  const byFreshness = (a: (typeof filtered)[number], b: (typeof filtered)[number]) => b.lastVerifiedAt.getTime() - a.lastVerifiedAt.getTime();

  filtered.sort((a, b) => {
    switch (query.sort) {
      case 'price_asc':
        return a.price - b.price || statusRank[a.status] - statusRank[b.status];
      case 'price_desc':
        return b.price - a.price || statusRank[a.status] - statusRank[b.status];
      case 'distance':
        return byDistance(a, b) || statusRank[a.status] - statusRank[b.status];
      case 'freshness':
        return byFreshness(a, b);
      default:
        // Relevance: available first, then best text match, then nearest, then most recently verified.
        return statusRank[a.status] - statusRank[b.status] || a.score - b.score || byDistance(a, b) || byFreshness(a, b);
    }
  });

  const total = filtered.length;
  const start = (query.page - 1) * query.pageSize;
  const items = filtered.slice(start, start + query.pageSize).map(({ score: _score, ...item }) => item);

  if (query.page === 1) {
    await logSearch(query, userId, medicineIds, total, origin);
  }

  return {
    items,
    meta: {
      ...buildPagination(query.page, query.pageSize, total),
      matchedMedicines: medicineIds.length,
      facets,
      freshness: config,
      generatedAt: now.toISOString(),
    },
  };
}

async function logSearch(query: SearchQuery, userId: number | null, medicineIds: number[], total: number, origin: Coordinates | null) {
  try {
    let medicineId: number | null = query.medicineId ?? (medicineIds.length === 1 ? medicineIds[0] : null);
    if (!medicineId && query.q && medicineIds.length > 1) {
      const exact = await prisma.medicine.findFirst({
        where: { id: { in: medicineIds }, OR: [{ name: query.q }, { brandName: query.q }] },
        select: { id: true },
      });
      medicineId = exact?.id ?? null;
    }
    let text = query.q;
    if (!text && medicineId) {
      text = (await prisma.medicine.findUnique({ where: { id: medicineId }, select: { name: true } }))?.name;
    }
    await prisma.medicineSearchLog.create({
      data: {
        userId,
        medicineId,
        query: (text ?? '').slice(0, 160),
        searchType: query.rareOnly ? SearchType.RARE : SearchType.STANDARD,
        resultsCount: total,
        latitude: origin?.latitude,
        longitude: origin?.longitude,
      },
    });
  } catch (error) {
    // Logging must never break search.
    console.error('[search-log] failed', error);
  }
}
