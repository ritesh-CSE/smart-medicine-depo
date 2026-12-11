import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { ALLOWED_TRANSITIONS } from '../src/modules/admin/adminOps.routes';
import { demoAccounts, loginAs } from './helpers/auth';

const app = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
let adminToken: string;
let hospitalToken: string;
let userToken: string;
let hospitalId: number;

const suffix = Date.now().toString(36).toUpperCase();

beforeAll(async () => {
  adminToken = await loginAs(app, demoAccounts.admin);
  hospitalToken = await loginAs(app, demoAccounts.hospital);
  userToken = await loginAs(app, demoAccounts.user);
  const res = await request(app)
    .post('/api/hospitals')
    .set(auth(hospitalToken))
    .send({
      name: `Approval Test Hospital ${suffix}`, address: '1 Test Road, Test Area', city: 'Ahmedabad', state: 'Gujarat', pincode: '380001',
      latitude: 23.05, longitude: 72.55, phone: '+91 79 5555 0000', registrationNumber: `GJ-TEST-${suffix}`, hasEmergencyDept: true,
    });
  expect(res.status).toBe(201);
  hospitalId = res.body.data.id;
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe('facility approvals', () => {
  it('lists pending facilities with owner and identifier, never password data', async () => {
    const res = await request(app).get('/api/admin/facilities').query({ type: 'hospital', status: 'PENDING', pageSize: 100 }).set(auth(adminToken));
    expect(res.status).toBe(200);
    const row = res.body.data.find((f: { id: number }) => f.id === hospitalId);
    expect(row).toMatchObject({ type: 'hospital', status: 'PENDING', locationVerified: false, identifier: { value: `GJ-TEST-${suffix}` } });
    expect(row.owner.email).toBe(demoAccounts.hospital);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash/);
    expect(res.body.meta.pendingByType.hospital).toBeGreaterThanOrEqual(1);
  });

  it('is admin-only', async () => {
    expect((await request(app).get('/api/admin/facilities').set(auth(hospitalToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/audit-logs').set(auth(userToken))).status).toBe(403);
    expect((await request(app).get('/api/admin/facilities')).status).toBe(401);
  });

  it('requires a reason to reject', async () => {
    const res = await request(app).patch(`/api/admin/facilities/hospital/${hospitalId}/status`).set(auth(adminToken)).send({ status: 'REJECTED' });
    expect(res.status).toBe(400);
  });

  it('keeps a pending hospital out of public search until approved, then notifies the operator', async () => {
    const before = await request(app).get('/api/beds/search');
    expect(before.body.data.some((r: { hospital: { id: number } }) => r.hospital.id === hospitalId)).toBe(false);
    expect((await request(app).get(`/api/hospitals/${hospitalId}`)).status).toBe(404);

    const res = await request(app).patch(`/api/admin/facilities/hospital/${hospitalId}/status`).set(auth(adminToken)).send({ status: 'APPROVED' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'APPROVED', rejectionReason: null, allowedTransitions: ['SUSPENDED'] });
    expect(res.body.data.reviewedBy.name).toBeTruthy();
    expect((await request(app).get(`/api/hospitals/${hospitalId}`)).status).toBe(200);

    const operator = await prisma.user.findUniqueOrThrow({ where: { email: demoAccounts.hospital } });
    const note = await prisma.notification.findFirst({ where: { userId: operator.id, type: 'APPROVAL_STATUS' }, orderBy: { id: 'desc' } });
    expect(note?.title).toBe('Hospital approved');
    expect(await prisma.auditLog.count({ where: { action: 'FACILITY_APPROVED', entityType: 'hospital', entityId: String(hospitalId) } })).toBe(1);
  });

  it('rejects transitions that are not allowed', async () => {
    const res = await request(app).patch(`/api/admin/facilities/hospital/${hospitalId}/status`).set(auth(adminToken)).send({ status: 'REJECTED', reason: 'Licence copy unreadable' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
    expect(ALLOWED_TRANSITIONS.REJECTED).toEqual([]);
  });

  it('suspends with a reason, hiding the facility from the public', async () => {
    const res = await request(app).patch(`/api/admin/facilities/hospital/${hospitalId}/status`).set(auth(adminToken)).send({ status: 'SUSPENDED', reason: 'Reported counts under review' });
    expect(res.status).toBe(200);
    expect(res.body.data.rejectionReason).toBe('Reported counts under review');
    expect((await request(app).get(`/api/hospitals/${hospitalId}`)).status).toBe(404);
  });

  it('marks a location as verified and audits it', async () => {
    const res = await request(app).patch(`/api/admin/facilities/hospital/${hospitalId}/location`).set(auth(adminToken)).send({ verified: true });
    expect(res.status).toBe(200);
    expect(res.body.data.locationVerified).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: 'LOCATION_VERIFIED', entityId: String(hospitalId) } })).toBe(1);
  });

  it('returns 404 for unknown facilities and 400 for unknown types', async () => {
    expect((await request(app).patch('/api/admin/facilities/pharmacy/999999/status').set(auth(adminToken)).send({ status: 'APPROVED' })).status).toBe(404);
    expect((await request(app).get('/api/admin/facilities/clinic/1').set(auth(adminToken))).status).toBe(400);
  });
});

describe('audit log and broadcast', () => {
  it('filters the audit log by entity and lists facets', async () => {
    const res = await request(app).get('/api/admin/audit-logs').query({ entityType: 'hospital', entityId: String(hospitalId) }).set(auth(adminToken));
    expect(res.status).toBe(200);
    const actions = res.body.data.map((r: { action: string }) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['HOSPITAL_REGISTERED', 'FACILITY_APPROVED', 'FACILITY_SUSPENDED', 'LOCATION_VERIFIED']));
    const facets = await request(app).get('/api/admin/audit-logs/facets').set(auth(adminToken));
    expect(facets.body.data.actions.some((a: { value: string }) => a.value === 'FACILITY_APPROVED')).toBe(true);
  });

  it('broadcasts an in-app notice to the chosen roles only', async () => {
    const res = await request(app)
      .post('/api/admin/notifications/broadcast')
      .set(auth(adminToken))
      .send({ title: `Maintenance ${suffix}`, message: 'Planned maintenance tonight at 23:00.', roles: ['BLOOD_BANK_OPERATOR'], link: '/notifications' });
    expect(res.status).toBe(201);
    expect(res.body.data.channel).toBe('in-app');
    const rows = await prisma.notification.findMany({ where: { title: `Maintenance ${suffix}` }, select: { user: { select: { role: true } } } });
    expect(rows.length).toBe(res.body.data.recipients);
    expect(rows.every((r) => r.user.role === 'BLOOD_BANK_OPERATOR')).toBe(true);
  });

  it('rejects external links in broadcasts', async () => {
    const res = await request(app).post('/api/admin/notifications/broadcast').set(auth(adminToken)).send({ title: 'Hello', message: 'Click this link now', link: 'https://example.com' });
    expect(res.status).toBe(400);
  });
});
