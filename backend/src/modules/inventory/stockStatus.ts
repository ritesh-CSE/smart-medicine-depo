import { env } from '../../config/env';

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'UNVERIFIED_STALE';
export type Freshness = 'FRESH' | 'AGING' | 'STALE';

export interface FreshnessConfig {
  freshHours: number;
  staleHours: number;
}

export const defaultStockFreshness = (): FreshnessConfig => ({
  freshHours: env.STOCK_FRESH_HOURS,
  staleHours: env.STOCK_STALE_HOURS,
});

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
export const EXPIRY_WARNING_DAYS = 30;

/**
 * FRESH : verified within freshHours            -> shown as confirmed
 * AGING : between freshHours and staleHours     -> shown, with a "verify with pharmacy" hint
 * STALE : older than staleHours                 -> never shown as live stock
 */
export function classifyFreshness(lastVerifiedAt: Date, now: Date, config: FreshnessConfig): Freshness {
  const ageHours = (now.getTime() - lastVerifiedAt.getTime()) / HOUR_MS;
  if (ageHours > config.staleHours) return 'STALE';
  if (ageHours > config.freshHours) return 'AGING';
  return 'FRESH';
}

export interface StockInput {
  quantity: number;
  lowStockThreshold: number;
  isAvailable: boolean;
  lastVerifiedAt: Date;
  expiryDate?: Date | null;
}

export interface StockClassification {
  status: StockStatus;
  freshness: Freshness;
  /** The batch has passed its expiry date and is never counted as available. */
  expired: boolean;
  /** The batch expires within EXPIRY_WARNING_DAYS. */
  expiringSoon: boolean;
}

/** An expiry date stored as a DATE is valid through the end of that day. */
function expiryFlags(expiryDate: Date | null | undefined, now: Date) {
  if (!expiryDate) return { expired: false, expiringSoon: false };
  const endOfExpiryDay = expiryDate.getTime() + DAY_MS;
  return {
    expired: endOfExpiryDay <= now.getTime(),
    expiringSoon: endOfExpiryDay > now.getTime() && endOfExpiryDay - now.getTime() <= EXPIRY_WARNING_DAYS * DAY_MS,
  };
}

/**
 * Derives the user-facing status.
 *  1. Stale data is always UNVERIFIED_STALE, whatever the quantity.
 *  2. Marked unavailable, zero quantity or expired batch -> OUT_OF_STOCK.
 *  3. Quantity at or below the low-stock threshold -> LOW_STOCK.
 */
export function classifyStock(
  item: StockInput,
  now: Date = new Date(),
  config: FreshnessConfig = defaultStockFreshness(),
): StockClassification {
  const freshness = classifyFreshness(item.lastVerifiedAt, now, config);
  const { expired, expiringSoon } = expiryFlags(item.expiryDate, now);
  let status: StockStatus;
  if (freshness === 'STALE') status = 'UNVERIFIED_STALE';
  else if (!item.isAvailable || item.quantity <= 0 || expired) status = 'OUT_OF_STOCK';
  else if (item.quantity <= item.lowStockThreshold) status = 'LOW_STOCK';
  else status = 'IN_STOCK';
  return { status, freshness, expired, expiringSoon };
}

export function summariseStock(items: StockInput[], now = new Date(), config = defaultStockFreshness()) {
  const summary: Record<StockStatus, number> = { IN_STOCK: 0, LOW_STOCK: 0, OUT_OF_STOCK: 0, UNVERIFIED_STALE: 0 };
  for (const item of items) summary[classifyStock(item, now, config).status] += 1;
  return { totalItems: items.length, ...summary };
}

/** Ordering used by search ranking: confirmed availability first, stale before definitely-out. */
export const statusRank: Record<StockStatus, number> = { IN_STOCK: 0, LOW_STOCK: 1, UNVERIFIED_STALE: 2, OUT_OF_STOCK: 3 };
