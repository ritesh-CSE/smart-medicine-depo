import type { StockStatus } from '../../types/api';

/** Best-first ordering used to colour a pharmacy pin by its most useful status. */
export const statusOrder: Record<StockStatus, number> = { IN_STOCK: 0, LOW_STOCK: 1, UNVERIFIED_STALE: 2, OUT_OF_STOCK: 3 };
