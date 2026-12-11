import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { boundingBox, haversineKm } from '../src/lib/geo';

const app = createApp();
const navrangpura = { lat: 23.0365, lng: 72.5611 };

afterAll(async () => {
  await prisma.$disconnect();
});

describe('bounding box prefilter', () => {
  it('contains every point on the radius circle', () => {
    const center = { latitude: 23.0365, longitude: 72.5611 };
    const box = boundingBox(center, 10);
    for (let bearing = 0; bearing < 360; bearing += 15) {
      // Step outwards along each bearing until 10 km, then check the point is inside the box.
      const rad = (bearing * Math.PI) / 180;
      const p = { latitude: center.latitude + (9.99 / 111.195) * Math.cos(rad), longitude: center.longitude + (9.99 / (111.195 * Math.cos((center.latitude * Math.PI) / 180))) * Math.sin(rad) };
      expect(haversineKm(center, p)).toBeLessThanOrEqual(10.05);
      expect(p.latitude).toBeGreaterThanOrEqual(box.minLat);
      expect(p.latitude).toBeLessThanOrEqual(box.maxLat);
      expect(p.longitude).toBeGreaterThanOrEqual(box.minLng);
      expect(p.longitude).toBeLessThanOrEqual(box.maxLng);
    }
  });

  it('clamps at the poles and the antimeridian', () => {
    const polar = boundingBox({ latitude: 89.99, longitude: 179.9 }, 50);
    expect(polar.maxLat).toBeLessThanOrEqual(90);
    expect(polar.maxLng).toBeLessThanOrEqual(180);
    expect(polar.minLng).toBeGreaterThanOrEqual(-180);
  });
});

describe('nearby facilities', () => {
  it('requires a location', async () => {
    expect((await request(app).get('/api/locator/nearby')).status).toBe(400);
    expect((await request(app).get('/api/locator/nearby').query({ lat: 100, lng: 72 })).status).toBe(400);
  });

  it('returns approved facilities of every type, nearest first, within the radius', async () => {
    const res = await request(app).get('/api/locator/nearby').query({ ...navrangpura, radiusKm: 10 });
    expect(res.status).toBe(200);
    const items = res.body.data as { type: string; distanceKm: number; id: number }[];
    expect(items.length).toBeGreaterThan(5);
    expect(new Set(items.map((i) => i.type))).toEqual(new Set(['pharmacy', 'hospital', 'blood_bank']));
    expect(items.every((i) => i.distanceKm <= 10)).toBe(true);
    expect(items.map((i) => i.distanceKm)).toEqual([...items.map((i) => i.distanceKm)].sort((a, b) => a - b));
    expect(res.body.meta.distanceNote).toMatch(/straight-line/i);

    const pending = await prisma.pharmacy.findMany({ where: { status: { not: 'APPROVED' } }, select: { id: true } });
    const pendingIds = new Set(pending.map((p) => p.id));
    expect(items.some((i) => i.type === 'pharmacy' && pendingIds.has(i.id))).toBe(false);
  });

  it('agrees with a brute-force Haversine scan of approved pharmacies', async () => {
    const res = await request(app).get('/api/locator/nearby').query({ ...navrangpura, radiusKm: 4, types: 'pharmacy', limit: 200 });
    const all = await prisma.pharmacy.findMany({ where: { status: 'APPROVED' } });
    const expected = all.filter((p) => haversineKm({ latitude: navrangpura.lat, longitude: navrangpura.lng }, p) <= 4).map((p) => p.id).sort();
    expect(res.body.data.map((i: { id: number }) => i.id).sort()).toEqual(expected);
    expect(res.body.data.every((i: { type: string }) => i.type === 'pharmacy')).toBe(true);
  });

  it('rejects unknown facility types', async () => {
    expect((await request(app).get('/api/locator/nearby').query({ ...navrangpura, types: 'clinic' })).status).toBe(400);
  });
});

describe('rare medicine locator', () => {
  it('lists rare medicines with availability counts', async () => {
    const res = await request(app).get('/api/locator/rare/medicines');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(await prisma.medicine.count({ where: { isRare: true, isActive: true } }));
    expect(res.body.data[0]).toHaveProperty('availableAt');
  });

  it('returns only the exact medicine, nearest available first, with no substitutes', async () => {
    const rare = await prisma.medicine.findFirstOrThrow({ where: { isRare: true, inventory: { some: {} } } });
    const res = await request(app).get(`/api/locator/rare/${rare.id}`).query(navrangpura);
    expect(res.status).toBe(200);
    const { results, summary, substitutionPolicy, guidance } = res.body.data;
    expect(res.body.data.medicine.id).toBe(rare.id);
    expect(res.body.data).not.toHaveProperty('sameGeneric');
    expect(substitutionPolicy).toMatch(/no substitutes/i);
    expect(guidance.join(' ')).toMatch(/prescription/i);

    const available = results.filter((r: { status: string }) => ['IN_STOCK', 'LOW_STOCK'].includes(r.status));
    expect(summary.available).toBe(available.length);
    // Available rows come first and are ordered by distance.
    expect(results.slice(0, available.length)).toEqual(available);
    const d = available.map((r: { distanceKm: number }) => r.distanceKm);
    expect(d).toEqual([...d].sort((a, b) => a - b));
    // Distance bands are cumulative.
    const bandCounts = summary.bands.map((b: { available: number }) => b.available);
    expect(bandCounts).toEqual([...bandCounts].sort((a, b) => a - b));
    expect(summary.bands.at(-1).available).toBe(available.length);
  });

  it('works without a location and logs a RARE search', async () => {
    const rare = await prisma.medicine.findFirstOrThrow({ where: { isRare: true } });
    const before = await prisma.medicineSearchLog.count({ where: { searchType: 'RARE', medicineId: rare.id } });
    const res = await request(app).get(`/api/locator/rare/${rare.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.summary.bands).toBeNull();
    expect(res.body.data.results.every((r: { distanceKm: null }) => r.distanceKm === null)).toBe(true);
    expect(await prisma.medicineSearchLog.count({ where: { searchType: 'RARE', medicineId: rare.id } })).toBe(before + 1);
  });

  it('404s for unknown medicines and validates half-given locations', async () => {
    expect((await request(app).get('/api/locator/rare/999999')).status).toBe(404);
    const rare = await prisma.medicine.findFirstOrThrow({ where: { isRare: true } });
    expect((await request(app).get(`/api/locator/rare/${rare.id}`).query({ lat: 23 })).status).toBe(400);
  });
});
