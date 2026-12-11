import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { containsSecretKeys, demoAccounts, loginAs, uniqueEmail } from './helpers/auth';

const app = createApp();
const tokens: Record<keyof typeof demoAccounts, string> = {} as never;

beforeAll(async () => {
  for (const key of Object.keys(demoAccounts) as (keyof typeof demoAccounts)[]) {
    tokens[key] = await loginAs(app, demoAccounts[key]);
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('role-based access control matrix', () => {
  // [endpoint, roles that may access it]
  const matrix: [string, (keyof typeof demoAccounts)[]][] = [
    ['/api/admin/dashboard', ['admin']],
    ['/api/admin/users', ['admin']],
    ['/api/pharmacies/mine', ['pharmacy']],
    ['/api/hospitals/mine', ['hospital']],
    ['/api/blood-banks/mine', ['bloodbank', 'hospital']],
  ];

  for (const [endpoint, allowed] of matrix) {
    for (const role of Object.keys(demoAccounts) as (keyof typeof demoAccounts)[]) {
      const expected = allowed.includes(role) ? 200 : 403;
      it(`${role} -> GET ${endpoint} = ${expected}`, async () => {
        const res = await request(app).get(endpoint).set(auth(tokens[role]));
        expect(res.status).toBe(expected);
        if (expected === 403) expect(res.body.error.code).toBe('FORBIDDEN');
      });
    }
    it(`anonymous -> GET ${endpoint} = 401`, async () => {
      expect((await request(app).get(endpoint)).status).toBe(401);
    });
  }
});

describe('facility scoping', () => {
  it('a pharmacy owner only sees their own pharmacies, with a stock summary', async () => {
    const owner = await prisma.user.findUniqueOrThrow({ where: { email: demoAccounts.pharmacy } });
    const res = await request(app).get('/api/pharmacies/mine').set(auth(tokens.pharmacy));
    const expectedCount = await prisma.pharmacy.count({ where: { ownerId: owner.id } });
    expect(res.body.data).toHaveLength(expectedCount);
    const statuses = res.body.data.map((p: { status: string }) => p.status);
    expect(statuses).toContain('PENDING');
    const approved = res.body.data.find((p: { status: string }) => p.status === 'APPROVED');
    const s = approved.inventorySummary;
    expect(s.totalItems).toBe(s.IN_STOCK + s.LOW_STOCK + s.OUT_OF_STOCK + s.UNVERIFIED_STALE);
    expect(s.totalItems).toBeGreaterThan(0);
  });

  it('a hospital operator sees their hospitals with consistent bed totals and attached blood banks', async () => {
    const res = await request(app).get('/api/hospitals/mine').set(auth(tokens.hospital));
    expect(res.body.data.hospitals.length).toBeGreaterThan(0);
    for (const hospital of res.body.data.hospitals) {
      expect(hospital.totals.occupiedBeds + hospital.totals.availableBeds).toBe(hospital.totals.totalBeds);
    }
    expect(res.body.data.bloodBanks.length).toBeGreaterThan(0);
  });

  it('a blood bank operator sees eight blood groups per approved bank', async () => {
    const res = await request(app).get('/api/blood-banks/mine').set(auth(tokens.bloodbank));
    const approved = res.body.data.filter((b: { status: string }) => b.status === 'APPROVED');
    expect(approved.length).toBeGreaterThan(0);
    for (const bank of approved) expect(bank.inventory).toHaveLength(8);
  });
});

describe('admin user management', () => {
  it('lists users with pagination, filters and no secrets', async () => {
    const res = await request(app).get('/api/admin/users?role=PHARMACY_OWNER&pageSize=2').set(auth(tokens.admin));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta).toMatchObject({ page: 1, pageSize: 2 });
    expect(res.body.meta.total).toBeGreaterThanOrEqual(5);
    expect(res.body.data.every((u: { role: string }) => u.role === 'PHARMACY_OWNER')).toBe(true);
    expect(containsSecretKeys(res.body)).toBe(false);

    const search = await request(app).get('/api/admin/users?search=bloodbank').set(auth(tokens.admin));
    expect(search.body.data.map((u: { email: string }) => u.email)).toContain(demoAccounts.bloodbank);
  });

  it('rejects invalid query parameters', async () => {
    const res = await request(app).get('/api/admin/users?pageSize=1000').set(auth(tokens.admin));
    expect(res.status).toBe(400);
  });

  it('deactivates and reactivates a user, with audit entries', async () => {
    const email = uniqueEmail('managed');
    const reg = await request(app).post('/api/auth/register').send({ name: 'Managed', email, password: 'Str0ngPass' });
    const id = reg.body.data.user.id as number;

    const off = await request(app).patch(`/api/admin/users/${id}/status`).set(auth(tokens.admin)).send({ isActive: false, reason: 'test' });
    expect(off.status).toBe(200);
    expect(off.body.data.isActive).toBe(false);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'Str0ngPass' })).status).toBe(403);

    const on = await request(app).patch(`/api/admin/users/${id}/status`).set(auth(tokens.admin)).send({ isActive: true });
    expect(on.body.data.isActive).toBe(true);

    const actions = await prisma.auditLog.findMany({ where: { entityType: 'user', entityId: String(id) }, select: { action: true } });
    expect(actions.map((a) => a.action)).toEqual(expect.arrayContaining(['USER_DEACTIVATED', 'USER_ACTIVATED']));
  });

  it('prevents an admin from deactivating their own account', async () => {
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: demoAccounts.admin } });
    const res = await request(app).patch(`/api/admin/users/${admin.id}/status`).set(auth(tokens.admin)).send({ isActive: false });
    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown user and 403 for non-admins', async () => {
    expect((await request(app).patch('/api/admin/users/999999/status').set(auth(tokens.admin)).send({ isActive: false })).status).toBe(404);
    expect((await request(app).patch('/api/admin/users/1/status').set(auth(tokens.user)).send({ isActive: false })).status).toBe(403);
  });

  it('dashboard counts match the database', async () => {
    const res = await request(app).get('/api/admin/dashboard').set(auth(tokens.admin));
    expect(res.body.data.users.total).toBe(await prisma.user.count());
    expect(res.body.data.pendingApprovals).toBe(
      (await prisma.pharmacy.count({ where: { status: 'PENDING' } })) +
        (await prisma.hospital.count({ where: { status: 'PENDING' } })) +
        (await prisma.bloodBank.count({ where: { status: 'PENDING' } })),
    );
    expect(res.body.data.recentAudit.length).toBeGreaterThan(0);
  });
});
