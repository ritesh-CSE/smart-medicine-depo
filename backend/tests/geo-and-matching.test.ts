import { describe, expect, it } from 'vitest';
import { distanceKm, haversineKm } from '../src/lib/geo';
import { matchScore, matchedField } from '../src/modules/medicines/medicineMatch';
import { deriveChangeType } from '../src/modules/inventory/inventory.routes';

describe('haversine distance', () => {
  it('is zero for the same point and symmetric', () => {
    const a = { latitude: 23.0365, longitude: 72.5611 };
    const b = { latitude: 22.9962, longitude: 72.603 };
    expect(haversineKm(a, a)).toBe(0);
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 10);
  });

  it('matches known great-circle distances', () => {
    // One degree of latitude is ~111.2 km.
    expect(haversineKm({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 })).toBeCloseTo(111.19, 1);
    // Ahmedabad -> Mumbai is roughly 440 km as the crow flies.
    const km = haversineKm({ latitude: 23.0225, longitude: 72.5714 }, { latitude: 19.076, longitude: 72.8777 });
    expect(km).toBeGreaterThan(430);
    expect(km).toBeLessThan(450);
  });

  it('returns null without an origin and rounds to 2 decimals', () => {
    expect(distanceKm(null, { latitude: 1, longitude: 1 })).toBeNull();
    const d = distanceKm({ latitude: 23, longitude: 72 }, { latitude: 23.1, longitude: 72.1 })!;
    expect(Number.isInteger(d * 100)).toBe(true);
  });
});

describe('medicine text matching', () => {
  const med = { name: 'Calpar 500 Tablet', brandName: 'Calpar 500', genericName: 'Paracetamol' };
  it('ranks exact < prefix < word prefix < contains', () => {
    expect(matchScore(med, 'paracetamol')).toBe(0);
    expect(matchScore(med, 'CALP')).toBe(1);
    expect(matchScore(med, '500')).toBe(2);
    expect(matchScore(med, 'acetam')).toBe(3);
  });
  it('reports which field matched', () => {
    expect(matchedField(med, 'calpar')).toBe('brand');
    expect(matchedField(med, 'paracet')).toBe('generic');
  });
});

describe('inventory change type', () => {
  const before = { quantity: 20, price: 10, isAvailable: true, batchNumber: 'B1', expiryDate: null };
  it('derives the most meaningful change', () => {
    expect(deriveChangeType(before, { isAvailable: false })).toBe('MARKED_UNAVAILABLE');
    expect(deriveChangeType({ ...before, isAvailable: false }, { isAvailable: true })).toBe('MARKED_AVAILABLE');
    expect(deriveChangeType(before, { quantity: 50 })).toBe('RESTOCK');
    expect(deriveChangeType(before, { quantity: 5 })).toBe('QUANTITY_ADJUSTMENT');
    expect(deriveChangeType(before, { price: 12.5 })).toBe('PRICE_CHANGE');
    expect(deriveChangeType(before, { batchNumber: 'B2' })).toBe('BATCH_UPDATE');
    expect(deriveChangeType(before, { expiryDate: new Date('2027-01-01') })).toBe('BATCH_UPDATE');
    expect(deriveChangeType(before, { quantity: 20 })).toBe('VERIFIED');
  });
});
