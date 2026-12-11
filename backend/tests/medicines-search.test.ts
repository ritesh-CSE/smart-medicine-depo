import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { demoAccounts, loginAs } from './helpers/auth';

const app = createApp();
let adminToken: string;
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  adminToken = await loginAs(app, demoAccounts.admin);
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe('medicine catalogue', () => {
  it('lists categories with counts', async () => {
    const res = await request(app).get('/api/medicines/categories');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(10);
    expect(res.body.data[0]).toHaveProperty('medicineCount');
  });

  it('suggests case-insensitive partial matches, best match first', async () => {
    const res = await request(app).get('/api/medicines/suggest').query({ q: 'PARACET' });
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(3);
    for (const m of res.body.data) expect(m.genericName.toLowerCase()).toContain('paracet');
  });

  it('returns detail with a same-generic list and a no-substitution notice', async () => {
    const med = await prisma.medicine.findFirstOrThrow({ where: { name: 'Calpar 500 Tablet' } });
    const res = await request(app).get(`/api/medicines/${med.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.availability).toHaveProperty('IN_STOCK');
    expect(res.body.data.sameGeneric.every((m: { id: number }) => m.id !== med.id)).toBe(true);
    expect(res.body.data.sameGenericNotice).toMatch(/not a substitution recommendation/);
  });

  it('only admins can create medicines; creation is audited', async () => {
    const userToken = await loginAs(app, demoAccounts.user);
    const category = await prisma.medicineCategory.findFirstOrThrow();
    const body = {
      name: `Testmed ${Date.now()}`,
      genericName: 'Testgeneric',
      brandName: 'Testbrand',
      categoryId: category.id,
      dosageForm: 'TABLET',
      strength: '5 mg',
      manufacturer: 'Demo Labs',
      requiresPrescription: false,
    };
    expect((await request(app).post('/api/medicines').set(auth(userToken)).send(body)).status).toBe(403);
    const res = await request(app).post('/api/medicines').set(auth(adminToken)).send(body);
    expect(res.status).toBe(201);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'MEDICINE_CREATED', entityId: String(res.body.data.id) } });
    expect(audit).not.toBeNull();
    const bad = await request(app).post('/api/medicines').set(auth(adminToken)).send({ ...body, categoryId: 999999 });
    expect(bad.status).toBe(400);
  });

  it('hides inactive medicines from the public', async () => {
    const med = await prisma.medicine.create({
      data: { name: `Inactive ${Date.now()}`, genericName: 'Zzinactive', brandName: 'Zz', categoryId: (await prisma.medicineCategory.findFirstOrThrow()).id, dosageForm: 'TABLET', strength: '1 mg', manufacturer: 'X', requiresPrescription: false, isActive: false },
    });
    expect((await request(app).get(`/api/medicines/${med.id}`)).status).toBe(404);
    expect((await request(app).get(`/api/medicines/${med.id}`).set(auth(adminToken))).status).toBe(200);
    const search = await request(app).get('/api/inventory/search').query({ q: 'Zzinactive' });
    expect(search.body.data).toHaveLength(0);
  });
});

describe('availability search', () => {
  it('requires a query or medicine id', async () => {
    const res = await request(app).get('/api/inventory/search');
    expect(res.status).toBe(400);
  });

  it('finds partial, case-insensitive matches across name, generic and brand', async () => {
    const res = await request(app).get('/api/inventory/search').query({ q: 'pArAcEtAmOl', pageSize: 100 });
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    for (const row of res.body.data) {
      expect(row.medicine.genericName).toBe('Paracetamol');
      expect(row.pharmacy.status).toBe('APPROVED');
    }
    expect(res.body.meta).toHaveProperty('facets');
    expect(res.body.meta.freshness).toEqual({ freshHours: 24, staleHours: 72 });
  });

  it('ranks available stock before stale and out-of-stock rows', async () => {
    const res = await request(app).get('/api/inventory/search').query({ q: 'tablet', pageSize: 100 });
    const rank: Record<string, number> = { IN_STOCK: 0, LOW_STOCK: 1, UNVERIFIED_STALE: 2, OUT_OF_STOCK: 3 };
    const ranks = res.body.data.map((r: { status: string }) => rank[r.status]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it('never exposes stale quantities as confirmed', async () => {
    const res = await request(app).get('/api/inventory/search').query({ q: 'tablet', status: 'UNVERIFIED_STALE', pageSize: 100 });
    expect(res.status).toBe(200);
    for (const row of res.body.data) {
      expect(row.status).toBe('UNVERIFIED_STALE');
      expect(row.quantityConfirmed).toBe(false);
      expect(row.quantity).toBeNull();
    }
  });

  it('inStockOnly excludes out-of-stock and stale rows', async () => {
    const res = await request(app).get('/api/inventory/search').query({ q: 'tablet', inStockOnly: 'true', pageSize: 100 });
    for (const row of res.body.data) expect(['IN_STOCK', 'LOW_STOCK']).toContain(row.status);
  });

  it('returns an empty list for unknown medicines', async () => {
    const res = await request(app).get('/api/inventory/search').query({ q: 'nonexistentmedxyz' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it('computes distance, filters by radius and sorts by distance', async () => {
    const origin = { lat: 23.0365, lng: 72.5611 };
    const res = await request(app).get('/api/inventory/search').query({ q: 'paracetamol', ...origin, radiusKm: 5, sort: 'distance', pageSize: 100 });
    expect(res.status).toBe(200);
    const distances = res.body.data.map((r: { distanceKm: number }) => r.distanceKm);
    expect(distances.every((d: number) => d <= 5)).toBe(true);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    const noLocation = await request(app).get('/api/inventory/search').query({ q: 'paracetamol', sort: 'distance' });
    expect(noLocation.status).toBe(400);
  });

  it('filters by price range', async () => {
    const res = await request(app).get('/api/inventory/search').query({ q: 'tablet', minPrice: 20, maxPrice: 60, pageSize: 100 });
    for (const row of res.body.data) {
      expect(row.price).toBeGreaterThanOrEqual(20);
      expect(row.price).toBeLessThanOrEqual(60);
    }
    expect((await request(app).get('/api/inventory/search').query({ q: 'tablet', minPrice: 50, maxPrice: 10 })).status).toBe(400);
  });

  it('logs first-page searches', async () => {
    const before = await prisma.medicineSearchLog.count();
    await request(app).get('/api/inventory/search').query({ q: 'Calpar 500 Tablet' });
    await request(app).get('/api/inventory/search').query({ q: 'Calpar 500 Tablet', page: 2 });
    expect(await prisma.medicineSearchLog.count()).toBe(before + 1);
    const log = await prisma.medicineSearchLog.findFirstOrThrow({ orderBy: { id: 'desc' } });
    expect(log.medicineId).not.toBeNull();
  });
});
