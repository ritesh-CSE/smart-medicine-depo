import { describe, expect, it } from 'vitest';
import { classifyFreshness, classifyStock, summariseStock } from '../src/modules/inventory/stockStatus';

const now = new Date('2026-12-04T12:00:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000);
const config = { freshHours: 24, staleHours: 72 };
const base = { quantity: 50, lowStockThreshold: 10, isAvailable: true, lastVerifiedAt: hoursAgo(1) };

describe('stock freshness rules', () => {
  it('classifies verification age into FRESH / AGING / STALE', () => {
    expect(classifyFreshness(hoursAgo(1), now, config)).toBe('FRESH');
    expect(classifyFreshness(hoursAgo(24), now, config)).toBe('FRESH');
    expect(classifyFreshness(hoursAgo(25), now, config)).toBe('AGING');
    expect(classifyFreshness(hoursAgo(72), now, config)).toBe('AGING');
    expect(classifyFreshness(hoursAgo(73), now, config)).toBe('STALE');
  });

  it('derives IN_STOCK, LOW_STOCK and OUT_OF_STOCK for fresh data', () => {
    expect(classifyStock(base, now, config).status).toBe('IN_STOCK');
    expect(classifyStock({ ...base, quantity: 10 }, now, config).status).toBe('LOW_STOCK');
    expect(classifyStock({ ...base, quantity: 0 }, now, config).status).toBe('OUT_OF_STOCK');
    expect(classifyStock({ ...base, isAvailable: false }, now, config).status).toBe('OUT_OF_STOCK');
  });

  it('never reports stale data as live stock, whatever the quantity', () => {
    expect(classifyStock({ ...base, quantity: 500, lastVerifiedAt: hoursAgo(100) }, now, config)).toMatchObject({
      status: 'UNVERIFIED_STALE',
      freshness: 'STALE',
    });
  });

  it('keeps the status for ageing data but flags it', () => {
    expect(classifyStock({ ...base, lastVerifiedAt: hoursAgo(30) }, now, config)).toMatchObject({ status: 'IN_STOCK', freshness: 'AGING' });
  });

  it('treats an expired batch as out of stock and flags batches expiring soon', () => {
    const expired = classifyStock({ ...base, expiryDate: new Date('2026-12-03T00:00:00Z') }, now, config);
    expect(expired).toMatchObject({ status: 'OUT_OF_STOCK', expired: true });
    // A DATE expiry is valid through the end of that day.
    expect(classifyStock({ ...base, expiryDate: new Date('2026-12-04T00:00:00Z') }, now, config)).toMatchObject({ status: 'IN_STOCK', expired: false, expiringSoon: true });
    expect(classifyStock({ ...base, expiryDate: new Date('2027-06-01T00:00:00Z') }, now, config)).toMatchObject({ expired: false, expiringSoon: false });
    expect(classifyStock({ ...base, expiryDate: null }, now, config)).toMatchObject({ expired: false, expiringSoon: false });
  });

  it('summarises a list of stock rows', () => {
    const summary = summariseStock(
      [base, { ...base, quantity: 2 }, { ...base, quantity: 0 }, { ...base, lastVerifiedAt: hoursAgo(200) }],
      now,
      config,
    );
    expect(summary).toEqual({ totalItems: 4, IN_STOCK: 1, LOW_STOCK: 1, OUT_OF_STOCK: 1, UNVERIFIED_STALE: 1 });
  });
});
