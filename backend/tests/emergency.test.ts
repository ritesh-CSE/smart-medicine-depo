import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { classifyBeds, classifyBlood } from '../src/modules/emergency/availability';
import { containsSecretKeys, demoAccounts, loginAs, uniqueEmail } from './helpers/auth';

const app = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const origin = { lat: 23.0365, lng: 72.5611 };

let bloodToken: string;
let hospitalToken: string;
let userToken: string;
let adminToken: string;

beforeAll(async () => {
  bloodToken = await loginAs(app, demoAccounts.bloodbank);
  hospitalToken = await loginAs(app, demoAccounts.hospital);
  userToken = await loginAs(app, demoAccounts.user);
  adminToken = await loginAs(app, demoAccounts.admin);
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe('availability rules', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000);
  const config = { staleHours: 24, lowUnits: 5 };
  it('classifies blood units and never trusts stale reports', () => {
    expect(classifyBlood(20, hoursAgo(1), now, config)).toBe('AVAILABLE');
    expect(classifyBlood(5, hoursAgo(1), now, config)).toBe('LOW');
    expect(classifyBlood(0, hoursAgo(1), now, config)).toBe('NONE');
    expect(classifyBlood(50, hoursAgo(25), now, config)).toBe('UNVERIFIED_STALE');
  });
  it('classifies beds', () => {
    expect(classifyBeds(3, hoursAgo(1), now, { staleHours: 12 })).toBe('AVAILABLE');
    expect(classifyBeds(0, hoursAgo(1), now, { staleHours: 12 })).toBe('FULL');
    expect(classifyBeds(3, hoursAgo(13), now, { staleHours: 12 })).toBe('UNVERIFIED_STALE');
  });
});

describe('blood search', () => {
  it('requires a valid blood group', async () => {
    expect((await request(app).get('/api/blood/search')).status).toBe(400);
    expect((await request(app).get('/api/blood/search').query({ bloodGroup: 'C_POS' })).status).toBe(400);
  });

  it('returns only the requested group at approved banks, with disclaimers and no personal data', async () => {
    const res = await request(app).get('/api/blood/search').query({ bloodGroup: 'O_NEG', ...origin });
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    for (const r of res.body.data) {
      expect(r.bloodGroup).toBe('O_NEG');
      expect(r.bloodBank.status).toBe('APPROVED');
      if (r.status === 'UNVERIFIED_STALE') expect(r.units).toBeNull();
    }
    expect(res.body.meta.disclaimer).toMatch(/no donor information/i);
    expect(res.body.meta.groupNotice).toMatch(/only the blood group you selected/i);
    expect(containsSecretKeys(res.body)).toBe(false);
    expect(JSON.stringify(res.body)).not.toMatch(/donorName|donor_name|operatorId/);
  });

  it('ranks available before stale and none, and filters by radius', async () => {
    const res = await request(app).get('/api/blood/search').query({ bloodGroup: 'A_POS', ...origin });
    const rank: Record<string, number> = { AVAILABLE: 0, LOW: 1, UNVERIFIED_STALE: 2, NONE: 3 };
    const ranks = res.body.data.map((r: { status: string }) => rank[r.status]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    const near = await request(app).get('/api/blood/search').query({ bloodGroup: 'A_POS', ...origin, radiusKm: 3 });
    expect(near.body.data.every((r: { distanceKm: number }) => r.distanceKm <= 3)).toBe(true);
  });
});

describe('blood bank operator workflow', () => {
  let bankId: number;

  it('lets the operator update units with history, audit and a low-stock notification', async () => {
    const mine = await request(app).get('/api/blood-banks/mine').set(auth(bloodToken));
    bankId = mine.body.data.find((b: { status: string }) => b.status === 'APPROVED').id;
    const bank = await prisma.bloodBank.findUniqueOrThrow({ where: { id: bankId } });
    await request(app).put(`/api/blood-banks/${bankId}/inventory/B_NEG`).set(auth(bloodToken)).send({ units: 30 });
    const before = await prisma.notification.count({ where: { userId: bank.operatorId, type: 'RESTOCK_NEEDED' } });

    const res = await request(app).put(`/api/blood-banks/${bankId}/inventory/B_NEG`).set(auth(bloodToken)).send({ units: 2, note: 'Issued to ICU' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ units: 2, status: 'LOW', previousUnits: 30 });
    const history = await prisma.bloodInventoryHistory.findFirstOrThrow({ where: { bloodInventoryId: res.body.data.id }, orderBy: { id: 'desc' } });
    expect(history).toMatchObject({ previousUnits: 30, newUnits: 2, note: 'Issued to ICU' });
    expect(await prisma.auditLog.count({ where: { action: 'BLOOD_UNITS_UPDATED', entityId: String(res.body.data.id) } })).toBeGreaterThanOrEqual(2);
    expect(await prisma.notification.count({ where: { userId: bank.operatorId, type: 'RESTOCK_NEEDED' } })).toBe(before + 1);
  });

  it('rejects negative units and other operators', async () => {
    expect((await request(app).put(`/api/blood-banks/${bankId}/inventory/B_NEG`).set(auth(bloodToken)).send({ units: -1 })).status).toBe(400);
    expect((await request(app).put(`/api/blood-banks/${bankId}/inventory/B_NEG`).set(auth(userToken)).send({ units: 1 })).status).toBe(403);
    const other = await request(app).post('/api/auth/register').send({ name: 'Other Bank', email: uniqueEmail('bank'), password: 'Str0ngPass', role: 'BLOOD_BANK_OPERATOR' });
    expect((await request(app).put(`/api/blood-banks/${bankId}/inventory/B_NEG`).set(auth(other.body.data.token)).send({ units: 1 })).status).toBe(404);
  });

  it('verify refreshes stale groups', async () => {
    await prisma.bloodInventory.updateMany({ where: { bloodBankId: bankId }, data: { lastVerifiedAt: new Date(Date.now() - 48 * 3600_000) } });
    const stale = await request(app).get(`/api/blood-banks/${bankId}`);
    expect(stale.body.data.inventory.filter((g: { reported: boolean }) => g.reported).every((g: { status: string; units: null }) => g.status === 'UNVERIFIED_STALE' && g.units === null)).toBe(true);
    const res = await request(app).post(`/api/blood-banks/${bankId}/verify`).set(auth(bloodToken)).send({});
    expect(res.status).toBe(200);
    const fresh = await request(app).get(`/api/blood-banks/${bankId}`);
    expect(fresh.body.data.inventory.some((g: { status: string }) => g.status === 'UNVERIFIED_STALE')).toBe(false);
    expect(fresh.body.data.inventory).toHaveLength(8);
  });

  it('returns paginated history to the operator only', async () => {
    const res = await request(app).get(`/api/blood-banks/${bankId}/history`).query({ bloodGroup: 'B_NEG' }).set(auth(bloodToken));
    expect(res.status).toBe(200);
    expect(res.body.data[0].bloodGroup).toBe('B_NEG');
    expect((await request(app).get(`/api/blood-banks/${bankId}/history`).set(auth(hospitalToken))).status).toBe(404);
  });

  it('registers a new blood bank as pending, hidden from public search', async () => {
    const res = await request(app)
      .post('/api/blood-banks')
      .set(auth(bloodToken))
      .send({ name: 'Test Phase5 Blood Bank', address: '5 Test Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380009', latitude: 23.04, longitude: 72.56, phone: '+91 79 5555 1234', licenseNumber: `BB-${Date.now()}` });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'PENDING', locationVerified: false, isDemo: false });
    await request(app).put(`/api/blood-banks/${res.body.data.id}/inventory/AB_NEG`).set(auth(bloodToken)).send({ units: 10 });
    const search = await request(app).get('/api/blood/search').query({ bloodGroup: 'AB_NEG' });
    expect(search.body.data.some((r: { bloodBank: { id: number } }) => r.bloodBank.id === res.body.data.id)).toBe(false);
    expect((await request(app).get(`/api/blood-banks/${res.body.data.id}`)).status).toBe(404);
  });

  it('cannot link a blood bank to someone else’s hospital', async () => {
    const hospital = await prisma.hospital.findFirstOrThrow({ where: { operator: { email: demoAccounts.hospital } } });
    const res = await request(app)
      .post('/api/blood-banks')
      .set(auth(bloodToken))
      .send({ name: 'Sneaky Bank', address: '5 Test Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380009', latitude: 23.04, longitude: 72.56, phone: '+91 79 5555 1234', licenseNumber: `BB-X-${Date.now()}`, hospitalId: hospital.id });
    expect(res.status).toBe(400);
  });
});

describe('bed search', () => {
  it('lists categories and filters by category with a no-guarantee disclaimer', async () => {
    const cats = await request(app).get('/api/beds/categories');
    const icu = cats.body.data.find((c: { name: string }) => c.name === 'ICU');
    const res = await request(app).get('/api/beds/search').query({ categoryId: icu.id, ...origin });
    expect(res.status).toBe(200);
    expect(res.body.data.every((r: { category: { name: string } }) => r.category.name === 'ICU')).toBe(true);
    expect(res.body.meta.disclaimer).toMatch(/does not guarantee admission/i);
    for (const r of res.body.data) if (r.status === 'UNVERIFIED_STALE') expect(r.availableBeds).toBeNull();
  });

  it('emergencyOnly excludes hospitals without an emergency department; availableOnly hides full', async () => {
    const res = await request(app).get('/api/beds/search').query({ emergencyOnly: 'true', availableOnly: 'true' });
    for (const r of res.body.data) {
      expect(r.hospital.hasEmergencyDept).toBe(true);
      expect(r.status).toBe('AVAILABLE');
    }
  });
});

describe('hospital operator workflow', () => {
  let hospitalId: number;
  let categoryId: number;

  beforeAll(async () => {
    const mine = await request(app).get('/api/hospitals/mine').set(auth(hospitalToken));
    hospitalId = mine.body.data.hospitals.find((h: { status: string }) => h.status === 'APPROVED').id;
    categoryId = (await prisma.bedCategory.findFirstOrThrow({ where: { name: 'Emergency' } })).id;
  });

  it('computes available beds on the server and keeps history', async () => {
    const res = await request(app).put(`/api/hospitals/${hospitalId}/beds/${categoryId}`).set(auth(hospitalToken)).send({ totalBeds: 20, occupiedBeds: 17, note: 'Night shift count' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ totalBeds: 20, occupiedBeds: 17, availableBeds: 3, status: 'AVAILABLE' });
    const h = await prisma.hospitalBedHistory.findFirstOrThrow({ where: { hospitalBedId: res.body.data.id }, orderBy: { id: 'desc' } });
    expect(h).toMatchObject({ newTotal: 20, newOccupied: 17, newAvailable: 3, note: 'Night shift count' });
    const full = await request(app).put(`/api/hospitals/${hospitalId}/beds/${categoryId}`).set(auth(hospitalToken)).send({ totalBeds: 20, occupiedBeds: 20 });
    expect(full.body.data.status).toBe('FULL');
  });

  it('rejects inconsistent counts, unknown categories and other operators', async () => {
    expect((await request(app).put(`/api/hospitals/${hospitalId}/beds/${categoryId}`).set(auth(hospitalToken)).send({ totalBeds: 5, occupiedBeds: 6 })).status).toBe(400);
    expect((await request(app).put(`/api/hospitals/${hospitalId}/beds/${categoryId}`).set(auth(hospitalToken)).send({ totalBeds: 5, occupiedBeds: 2, availableBeds: 99 })).status).toBe(400);
    expect((await request(app).put(`/api/hospitals/${hospitalId}/beds/99999`).set(auth(hospitalToken)).send({ totalBeds: 5, occupiedBeds: 2 })).status).toBe(404);
    expect((await request(app).put(`/api/hospitals/${hospitalId}/beds/${categoryId}`).set(auth(bloodToken)).send({ totalBeds: 5, occupiedBeds: 2 })).status).toBe(403);
    const other = await request(app).post('/api/auth/register').send({ name: 'Other Hosp', email: uniqueEmail('hosp'), password: 'Str0ngPass', role: 'HOSPITAL_OPERATOR' });
    expect((await request(app).put(`/api/hospitals/${hospitalId}/beds/${categoryId}`).set(auth(other.body.data.token)).send({ totalBeds: 5, occupiedBeds: 2 })).status).toBe(404);
  });

  it('the database rejects inconsistent rows even if the API is bypassed', async () => {
    const bed = await prisma.hospitalBed.findFirstOrThrow({ where: { hospitalId } });
    await expect(prisma.hospitalBed.update({ where: { id: bed.id }, data: { availableBeds: bed.availableBeds + 1 } })).rejects.toThrow(/check constraint/i);
  });

  it('public hospital page hides stale counts; verify refreshes them; admin can manage', async () => {
    await prisma.hospitalBed.updateMany({ where: { hospitalId }, data: { lastUpdatedAt: new Date(Date.now() - 24 * 3600_000) } });
    const pub = await request(app).get(`/api/hospitals/${hospitalId}`);
    expect(pub.body.data.beds.every((b: { status: string; availableBeds: null }) => b.status === 'UNVERIFIED_STALE' && b.availableBeds === null)).toBe(true);
    expect(pub.body.data.disclaimer).toMatch(/does not guarantee admission/i);
    expect((await request(app).post(`/api/hospitals/${hospitalId}/verify`).set(auth(hospitalToken)).send({})).status).toBe(200);
    const after = await request(app).get(`/api/hospitals/${hospitalId}`);
    expect(after.body.data.beds.some((b: { status: string }) => b.status === 'UNVERIFIED_STALE')).toBe(false);
    expect((await request(app).put(`/api/hospitals/${hospitalId}/beds/${categoryId}`).set(auth(adminToken)).send({ totalBeds: 20, occupiedBeds: 10 })).status).toBe(200);
  });

  it('registers a hospital as pending and only lets its operator see it', async () => {
    const res = await request(app)
      .post('/api/hospitals')
      .set(auth(hospitalToken))
      .send({ name: 'Test Phase5 Hospital', address: '9 Test Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380009', latitude: 23.05, longitude: 72.55, phone: '+91 79 4444 1234', registrationNumber: `HOSP-${Date.now()}`, emergencyPhone: '+91 79 4444 9999' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'PENDING', locationVerified: false });
    expect((await request(app).get(`/api/hospitals/${res.body.data.id}`)).status).toBe(404);
    expect((await request(app).get(`/api/hospitals/${res.body.data.id}`).set(auth(hospitalToken))).status).toBe(200);
    expect((await request(app).post('/api/hospitals').set(auth(bloodToken)).send({})).status).toBe(403);
  });
});
