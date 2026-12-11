import { Router } from 'express';
import { Role } from '@prisma/client';
import { authenticate, authorize, requireUser } from '../../middleware/auth';
import { sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { env } from '../../config/env';
import { classifyFreshness, summariseStock } from '../inventory/stockStatus';
import { classifyBeds, classifyBlood } from '../emergency/availability';

/**
 * "My facilities" endpoints used by the operator dashboards. Every query is
 * scoped to the caller's own facilities via owner_id / operator_id.
 */
export const pharmaciesMineRouter = Router();
export const hospitalsMineRouter = Router();
export const bloodBanksMineRouter = Router();

const facilitySelect = {
  id: true,
  name: true,
  address: true,
  city: true,
  state: true,
  pincode: true,
  phone: true,
  email: true,
  latitude: true,
  longitude: true,
  status: true,
  rejectionReason: true,
  reviewedAt: true,
  isDemo: true,
  locationVerified: true,
  createdAt: true,
} as const;

/** GET /api/pharmacies/mine */
pharmaciesMineRouter.get('/mine', authenticate, authorize(Role.PHARMACY_OWNER), async (req, res) => {
  const now = new Date();
  const pharmacies = await prisma.pharmacy.findMany({
    where: { ownerId: requireUser(req).id },
    orderBy: { createdAt: 'asc' },
    select: {
      ...facilitySelect,
      is24x7: true,
      openingHours: true,
      licenseNumber: true,
      inventory: { select: { quantity: true, lowStockThreshold: true, isAvailable: true, lastVerifiedAt: true, expiryDate: true } },
    },
  });
  sendSuccess(
    res,
    pharmacies.map(({ inventory, ...pharmacy }) => ({ ...pharmacy, inventorySummary: summariseStock(inventory, now) })),
  );
});

const staleAfter = (hours: number) => (date: Date, now: Date) =>
  classifyFreshness(date, now, { freshHours: hours, staleHours: hours }) === 'STALE';

const bloodBankWithInventory = {
  ...facilitySelect,
  is24x7: true,
  licenseNumber: true,
  inventory: { select: { id: true, bloodGroup: true, units: true, lastVerifiedAt: true }, orderBy: { bloodGroup: 'asc' as const } },
};

function decorateBloodBank<T extends { inventory: { units: number; lastVerifiedAt: Date }[] }>(bank: T, now: Date) {
  const isStale = staleAfter(env.BLOOD_STALE_HOURS);
  return {
    ...bank,
    inventory: bank.inventory.map((row) => ({ ...row, isStale: isStale(row.lastVerifiedAt, now), status: classifyBlood(row.units, row.lastVerifiedAt, now) })),
    totalUnits: bank.inventory.reduce((sum, row) => sum + row.units, 0),
    staleGroups: bank.inventory.filter((row) => isStale(row.lastVerifiedAt, now)).length,
  };
}

/** GET /api/hospitals/mine - hospitals with bed summary, plus blood banks the operator runs. */
hospitalsMineRouter.get('/mine', authenticate, authorize(Role.HOSPITAL_OPERATOR), async (req, res) => {
  const now = new Date();
  const operatorId = requireUser(req).id;
  const isStale = staleAfter(env.BEDS_STALE_HOURS);
  const [hospitals, bloodBanks] = await Promise.all([
    prisma.hospital.findMany({
      where: { operatorId },
      orderBy: { createdAt: 'asc' },
      select: {
        ...facilitySelect,
        registrationNumber: true,
        emergencyPhone: true,
        hasEmergencyDept: true,
        beds: {
          select: {
            id: true,
            totalBeds: true,
            occupiedBeds: true,
            availableBeds: true,
            lastUpdatedAt: true,
            category: { select: { id: true, name: true, sortOrder: true } },
          },
          orderBy: { category: { sortOrder: 'asc' } },
        },
      },
    }),
    prisma.bloodBank.findMany({ where: { operatorId }, orderBy: { createdAt: 'asc' }, select: bloodBankWithInventory }),
  ]);
  sendSuccess(res, {
    hospitals: hospitals.map((hospital) => ({
      ...hospital,
      beds: hospital.beds.map((bed) => ({ ...bed, isStale: isStale(bed.lastUpdatedAt, now), status: classifyBeds(bed.availableBeds, bed.lastUpdatedAt, now) })),
      totals: hospital.beds.reduce(
        (acc, bed) => ({
          totalBeds: acc.totalBeds + bed.totalBeds,
          occupiedBeds: acc.occupiedBeds + bed.occupiedBeds,
          availableBeds: acc.availableBeds + bed.availableBeds,
        }),
        { totalBeds: 0, occupiedBeds: 0, availableBeds: 0 },
      ),
    })),
    bloodBanks: bloodBanks.map((bank) => decorateBloodBank(bank, now)),
  });
});

/** GET /api/blood-banks/mine */
bloodBanksMineRouter.get(
  '/mine',
  authenticate,
  authorize(Role.BLOOD_BANK_OPERATOR, Role.HOSPITAL_OPERATOR),
  async (req, res) => {
    const now = new Date();
    const banks = await prisma.bloodBank.findMany({
      where: { operatorId: requireUser(req).id },
      orderBy: { createdAt: 'asc' },
      select: bloodBankWithInventory,
    });
    sendSuccess(res, banks.map((bank) => decorateBloodBank(bank, now)));
  },
);
