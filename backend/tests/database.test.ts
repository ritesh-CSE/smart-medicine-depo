import { afterAll, describe, expect, it } from 'vitest';
import { BloodGroup, Prisma } from '@prisma/client';
import bcrypt from 'bcrypt';
import { prisma } from '../src/lib/prisma';

afterAll(async () => {
  await prisma.$disconnect();
});

class Rollback extends Error {}

/** Run work inside a transaction that is always rolled back, keeping the seed intact. */
async function inRolledBackTransaction(work: (tx: Prisma.TransactionClient) => Promise<void>) {
  await expect(
    prisma.$transaction(async (tx) => {
      await work(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

describe('demo seed data', () => {
  it('meets the minimum demo data requirements', async () => {
    const [medicines, pharmacies, hospitals, bloodBanks] = await Promise.all([
      prisma.medicine.count(),
      prisma.pharmacy.count({ where: { status: 'APPROVED' } }),
      prisma.hospital.count({ where: { status: 'APPROVED' } }),
      prisma.bloodBank.count({ where: { status: 'APPROVED' } }),
    ]);
    expect(medicines).toBeGreaterThanOrEqual(20);
    expect(pharmacies).toBeGreaterThanOrEqual(10);
    expect(hospitals).toBeGreaterThanOrEqual(5);
    expect(bloodBanks).toBeGreaterThanOrEqual(5);
    expect(await prisma.medicine.count({ where: { isRare: true } })).toBeGreaterThan(0);
  });

  it('has pending registrations for the admin approval workflow', async () => {
    expect(await prisma.pharmacy.count({ where: { status: 'PENDING' } })).toBeGreaterThan(0);
    expect(await prisma.hospital.count({ where: { status: 'PENDING' } })).toBeGreaterThan(0);
    expect(await prisma.bloodBank.count({ where: { status: 'PENDING' } })).toBeGreaterThan(0);
  });

  it('marks every seeded facility as demo data with an unverified location', async () => {
    // Scoped to seeded facilities (all named "Demo …"): other test files register real, non-demo facilities.
    const seeded = { name: { startsWith: 'Demo ' } };
    expect(await prisma.pharmacy.count({ where: seeded })).toBeGreaterThanOrEqual(12);
    const notDemo = await Promise.all([
      prisma.pharmacy.count({ where: { ...seeded, OR: [{ isDemo: false }, { locationVerified: true }] } }),
      prisma.hospital.count({ where: { ...seeded, OR: [{ isDemo: false }, { locationVerified: true }] } }),
      prisma.bloodBank.count({ where: { ...seeded, OR: [{ isDemo: false }, { locationVerified: true }] } }),
    ]);
    expect(notDemo).toEqual([0, 0, 0]);
  });

  it('marks all demand history as synthetic', async () => {
    expect(await prisma.medicineDemandHistory.count()).toBeGreaterThan(1000);
    expect(await prisma.medicineDemandHistory.count({ where: { isSynthetic: false } })).toBe(0);
  });

  it('stores all eight blood groups for every approved blood bank', async () => {
    const banks = await prisma.bloodBank.findMany({ where: { status: 'APPROVED' }, include: { inventory: true } });
    for (const bank of banks) {
      expect(new Set(bank.inventory.map((row) => row.bloodGroup))).toEqual(new Set(Object.values(BloodGroup)));
    }
  });

  it('keeps hospital bed counts consistent', async () => {
    const beds = await prisma.hospitalBed.findMany();
    expect(beds.length).toBeGreaterThan(0);
    for (const bed of beds) {
      expect(bed.availableBeds + bed.occupiedBeds).toBe(bed.totalBeds);
      expect(bed.availableBeds).toBeGreaterThanOrEqual(0);
    }
  });

  it('includes stale inventory to exercise freshness rules', async () => {
    const staleCutoff = new Date(Date.now() - 72 * 60 * 60 * 1000);
    expect(await prisma.pharmacyInventory.count({ where: { lastVerifiedAt: { lt: staleCutoff } } })).toBeGreaterThan(0);
  });

  it('stores bcrypt password hashes, never plain text', async () => {
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@demo.local' } });
    expect(admin.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(await bcrypt.compare('Demo@12345', admin.passwordHash)).toBe(true);
  });
});

describe('database integrity constraints', () => {
  it('rejects negative inventory quantity (CHECK constraint)', async () => {
    const row = await prisma.pharmacyInventory.findFirstOrThrow();
    await expect(prisma.pharmacyInventory.update({ where: { id: row.id }, data: { quantity: -1 } })).rejects.toThrow(
      /chk_inventory_quantity_non_negative/,
    );
  });

  it('rejects inconsistent bed totals (CHECK constraint)', async () => {
    const bed = await prisma.hospitalBed.findFirstOrThrow();
    await expect(
      prisma.hospitalBed.update({ where: { id: bed.id }, data: { availableBeds: bed.availableBeds + 1 } }),
    ).rejects.toThrow(/chk_beds_consistent/);
  });

  it('rejects negative blood units (CHECK constraint)', async () => {
    const row = await prisma.bloodInventory.findFirstOrThrow();
    await expect(prisma.bloodInventory.update({ where: { id: row.id }, data: { units: -5 } })).rejects.toThrow(
      /chk_blood_units_non_negative/,
    );
  });

  it('prevents duplicate inventory rows for the same pharmacy and medicine', async () => {
    const row = await prisma.pharmacyInventory.findFirstOrThrow();
    await expect(
      prisma.pharmacyInventory.create({
        data: { pharmacyId: row.pharmacyId, medicineId: row.medicineId, quantity: 1, price: 1 },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rolls back every write in a failed transaction', async () => {
    const row = await prisma.pharmacyInventory.findFirstOrThrow();
    const historyBefore = await prisma.inventoryHistory.count({ where: { inventoryId: row.id } });

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.pharmacyInventory.update({ where: { id: row.id }, data: { quantity: row.quantity + 50 } });
        await tx.inventoryHistory.create({
          data: {
            inventoryId: row.id,
            pharmacyId: row.pharmacyId,
            medicineId: row.medicineId,
            changeType: 'RESTOCK',
            previousQuantity: row.quantity,
            newQuantity: row.quantity + 50,
          },
        });
        // Second write violates the CHECK constraint, so the whole transaction must roll back.
        await tx.pharmacyInventory.update({ where: { id: row.id }, data: { quantity: -1 } });
      }),
    ).rejects.toThrow();

    const after = await prisma.pharmacyInventory.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.quantity).toBe(row.quantity);
    expect(await prisma.inventoryHistory.count({ where: { inventoryId: row.id } })).toBe(historyBefore);
  });

  it('cascades pharmacy deletion to its inventory and favourites', async () => {
    const pharmacy = await prisma.pharmacy.findFirstOrThrow({ where: { inventory: { some: {} } } });
    await inRolledBackTransaction(async (tx) => {
      await tx.pharmacy.delete({ where: { id: pharmacy.id } });
      expect(await tx.pharmacyInventory.count({ where: { pharmacyId: pharmacy.id } })).toBe(0);
      expect(await tx.favorite.count({ where: { pharmacyId: pharmacy.id } })).toBe(0);
    });
    // Rolled back: the pharmacy still exists.
    expect(await prisma.pharmacy.count({ where: { id: pharmacy.id } })).toBe(1);
  });

  it('blocks deleting a medicine that is still stocked (RESTRICT)', async () => {
    const stocked = await prisma.pharmacyInventory.findFirstOrThrow();
    await expect(prisma.medicine.delete({ where: { id: stocked.medicineId } })).rejects.toThrow();
  });
});
