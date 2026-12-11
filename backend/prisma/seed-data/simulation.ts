/**
 * Deterministic synthetic demand / inventory simulation used to seed
 * medicine_demand_history. ALL OUTPUT IS SYNTHETIC DEMONSTRATION DATA.
 *
 * Model (per pharmacy x medicine, one step per day):
 *   demand_t   ~ Poisson(base * seasonal(month) * weekday(t))
 *   sold_t     = min(stock_t, demand_t)
 *   stockout_t = demand_t > stock_t           (unmet demand that day)
 *   A periodic-review (s, S) reorder policy places an order when stock <= s;
 *   it arrives after a lead time plus a random supplier delay. Medicines can
 *   also experience a market-wide "supply shock" window during which all
 *   orders are delayed further.
 *
 * Because stockouts emerge from depleting stock, demand pressure and supply
 * delays, the shortage labels later derived from this data are causally tied to
 * the features (stock level, depletion rate, days since restock, ...), rather
 * than being random noise.
 */

export type Rng = () => number;

/** Mulberry32: tiny seeded PRNG so every seed run produces identical data. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const uniform = (rng: Rng, min: number, max: number) => min + (max - min) * rng();
export const randInt = (rng: Rng, min: number, max: number) => Math.floor(uniform(rng, min, max + 1));

function gaussian(rng: Rng) {
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function poisson(rng: Rng, lambda: number): number {
  if (lambda <= 0) return 0;
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * gaussian(rng)));
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= rng();
  } while (p > limit);
  return k - 1;
}

export interface SupplyShock {
  startDay: number;
  endDay: number;
  extraDelayDays: number;
}

export interface SimulationParams {
  days: number;
  startDate: Date; // UTC midnight of day 0
  baseDemand: number;
  peakMonths: number[];
  isRare: boolean;
  shock?: SupplyShock;
}

export interface DailyRecord {
  date: Date;
  openingStock: number;
  unitsDemanded: number;
  unitsSold: number;
  restockQuantity: number;
  closingStock: number;
  searchCount: number;
  stockout: boolean;
}

export interface SimulationResult {
  records: DailyRecord[];
  finalStock: number;
  reorderPoint: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function simulateInventory(rng: Rng, params: SimulationParams): SimulationResult {
  const { days, startDate, baseDemand, peakMonths, isRare, shock } = params;

  const leadTime = isRare ? randInt(rng, 6, 14) : randInt(rng, 2, 4);
  const reorderPoint = Math.max(isRare ? 1 : 3, Math.ceil(baseDemand * (leadTime + 2)));
  const orderUpTo = Math.max(isRare ? 4 : 10, Math.ceil(baseDemand * (leadTime + 14)));
  const supplierDelayProbability = isRare ? 0.25 : 0.04;

  let stock = Math.round(orderUpTo * uniform(rng, 0.5, 1));
  let pending: { arrivalDay: number; quantity: number } | null = null;
  const records: DailyRecord[] = [];

  for (let day = 0; day < days; day += 1) {
    const date = new Date(startDate.getTime() + day * DAY_MS);
    const month = date.getUTCMonth() + 1;
    const seasonal = peakMonths.includes(month) ? 1.5 : 1;
    const weekday = date.getUTCDay() === 0 ? 0.75 : 1;

    const openingStock = stock;
    let restockQuantity = 0;
    if (pending && pending.arrivalDay === day) {
      restockQuantity = pending.quantity;
      stock += restockQuantity;
      pending = null;
    }

    const unitsDemanded = poisson(rng, baseDemand * seasonal * weekday);
    const unitsSold = Math.min(stock, unitsDemanded);
    const stockout = unitsDemanded > stock;
    stock -= unitsSold;

    if (!pending && stock <= reorderPoint) {
      let delay = rng() < supplierDelayProbability ? randInt(rng, 3, isRare ? 15 : 6) : 0;
      if (shock && day >= shock.startDay && day <= shock.endDay) delay += shock.extraDelayDays;
      pending = { arrivalDay: day + leadTime + delay, quantity: Math.max(1, orderUpTo - stock) };
    }

    // People search more when a medicine is hard to find.
    const searchLambda = baseDemand * 0.15 + (stockout ? 2 : 0) + (stock <= reorderPoint ? 0.5 : 0);
    const searchCount = poisson(rng, searchLambda);

    records.push({
      date,
      openingStock,
      unitsDemanded,
      unitsSold,
      restockQuantity,
      closingStock: stock,
      searchCount,
      stockout,
    });
  }

  return { records, finalStock: stock, reorderPoint };
}
