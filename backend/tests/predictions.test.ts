import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MlPredictRequest } from '../src/lib/mlClient';
import { AppError } from '../src/lib/errors';

// The Python service is tested by its own pytest suite; here the HTTP client is replaced so the
// backend's data assembly, storage, RBAC and failure handling are tested deterministically.
const ml = vi.hoisted(() => ({
  health: vi.fn(),
  modelInfo: vi.fn(),
  predict: vi.fn(),
  predictBatch: vi.fn(),
  similar: vi.fn(),
}));
vi.mock('../src/lib/mlClient', () => ({ mlClient: ml }));

import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { HISTORY_DAYS } from '../src/modules/predictions/predictions.routes';
import { demoAccounts, loginAs } from './helpers/auth';

const app = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
let ownerToken: string;
let adminToken: string;
let userToken: string;
let pharmacyId: number;
let foreignPharmacyId: number;

const fakePrediction = (req: MlPredictRequest) => {
  const risky = (req.current_stock ?? 0) < req.low_stock_threshold;
  return {
    key: req.key ?? null,
    probability: risky ? 0.9 : 0.1,
    riskLevel: risky ? 'HIGH' : 'LOW',
    restockUrgency: risky ? 'IMMEDIATE' : 'NONE',
    forecastWindowDays: 7,
    contributingFactors: [{ feature: 'days_of_cover', label: 'Days of stock cover', value: 1, direction: 'increases', weight: 0.2, description: 'test' }],
    baseline: { name: 'Days-of-cover reorder rule', score: 0.8, predictsShortage: true },
    features: { closing_stock: req.current_stock ?? 0 },
    modelName: 'RandomForestClassifier',
    modelVersion: 'rf-test',
  };
};

beforeAll(async () => {
  ownerToken = await loginAs(app, demoAccounts.pharmacy);
  adminToken = await loginAs(app, demoAccounts.admin);
  userToken = await loginAs(app, demoAccounts.user);
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: demoAccounts.pharmacy } });
  pharmacyId = (await prisma.pharmacy.findFirstOrThrow({ where: { ownerId: owner.id }, orderBy: { id: 'asc' } })).id;
  foreignPharmacyId = (await prisma.pharmacy.findFirstOrThrow({ where: { ownerId: { not: owner.id } } })).id;
});
beforeEach(() => {
  for (const fn of Object.values(ml)) fn.mockReset();
  ml.predictBatch.mockImplementation(async (items: MlPredictRequest[]) => ({ results: items.map(fakePrediction), errors: [] }));
  ml.predict.mockImplementation(async (item: MlPredictRequest) => fakePrediction(item));
  ml.similar.mockResolvedValue({ neighbours: [{ pharmacyId: foreignPharmacyId, medicineId: 1, windowEnd: '2026-10-01', meanDailyDemand: 10, stockoutFollowed: true, distance: 0.5 }], stockoutShare: 1, windowDays: 7, lookbackDays: 28 });
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe('shortage predictions', () => {
  it('sends recent history and the live stock count for every listed medicine, and stores the results', async () => {
    const before = await prisma.shortagePrediction.count({ where: { pharmacyId } });
    const res = await request(app).post(`/api/predictions/pharmacies/${pharmacyId}/run`).set(auth(ownerToken));
    expect(res.status).toBe(201);
    const items: MlPredictRequest[] = ml.predictBatch.mock.calls[0][0];
    const inventory = await prisma.pharmacyInventory.findMany({ where: { pharmacyId } });
    expect(items.length + res.body.data.skipped.length).toBe(inventory.length);
    for (const item of items) {
      const inv = inventory.find((i) => i.medicineId === Number(item.key))!;
      expect(item.current_stock).toBe(inv.quantity);
      expect(item.history.length).toBeGreaterThanOrEqual(14);
      expect(item.history.length).toBeLessThanOrEqual(HISTORY_DAYS);
      const dates = item.history.map((d) => d.date);
      expect([...dates].sort()).toEqual(dates);
    }
    expect(await prisma.shortagePrediction.count({ where: { pharmacyId } })).toBe(before + items.length);
    expect(res.body.data.counts.HIGH + res.body.data.counts.LOW + res.body.data.counts.MEDIUM).toBe(items.length);
  });

  it('notifies the owner when medicines are high risk and records an audit entry', async () => {
    const owner = await prisma.user.findUniqueOrThrow({ where: { email: demoAccounts.pharmacy } });
    const since = new Date();
    const res = await request(app).post(`/api/predictions/pharmacies/${pharmacyId}/run`).set(auth(ownerToken));
    const notes = await prisma.notification.findMany({ where: { userId: owner.id, type: 'SHORTAGE_RISK', createdAt: { gte: since } } });
    expect(notes.length).toBe(res.body.data.counts.HIGH > 0 ? 1 : 0);
    expect(await prisma.auditLog.count({ where: { action: 'SHORTAGE_PREDICTIONS_RUN', entityId: String(pharmacyId), createdAt: { gte: since } } })).toBe(1);
  });

  it('lists the latest estimate per medicine, highest risk first', async () => {
    const res = await request(app).get('/api/predictions').query({ pharmacyId, pageSize: 100 }).set(auth(ownerToken));
    expect(res.status).toBe(200);
    const medicineIds = res.body.data.map((p: { medicine: { id: number } }) => p.medicine.id);
    expect(new Set(medicineIds).size).toBe(medicineIds.length);
    const probs = res.body.data.map((p: { probability: number }) => p.probability);
    expect([...probs].sort((a, b) => b - a)).toEqual(probs);
    expect(res.body.meta.disclaimer).toMatch(/not a guarantee/);
  });

  it('includes similar demand patterns without naming other owners\' pharmacies', async () => {
    const medicineId = (await prisma.pharmacyInventory.findFirstOrThrow({ where: { pharmacyId } })).medicineId;
    const res = await request(app).post('/api/predictions/run').set(auth(ownerToken)).send({ pharmacyId, medicineId });
    expect(res.status).toBe(201);
    const neighbours = res.body.data.inputFeatures.similar.neighbours;
    expect(neighbours[0].pharmacyName).toBe('Another pharmacy');
    const asAdmin = await request(app).get(`/api/predictions/${res.body.data.id}`).set(auth(adminToken));
    expect(asAdmin.body.data.inputFeatures.similar.neighbours[0].pharmacyName).not.toBe('Another pharmacy');
  });

  it('enforces ownership and roles', async () => {
    expect((await request(app).post(`/api/predictions/pharmacies/${foreignPharmacyId}/run`).set(auth(ownerToken))).status).toBe(404);
    expect((await request(app).get('/api/predictions').query({ pharmacyId: foreignPharmacyId }).set(auth(ownerToken))).status).toBe(404);
    expect((await request(app).get('/api/predictions').query({ pharmacyId }).set(auth(userToken))).status).toBe(403);
    expect((await request(app).get('/api/predictions/overview').set(auth(ownerToken))).status).toBe(403);
    expect((await request(app).get('/api/predictions/overview').set(auth(adminToken))).status).toBe(200);
  });

  it('returns 503 and stores nothing when the ML service is down', async () => {
    ml.predictBatch.mockRejectedValue(AppError.serviceUnavailable('The prediction service is not reachable.'));
    const before = await prisma.shortagePrediction.count();
    const res = await request(app).post(`/api/predictions/pharmacies/${pharmacyId}/run`).set(auth(ownerToken));
    expect(res.status).toBe(503);
    expect(await prisma.shortagePrediction.count()).toBe(before);
  });

  it('reports model unavailability on the status endpoint instead of failing', async () => {
    ml.health.mockRejectedValue(AppError.serviceUnavailable('down'));
    const res = await request(app).get('/api/predictions/model').set(auth(ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(false);
  });
});
