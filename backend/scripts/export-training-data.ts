/**
 * Exports medicine_demand_history (joined with medicine attributes and the
 * inventory's low-stock threshold) to ml-service/data/demand_history.csv for
 * the training pipeline. Database credentials stay in the backend; the ML
 * service never connects to MySQL.
 *
 *   npm run ml:export            (writes ../ml-service/data/demand_history.csv)
 *   npm run ml:export -- out.csv (custom output path)
 */
import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { prisma } from '../src/lib/prisma';

export const CSV_COLUMNS = [
  'pharmacy_id', 'medicine_id', 'date', 'opening_stock', 'units_demanded', 'units_sold', 'restock_quantity',
  'closing_stock', 'search_count', 'stockout', 'is_rare', 'requires_prescription', 'category_id', 'low_stock_threshold', 'is_synthetic',
] as const;

async function main() {
  const out = resolve(process.argv[2] ?? resolve(__dirname, '../../ml-service/data/demand_history.csv'));
  mkdirSync(dirname(out), { recursive: true });

  const medicines = new Map(
    (await prisma.medicine.findMany({ select: { id: true, isRare: true, requiresPrescription: true, categoryId: true } })).map((m) => [m.id, m]),
  );
  const thresholds = new Map(
    (await prisma.pharmacyInventory.findMany({ select: { pharmacyId: true, medicineId: true, lowStockThreshold: true } })).map((i) => [
      `${i.pharmacyId}:${i.medicineId}`,
      i.lowStockThreshold,
    ]),
  );

  const stream = createWriteStream(out, { encoding: 'utf8' });
  stream.write(`${CSV_COLUMNS.join(',')}\n`);
  let cursor = 0;
  let rows = 0;
  for (;;) {
    const batch = await prisma.medicineDemandHistory.findMany({ where: { id: { gt: cursor } }, orderBy: { id: 'asc' }, take: 20_000 });
    if (batch.length === 0) break;
    for (const r of batch) {
      const m = medicines.get(r.medicineId);
      if (!m) continue;
      const line = [
        r.pharmacyId, r.medicineId, r.date.toISOString().slice(0, 10), r.openingStock, r.unitsDemanded, r.unitsSold, r.restockQuantity,
        r.closingStock, r.searchCount, r.stockout ? 1 : 0, m.isRare ? 1 : 0, m.requiresPrescription ? 1 : 0, m.categoryId,
        thresholds.get(`${r.pharmacyId}:${r.medicineId}`) ?? 10, r.isSynthetic ? 1 : 0,
      ];
      stream.write(`${line.join(',')}\n`);
      rows += 1;
    }
    cursor = batch[batch.length - 1].id;
  }
  await new Promise<void>((done, fail) => stream.end((err?: Error | null) => (err ? fail(err) : done())));
  console.log(`[ml:export] wrote ${rows} rows to ${out}`);
}

main()
  .catch((error) => {
    console.error('[ml:export] failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
