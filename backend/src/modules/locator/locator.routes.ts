import { Router } from 'express';
import { z } from 'zod';
import { ApprovalStatus, Role, SearchType } from '@prisma/client';
import { optionalAuth } from '../../middleware/auth';
import { idParamSchema, parseWith } from '../../lib/validation';
import { sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { boundingBox, distanceKm, type Coordinates } from '../../lib/geo';
import { classifyStock, defaultStockFreshness, statusRank } from '../inventory/stockStatus';
import { publicPharmacySelect } from '../pharmacies/pharmacies.routes';

export const locatorRouter = Router();

const FACILITY_TYPES = ['pharmacy', 'hospital', 'blood_bank'] as const;
type FacilityType = (typeof FACILITY_TYPES)[number];

const latLng = {
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
};

const nearbyQuery = z.object({
  ...latLng,
  radiusKm: z.coerce.number().positive().max(100).default(10),
  types: z
    .string()
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(z.enum(FACILITY_TYPES)).min(1))
    .default(FACILITY_TYPES.join(',')),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

const geoWhere = (box: ReturnType<typeof boundingBox>) => ({
  status: ApprovalStatus.APPROVED,
  latitude: { gte: box.minLat, lte: box.maxLat },
  longitude: { gte: box.minLng, lte: box.maxLng },
});

/**
 * GET /api/locator/nearby?lat&lng&radiusKm&types - approved facilities around a point.
 * A bounding box narrows the SQL query (indexed lat/lng); Haversine gives exact distances.
 * The caller's coordinates are used for this request only and are not stored.
 */
locatorRouter.get('/nearby', async (req, res) => {
  const { lat, lng, radiusKm, types, limit } = parseWith(nearbyQuery, req.query);
  const origin: Coordinates = { latitude: lat, longitude: lng };
  const where = geoWhere(boundingBox(origin, radiusKm));
  const want = new Set<FacilityType>(types);
  const base = { id: true, name: true, address: true, city: true, phone: true, latitude: true, longitude: true, isDemo: true, locationVerified: true } as const;

  const [pharmacies, hospitals, bloodBanks] = await Promise.all([
    want.has('pharmacy') ? prisma.pharmacy.findMany({ where, select: { ...base, is24x7: true, openingHours: true } }) : [],
    want.has('hospital') ? prisma.hospital.findMany({ where, select: { ...base, hasEmergencyDept: true, emergencyPhone: true } }) : [],
    want.has('blood_bank') ? prisma.bloodBank.findMany({ where, select: { ...base, is24x7: true } }) : [],
  ]);

  const all = [
    ...pharmacies.map((f) => ({ type: 'pharmacy' as const, ...f })),
    ...hospitals.map((f) => ({ type: 'hospital' as const, ...f })),
    ...bloodBanks.map((f) => ({ type: 'blood_bank' as const, ...f })),
  ]
    .map((f) => ({ ...f, distanceKm: distanceKm(origin, f) as number }))
    .filter((f) => f.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const counts = { pharmacy: 0, hospital: 0, blood_bank: 0 };
  for (const f of all) counts[f.type] += 1;

  sendSuccess(res, all.slice(0, limit), 200, {
    origin: { latitude: lat, longitude: lng },
    radiusKm,
    counts,
    total: all.length,
    truncated: all.length > limit,
    distanceNote: 'Straight-line (great-circle) distance, not road distance.',
  });
});

/** GET /api/locator/rare/medicines - rare medicines with how many approved pharmacies report them available. */
locatorRouter.get('/rare/medicines', async (_req, res) => {
  const now = new Date();
  const config = defaultStockFreshness();
  const medicines = await prisma.medicine.findMany({
    where: { isRare: true, isActive: true },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      genericName: true,
      strength: true,
      dosageForm: true,
      requiresPrescription: true,
      category: { select: { id: true, name: true } },
      inventory: {
        where: { pharmacy: { status: ApprovalStatus.APPROVED } },
        select: { quantity: true, lowStockThreshold: true, isAvailable: true, lastVerifiedAt: true, expiryDate: true },
      },
    },
  });
  sendSuccess(
    res,
    medicines.map(({ inventory, ...m }) => {
      const statuses = inventory.map((row) => classifyStock(row, now, config).status);
      return {
        ...m,
        pharmaciesListing: inventory.length,
        availableAt: statuses.filter((s) => s === 'IN_STOCK' || s === 'LOW_STOCK').length,
        unverifiedAt: statuses.filter((s) => s === 'UNVERIFIED_STALE').length,
      };
    }),
  );
});

const rareQuery = z
  .object({ lat: latLng.lat.optional(), lng: latLng.lng.optional() })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), { message: 'Provide both lat and lng', path: ['lat'] });

const DISTANCE_BANDS = [5, 10, 25, 50] as const;

export const RARE_GUIDANCE = [
  'Call the pharmacy before travelling: rare medicines often sell out quickly and stock data may be out of date.',
  'Carry your prescription; most rare and specialty medicines are dispensed only against one.',
  'This tool never suggests substitutes. Only your doctor can decide whether a different medicine or strength is appropriate.',
  'If no pharmacy reports stock, ask your hospital pharmacy or prescribing doctor about sourcing options.',
];

/**
 * GET /api/locator/rare/:id?lat&lng - where a specific (rare) medicine is reported, nearest available first.
 * Only the exact medicine requested is searched: no alternatives or same-generic products are returned.
 */
locatorRouter.get('/rare/:id', optionalAuth, async (req, res) => {
  const { id } = parseWith(idParamSchema, req.params);
  const { lat, lng } = parseWith(rareQuery, req.query);
  const origin: Coordinates | null = lat !== undefined && lng !== undefined ? { latitude: lat, longitude: lng } : null;

  const medicine = await prisma.medicine.findUnique({
    where: { id },
    select: { id: true, name: true, genericName: true, brandName: true, strength: true, dosageForm: true, isRare: true, requiresPrescription: true, isActive: true, manufacturer: true, category: { select: { id: true, name: true } } },
  });
  if (!medicine || (!medicine.isActive && req.user?.role !== Role.ADMIN)) throw AppError.notFound('Medicine not found');

  const now = new Date();
  const config = defaultStockFreshness();
  const rows = await prisma.pharmacyInventory.findMany({
    where: { medicineId: id, pharmacy: { status: ApprovalStatus.APPROVED } },
    select: { id: true, quantity: true, price: true, isAvailable: true, lowStockThreshold: true, lastVerifiedAt: true, expiryDate: true, pharmacy: { select: publicPharmacySelect } },
  });

  const results = rows
    .map((row) => {
      const stock = classifyStock(row, now, config);
      const confirmed = stock.status !== 'UNVERIFIED_STALE';
      return {
        inventoryId: row.id,
        pharmacy: row.pharmacy,
        price: Number(row.price),
        quantity: confirmed ? row.quantity : null,
        quantityConfirmed: confirmed,
        ...stock,
        lastVerifiedAt: row.lastVerifiedAt,
        distanceKm: distanceKm(origin, row.pharmacy),
      };
    })
    .sort(
      (a, b) =>
        // Confirmed availability first (in stock and low stock are equally useful for a rare medicine), then nearest.
        Math.min(statusRank[a.status], 1) - Math.min(statusRank[b.status], 1) ||
        statusRank[a.status] - statusRank[b.status] ||
        (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) ||
        b.lastVerifiedAt.getTime() - a.lastVerifiedAt.getTime(),
    );

  const available = results.filter((r) => r.status === 'IN_STOCK' || r.status === 'LOW_STOCK');
  const bands = origin
    ? [
        ...DISTANCE_BANDS.map((km) => ({ withinKm: km, available: available.filter((r) => (r.distanceKm as number) <= km).length })),
        { withinKm: null, available: available.length },
      ]
    : null;

  try {
    await prisma.medicineSearchLog.create({
      data: {
        userId: req.user?.id ?? null,
        medicineId: id,
        query: medicine.name.slice(0, 160),
        searchType: SearchType.RARE,
        resultsCount: available.length,
        latitude: origin?.latitude,
        longitude: origin?.longitude,
      },
    });
  } catch (error) {
    console.error('[search-log] failed', error);
  }

  const nearest = origin ? available.find((r) => r.distanceKm !== null) ?? null : null;
  sendSuccess(res, {
    medicine,
    summary: {
      pharmaciesListing: results.length,
      available: available.length,
      unverified: results.filter((r) => r.status === 'UNVERIFIED_STALE').length,
      outOfStock: results.filter((r) => r.status === 'OUT_OF_STOCK').length,
      nearestAvailable: nearest ? { pharmacyId: nearest.pharmacy.id, name: nearest.pharmacy.name, distanceKm: nearest.distanceKm } : null,
      bands,
    },
    results,
    freshness: config,
    guidance: RARE_GUIDANCE,
    substitutionPolicy: 'No substitutes are suggested. Results include only the exact medicine and strength you selected.',
  });
});
