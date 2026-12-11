/**
 * Development / demonstration seed.
 *
 *   npm run db:seed
 *
 * Wipes all application tables and inserts clearly-marked DEMO data:
 * fictional facilities (is_demo = true, location_verified = false), a medicine
 * catalogue with fictional brand names, synthetic demand history
 * (is_synthetic = true) and development-only login accounts.
 * Refuses to run when NODE_ENV=production unless ALLOW_DEMO_SEED=true.
 */
import path from 'node:path';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import {
  ApprovalStatus,
  BloodGroup,
  InventoryChangeType,
  NotificationType,
  Prisma,
  PrismaClient,
  Role,
  SearchType,
} from '@prisma/client';
import { categories, medicines } from './seed-data/medicines';
import { bedCategories, bloodBanks, DEMO_CITY, hospitals, pharmacies } from './seed-data/facilities';
import { createRng, poisson, randInt, simulateInventory, uniform, type SupplyShock } from './seed-data/simulation';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();
const rng = createRng(20261204);

const HISTORY_DAYS = 120;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Development-only password shared by all demo accounts (documented in README). */
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'Demo@12345';

const now = new Date();
const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR_MS);

interface AccountSeed {
  key: string;
  name: string;
  email: string;
  role: Role;
  phone: string;
}

const accounts: AccountSeed[] = [
  { key: 'admin', name: 'Demo Administrator', email: 'admin@demo.local', role: Role.ADMIN, phone: '+91-90000-00001' },
  { key: 'user', name: 'Demo User', email: 'user@demo.local', role: Role.USER, phone: '+91-90000-00002' },
  { key: 'pharmacy', name: 'Demo Pharmacy Owner', email: 'pharmacy@demo.local', role: Role.PHARMACY_OWNER, phone: '+91-90000-00003' },
  { key: 'hospital', name: 'Demo Hospital Operator', email: 'hospital@demo.local', role: Role.HOSPITAL_OPERATOR, phone: '+91-90000-00004' },
  { key: 'bloodbank', name: 'Demo Blood Bank Operator', email: 'bloodbank@demo.local', role: Role.BLOOD_BANK_OPERATOR, phone: '+91-90000-00005' },
  // Additional facility owners so that demo facilities are not all owned by one account
  { key: 'owner2', name: 'Demo Pharmacy Owner 2', email: 'owner2@demo.local', role: Role.PHARMACY_OWNER, phone: '+91-90000-00006' },
  { key: 'owner3', name: 'Demo Pharmacy Owner 3', email: 'owner3@demo.local', role: Role.PHARMACY_OWNER, phone: '+91-90000-00007' },
  { key: 'owner4', name: 'Demo Pharmacy Owner 4', email: 'owner4@demo.local', role: Role.PHARMACY_OWNER, phone: '+91-90000-00008' },
  { key: 'owner5', name: 'Demo Pharmacy Owner 5', email: 'owner5@demo.local', role: Role.PHARMACY_OWNER, phone: '+91-90000-00009' },
  { key: 'hosp2', name: 'Demo Hospital Operator 2', email: 'hospital2@demo.local', role: Role.HOSPITAL_OPERATOR, phone: '+91-90000-00010' },
  { key: 'hosp3', name: 'Demo Hospital Operator 3', email: 'hospital3@demo.local', role: Role.HOSPITAL_OPERATOR, phone: '+91-90000-00011' },
  { key: 'bb2', name: 'Demo Blood Bank Operator 2', email: 'bloodbank2@demo.local', role: Role.BLOOD_BANK_OPERATOR, phone: '+91-90000-00012' },
  { key: 'user2', name: 'Demo User 2', email: 'user2@demo.local', role: Role.USER, phone: '+91-90000-00013' },
];

const fakePhone = (index: number) => `+91-79-0000-${String(1000 + index).slice(-4)}`;

async function clearDatabase() {
  // Children before parents to respect foreign keys.
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.favorite.deleteMany(),
    prisma.shortagePrediction.deleteMany(),
    prisma.medicineDemandHistory.deleteMany(),
    prisma.medicineSearchLog.deleteMany(),
    prisma.hospitalBedHistory.deleteMany(),
    prisma.hospitalBed.deleteMany(),
    prisma.bedCategory.deleteMany(),
    prisma.bloodInventoryHistory.deleteMany(),
    prisma.bloodInventory.deleteMany(),
    prisma.inventoryHistory.deleteMany(),
    prisma.pharmacyInventory.deleteMany(),
    prisma.bloodBank.deleteMany(),
    prisma.hospital.deleteMany(),
    prisma.pharmacy.deleteMany(),
    prisma.medicine.deleteMany(),
    prisma.medicineCategory.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

/** Verification age mix: mostly fresh, some ageing, some stale (to exercise freshness rules). */
function randomVerificationAgeHours(): number {
  const r = rng();
  if (r < 0.7) return uniform(rng, 0.2, 20);
  if (r < 0.85) return uniform(rng, 26, 70);
  return uniform(rng, 80, 200);
}

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Refusing to load demo seed data in production. Set ALLOW_DEMO_SEED=true to override.');
  }

  console.log('[seed] clearing existing data');
  await clearDatabase();

  // ── Users ──
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const users = new Map<string, number>();
  for (const account of accounts) {
    const user = await prisma.user.create({
      data: { name: account.name, email: account.email, role: account.role, phone: account.phone, passwordHash },
    });
    users.set(account.key, user.id);
  }
  const adminId = users.get('admin')!;
  const userId = (key: string) => {
    const id = users.get(key);
    if (!id) throw new Error(`Unknown account key ${key}`);
    return id;
  };
  console.log(`[seed] users: ${accounts.length}`);

  // ── Medicine catalogue ──
  const categoryIds = new Map<string, number>();
  for (const category of categories) {
    const created = await prisma.medicineCategory.create({ data: category });
    categoryIds.set(category.name, created.id);
  }
  const medicineRecords: { id: number; seed: (typeof medicines)[number] }[] = [];
  for (const seed of medicines) {
    const { popularity: _popularity, basePrice: _basePrice, peakMonths: _peakMonths, category, ...data } = seed;
    const created = await prisma.medicine.create({
      data: { ...data, categoryId: categoryIds.get(category)! },
    });
    medicineRecords.push({ id: created.id, seed });
  }
  console.log(`[seed] medicines: ${medicineRecords.length}`);

  // ── Facilities ──
  const reviewDate = new Date(todayUtc.getTime() - (HISTORY_DAYS + 10) * DAY_MS);
  const approval = (status: 'APPROVED' | 'PENDING') =>
    status === 'APPROVED'
      ? { status: ApprovalStatus.APPROVED, reviewedById: adminId, reviewedAt: reviewDate }
      : { status: ApprovalStatus.PENDING };

  const pharmacyIds = new Map<string, number>();
  for (const [index, p] of pharmacies.entries()) {
    const created = await prisma.pharmacy.create({
      data: {
        ownerId: userId(p.ownerKey),
        name: p.name,
        licenseNumber: `DEMO-PH-${String(index + 1).padStart(4, '0')}`,
        address: `Demo address, ${p.area}`,
        ...DEMO_CITY,
        pincode: p.pincode,
        latitude: p.latitude,
        longitude: p.longitude,
        phone: fakePhone(index),
        email: `${p.key}@pharmacy.demo.local`,
        openingHours: p.openingHours,
        is24x7: p.is24x7,
        locationVerified: false,
        isDemo: true,
        ...approval(p.status),
      },
    });
    pharmacyIds.set(p.key, created.id);
  }

  const hospitalIds = new Map<string, number>();
  for (const [index, h] of hospitals.entries()) {
    const created = await prisma.hospital.create({
      data: {
        operatorId: userId(h.ownerKey),
        name: h.name,
        registrationNumber: `DEMO-HS-${String(index + 1).padStart(4, '0')}`,
        address: `Demo address, ${h.area}`,
        ...DEMO_CITY,
        pincode: h.pincode,
        latitude: h.latitude,
        longitude: h.longitude,
        phone: fakePhone(100 + index),
        emergencyPhone: h.hasEmergencyDept ? fakePhone(150 + index) : null,
        email: `${h.key}@hospital.demo.local`,
        hasEmergencyDept: h.hasEmergencyDept,
        locationVerified: false,
        isDemo: true,
        ...approval(h.status),
      },
    });
    hospitalIds.set(h.key, created.id);
  }

  const bloodBankIds = new Map<string, number>();
  for (const [index, b] of bloodBanks.entries()) {
    const created = await prisma.bloodBank.create({
      data: {
        operatorId: userId(b.ownerKey),
        hospitalId: b.hospitalKey ? hospitalIds.get(b.hospitalKey) : null,
        name: b.name,
        licenseNumber: `DEMO-BB-${String(index + 1).padStart(4, '0')}`,
        address: `Demo address, ${b.area}`,
        ...DEMO_CITY,
        pincode: b.pincode,
        latitude: b.latitude,
        longitude: b.longitude,
        phone: fakePhone(200 + index),
        email: `${b.key}@bloodbank.demo.local`,
        is24x7: b.is24x7,
        locationVerified: false,
        isDemo: true,
        ...approval(b.status),
      },
    });
    bloodBankIds.set(b.key, created.id);
  }
  console.log(`[seed] pharmacies: ${pharmacies.length}, hospitals: ${hospitals.length}, blood banks: ${bloodBanks.length}`);

  // ── Inventory + synthetic demand history ──
  const historyStart = new Date(todayUtc.getTime() - HISTORY_DAYS * DAY_MS);
  // Market-wide supply shocks for some medicines (all pharmacies affected at once).
  const shocks = new Map<number, SupplyShock>();
  for (const { id } of medicineRecords) {
    if (rng() < 0.35) {
      const startDay = randInt(rng, 10, HISTORY_DAYS - 20);
      shocks.set(id, { startDay, endDay: startDay + randInt(rng, 7, 20), extraDelayDays: randInt(rng, 5, 12) });
    }
  }
  const specialtyPharmacies = new Set(['ph1', 'ph4', 'ph11']);

  let inventoryCount = 0;
  let demandRows: Prisma.MedicineDemandHistoryCreateManyInput[] = [];
  let demandCount = 0;
  const inventoryHistoryRows: Prisma.InventoryHistoryCreateManyInput[] = [];
  const lowStockForDemoOwner: string[] = [];

  const flushDemand = async () => {
    if (demandRows.length === 0) return;
    await prisma.medicineDemandHistory.createMany({ data: demandRows });
    demandCount += demandRows.length;
    demandRows = [];
  };

  for (const p of pharmacies.filter((ph) => ph.status === 'APPROVED')) {
    const pharmacyId = pharmacyIds.get(p.key)!;
    const ownerId = userId(p.ownerKey);
    const pharmacyScale = uniform(rng, 0.6, 1.4);

    for (const { id: medicineId, seed } of medicineRecords) {
      const stockProbability = seed.isRare ? (specialtyPharmacies.has(p.key) ? 0.75 : 0.15) : 0.85;
      if (rng() > stockProbability) continue;

      const baseDemand = seed.popularity * pharmacyScale;
      const sim = simulateInventory(rng, {
        days: HISTORY_DAYS,
        startDate: historyStart,
        baseDemand,
        peakMonths: seed.peakMonths ?? [],
        isRare: seed.isRare,
        shock: shocks.get(medicineId),
      });

      const price = new Prisma.Decimal((seed.basePrice * uniform(rng, 0.92, 1.08)).toFixed(2));
      const lowStockThreshold = Math.max(seed.isRare ? 1 : 5, Math.ceil(baseDemand * 3));
      const verifiedAt = hoursAgo(randomVerificationAgeHours());
      const expiryMonths = rng() < 0.05 ? 1 : randInt(rng, 6, 24);
      const expiryDate = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth() + expiryMonths, 1));

      const inventory = await prisma.pharmacyInventory.create({
        data: {
          pharmacyId,
          medicineId,
          quantity: sim.finalStock,
          price,
          batchNumber: `DB${randInt(rng, 10000, 99999)}`,
          expiryDate,
          isAvailable: rng() > 0.03,
          lowStockThreshold,
          lastVerifiedAt: verifiedAt,
          updatedById: ownerId,
        },
      });
      inventoryCount += 1;

      if (p.ownerKey === 'pharmacy' && sim.finalStock <= lowStockThreshold) {
        lowStockForDemoOwner.push(`${seed.name} at ${p.name} (${sim.finalStock} left)`);
      }

      // Inventory history: initial record and every restock in the last 30 days.
      inventoryHistoryRows.push({
        inventoryId: inventory.id,
        pharmacyId,
        medicineId,
        changeType: InventoryChangeType.CREATED,
        previousQuantity: null,
        newQuantity: sim.records[0].openingStock,
        newPrice: price,
        note: 'Initial stock (demo seed)',
        changedById: ownerId,
        createdAt: historyStart,
      });
      for (const record of sim.records) {
        if (record.restockQuantity > 0 && todayUtc.getTime() - record.date.getTime() <= 30 * DAY_MS) {
          inventoryHistoryRows.push({
            inventoryId: inventory.id,
            pharmacyId,
            medicineId,
            changeType: InventoryChangeType.RESTOCK,
            previousQuantity: record.openingStock,
            newQuantity: record.openingStock + record.restockQuantity,
            note: 'Restock received (demo seed)',
            changedById: ownerId,
            createdAt: new Date(record.date.getTime() + 9 * HOUR_MS),
          });
        }
      }

      for (const record of sim.records) {
        demandRows.push({ pharmacyId, medicineId, ...record, isSynthetic: true });
      }
      if (demandRows.length >= 5000) await flushDemand();
    }
  }
  await flushDemand();
  await prisma.inventoryHistory.createMany({ data: inventoryHistoryRows });
  console.log(`[seed] inventory rows: ${inventoryCount}, inventory history: ${inventoryHistoryRows.length}, demand history: ${demandCount}`);

  // ── Blood inventory ──
  const bloodBaseline: Record<BloodGroup, number> = {
    O_POS: 30, B_POS: 28, A_POS: 22, AB_POS: 8, O_NEG: 4, B_NEG: 3, A_NEG: 3, AB_NEG: 1,
  };
  let bloodRows = 0;
  for (const b of bloodBanks.filter((bank) => bank.status === 'APPROVED')) {
    const bloodBankId = bloodBankIds.get(b.key)!;
    const operatorId = userId(b.ownerKey);
    const scale = uniform(rng, 0.5, 1.5);
    for (const group of Object.values(BloodGroup)) {
      const units = rng() < 0.12 ? 0 : poisson(rng, bloodBaseline[group] * scale);
      const verifiedAt = hoursAgo(rng() < 0.8 ? uniform(rng, 0.5, 18) : uniform(rng, 30, 72));
      const created = await prisma.bloodInventory.create({
        data: { bloodBankId, bloodGroup: group, units, lastVerifiedAt: verifiedAt, updatedById: operatorId },
      });
      const previous = Math.max(0, units + randInt(rng, -4, 6));
      await prisma.bloodInventoryHistory.create({
        data: {
          bloodInventoryId: created.id,
          previousUnits: previous,
          newUnits: units,
          note: 'Daily stock reconciliation (demo seed)',
          changedById: operatorId,
          createdAt: verifiedAt,
        },
      });
      bloodRows += 1;
    }
  }
  console.log(`[seed] blood inventory rows: ${bloodRows}`);

  // ── Hospital beds ──
  const bedCategoryIds = new Map<string, number>();
  for (const category of bedCategories) {
    const created = await prisma.bedCategory.create({ data: category });
    bedCategoryIds.set(category.name, created.id);
  }
  let bedRows = 0;
  for (const h of hospitals.filter((hospital) => hospital.status === 'APPROVED')) {
    const hospitalId = hospitalIds.get(h.key)!;
    const operatorId = userId(h.ownerKey);
    const categoriesForHospital = h.hasEmergencyDept
      ? ['General', 'Emergency', 'ICU', 'Isolation', ...(rng() < 0.5 ? ['Pediatric'] : [])]
      : ['General', 'Pediatric', 'Maternity'];
    for (const categoryName of categoriesForHospital) {
      const totalByCategory: Record<string, [number, number]> = {
        General: [60, 180], Emergency: [10, 30], ICU: [8, 24], Isolation: [4, 12], Pediatric: [10, 40], Maternity: [12, 40],
      };
      const [min, max] = totalByCategory[categoryName];
      const totalBeds = randInt(rng, min, max);
      const occupiedBeds = Math.min(totalBeds, Math.round(totalBeds * uniform(rng, 0.55, 1)));
      const availableBeds = totalBeds - occupiedBeds;
      const updatedAt = hoursAgo(rng() < 0.8 ? uniform(rng, 0.2, 10) : uniform(rng, 14, 40));
      const bed = await prisma.hospitalBed.create({
        data: {
          hospitalId,
          categoryId: bedCategoryIds.get(categoryName)!,
          totalBeds,
          occupiedBeds,
          availableBeds,
          lastUpdatedAt: updatedAt,
          updatedById: operatorId,
        },
      });
      const prevOccupied = Math.min(totalBeds, Math.max(0, occupiedBeds + randInt(rng, -3, 3)));
      await prisma.hospitalBedHistory.create({
        data: {
          hospitalBedId: bed.id,
          previousTotal: totalBeds,
          previousOccupied: prevOccupied,
          previousAvailable: totalBeds - prevOccupied,
          newTotal: totalBeds,
          newOccupied: occupiedBeds,
          newAvailable: availableBeds,
          note: 'Shift update (demo seed)',
          changedById: operatorId,
          createdAt: updatedAt,
        },
      });
      bedRows += 1;
    }
  }
  console.log(`[seed] hospital bed rows: ${bedRows}`);

  // ── Search logs (last 30 days, weighted by popularity) ──
  const searchRows: Prisma.MedicineSearchLogCreateManyInput[] = [];
  const totalPopularity = medicineRecords.reduce((sum, m) => sum + Math.max(m.seed.popularity, 1), 0);
  for (let i = 0; i < 600; i += 1) {
    let pick = rng() * totalPopularity;
    const chosen = medicineRecords.find((m) => (pick -= Math.max(m.seed.popularity, 1)) <= 0) ?? medicineRecords[0];
    const searcher = rng() < 0.2 ? userId('user') : rng() < 0.3 ? userId('user2') : null;
    searchRows.push({
      userId: searcher,
      medicineId: chosen.id,
      query: rng() < 0.5 ? chosen.seed.genericName : chosen.seed.brandName,
      searchType: chosen.seed.isRare ? SearchType.RARE : SearchType.STANDARD,
      resultsCount: randInt(rng, 0, 9),
      createdAt: hoursAgo(uniform(rng, 0.1, 30 * 24)),
    });
  }
  await prisma.medicineSearchLog.createMany({ data: searchRows });

  // ── Favourites, notifications, audit logs ──
  await prisma.favorite.createMany({
    data: [
      { userId: userId('user'), pharmacyId: pharmacyIds.get('ph1')! },
      { userId: userId('user'), pharmacyId: pharmacyIds.get('ph3')! },
    ],
  });

  const notifications: Prisma.NotificationCreateManyInput[] = [
    { userId: userId('pharmacy'), type: NotificationType.APPROVAL_STATUS, title: 'Pharmacy approved', message: `${pharmacies[0].name} was approved by an administrator.`, createdAt: reviewDate },
    { userId: userId('pharmacy'), type: NotificationType.APPROVAL_STATUS, title: 'Pharmacy approved', message: `${pharmacies[1].name} was approved by an administrator.`, createdAt: reviewDate },
    { userId: userId('pharmacy'), type: NotificationType.APPROVAL_STATUS, title: 'Registration submitted', message: `${pharmacies[11].name} is awaiting administrator approval.` },
    ...lowStockForDemoOwner.slice(0, 5).map((item) => ({
      userId: userId('pharmacy'),
      type: NotificationType.RESTOCK_NEEDED,
      title: 'Restock needed',
      message: `Stock is at or below the low-stock threshold: ${item}.`,
    })),
  ];
  await prisma.notification.createMany({ data: notifications });

  const auditRows: Prisma.AuditLogCreateManyInput[] = [
    ...pharmacies.filter((p) => p.status === 'APPROVED').map((p) => ({ entityType: 'pharmacy', entityId: String(pharmacyIds.get(p.key)) })),
    ...hospitals.filter((h) => h.status === 'APPROVED').map((h) => ({ entityType: 'hospital', entityId: String(hospitalIds.get(h.key)) })),
    ...bloodBanks.filter((b) => b.status === 'APPROVED').map((b) => ({ entityType: 'blood_bank', entityId: String(bloodBankIds.get(b.key)) })),
  ].map((row) => ({ ...row, actorId: adminId, action: 'FACILITY_APPROVED', details: { source: 'demo-seed' }, createdAt: reviewDate }));
  auditRows.push({ actorId: null, action: 'DEMO_SEED_LOADED', entityType: 'system', details: { historyDays: HISTORY_DAYS } });
  await prisma.auditLog.createMany({ data: auditRows });

  console.log('[seed] done. Demo accounts use the development password documented in README.md');
}

main()
  .catch((error) => {
    console.error('[seed] failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
