import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { demoAccounts, loginAs, uniqueEmail } from './helpers/auth';

const app = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

let ownerToken: string;
let ownerId: number;
let otherOwnerToken: string;
let adminToken: string;
let userToken: string;
let pharmacyId: number;
let medicineId: number;
let inventoryId: number;

const pharmacyBody = () => ({
  name: 'Test Phase3 Pharmacy',
  address: '12 Test Road, Navrangpura',
  city: 'Ahmedabad',
  state: 'Gujarat',
  pincode: '380009',
  latitude: 23.04,
  longitude: 72.56,
  phone: '+91 79 1234 5678',
  licenseNumber: `GJ-TEST-${Date.now()}`,
});

async function registerOwner() {
  const res = await request(app).post('/api/auth/register').send({ name: 'Test Owner', email: uniqueEmail('owner'), password: 'Str0ngPass', role: 'PHARMACY_OWNER' });
  return { token: res.body.data.token as string, id: res.body.data.user.id as number };
}

beforeAll(async () => {
  ({ token: ownerToken, id: ownerId } = await registerOwner());
  ({ token: otherOwnerToken } = await registerOwner());
  adminToken = await loginAs(app, demoAccounts.admin);
  userToken = await loginAs(app, demoAccounts.user);
  medicineId = (await prisma.medicine.findFirstOrThrow({ where: { name: 'Ibuflam 400 Tablet' } })).id;
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe('pharmacy registration', () => {
  it('registers a pharmacy as PENDING, unverified and notifies admins', async () => {
    const res = await request(app).post('/api/pharmacies').set(auth(ownerToken)).send(pharmacyBody());
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('PENDING');
    expect(res.body.data.locationVerified).toBe(false);
    expect(res.body.data.isDemo).toBe(false);
    pharmacyId = res.body.data.id;
    const adminNote = await prisma.notification.findFirst({ where: { type: 'APPROVAL_STATUS', metadata: { path: '$.pharmacyId', equals: pharmacyId } } });
    expect(adminNote).not.toBeNull();
  });

  it('rejects non-owners, unknown fields and bad coordinates', async () => {
    expect((await request(app).post('/api/pharmacies').set(auth(userToken)).send(pharmacyBody())).status).toBe(403);
    expect((await request(app).post('/api/pharmacies').set(auth(ownerToken)).send({ ...pharmacyBody(), status: 'APPROVED' })).status).toBe(400);
    expect((await request(app).post('/api/pharmacies').set(auth(ownerToken)).send({ ...pharmacyBody(), latitude: 123 })).status).toBe(400);
  });

  it('hides pending pharmacies from the public but shows them to the owner', async () => {
    expect((await request(app).get(`/api/pharmacies/${pharmacyId}`)).status).toBe(404);
    expect((await request(app).get(`/api/pharmacies/${pharmacyId}`).set(auth(otherOwnerToken))).status).toBe(404);
    expect((await request(app).get(`/api/pharmacies/${pharmacyId}`).set(auth(ownerToken))).status).toBe(200);
    const list = await request(app).get('/api/pharmacies').query({ pageSize: 100 });
    expect(list.body.data.some((p: { id: number }) => p.id === pharmacyId)).toBe(false);
  });

  it('only the owner can edit; changing coordinates clears verification', async () => {
    await prisma.pharmacy.update({ where: { id: pharmacyId }, data: { locationVerified: true } });
    expect((await request(app).put(`/api/pharmacies/${pharmacyId}`).set(auth(otherOwnerToken)).send({ phone: '+91 99999 00000' })).status).toBe(404);
    const res = await request(app).put(`/api/pharmacies/${pharmacyId}`).set(auth(ownerToken)).send({ latitude: 23.05 });
    expect(res.status).toBe(200);
    expect(res.body.data.locationVerified).toBe(false);
  });

  it('editing a rejected pharmacy resubmits it for approval', async () => {
    await prisma.pharmacy.update({ where: { id: pharmacyId }, data: { status: 'REJECTED', rejectionReason: 'Licence unreadable' } });
    const res = await request(app).put(`/api/pharmacies/${pharmacyId}`).set(auth(ownerToken)).send({ openingHours: '09:00 - 21:00' });
    expect(res.body.data.status).toBe('PENDING');
    expect(res.body.data.rejectionReason).toBeNull();
    // Approve for the remaining inventory tests.
    await prisma.pharmacy.update({ where: { id: pharmacyId }, data: { status: 'APPROVED' } });
  });

  it('lists the owner pharmacies under /mine', async () => {
    const res = await request(app).get('/api/pharmacies/mine').set(auth(ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.data.map((p: { id: number }) => p.id)).toContain(pharmacyId);
  });
});

describe('inventory management', () => {
  it('creates an inventory row with a CREATED history entry and an audit log', async () => {
    const res = await request(app).post('/api/inventory').set(auth(ownerToken)).send({ pharmacyId, medicineId, quantity: 40, price: 25.5, lowStockThreshold: 10, expiryDate: '2028-01-31' });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('IN_STOCK');
    expect(res.body.data.price).toBe(25.5);
    inventoryId = res.body.data.id;
    const history = await prisma.inventoryHistory.findMany({ where: { inventoryId } });
    expect(history.map((h) => h.changeType)).toEqual(['CREATED']);
    expect(await prisma.auditLog.count({ where: { action: 'INVENTORY_CREATED', entityId: String(inventoryId) } })).toBe(1);
  });

  it('rejects duplicates without leaving partial history (transaction)', async () => {
    const historyBefore = await prisma.inventoryHistory.count({ where: { pharmacyId } });
    const res = await request(app).post('/api/inventory').set(auth(ownerToken)).send({ pharmacyId, medicineId, quantity: 5, price: 10 });
    expect(res.status).toBe(409);
    expect(await prisma.inventoryHistory.count({ where: { pharmacyId } })).toBe(historyBefore);
  });

  it('validates quantities, prices and dates', async () => {
    const put = (body: object) => request(app).put(`/api/inventory/${inventoryId}`).set(auth(ownerToken)).send(body);
    expect((await put({ quantity: -1 })).status).toBe(400);
    expect((await put({ price: 1.234 })).status).toBe(400);
    expect((await put({ expiryDate: '31-01-2028' })).status).toBe(400);
    expect((await put({})).status).toBe(400);
  });

  it('enforces ownership: other owners and users cannot touch the row', async () => {
    expect((await request(app).put(`/api/inventory/${inventoryId}`).set(auth(otherOwnerToken)).send({ quantity: 1 })).status).toBe(404);
    expect((await request(app).put(`/api/inventory/${inventoryId}`).set(auth(userToken)).send({ quantity: 1 })).status).toBe(403);
    expect((await request(app).post('/api/inventory').set(auth(otherOwnerToken)).send({ pharmacyId, medicineId, quantity: 1, price: 1 })).status).toBe(404);
    expect((await request(app).get('/api/inventory/mine').query({ pharmacyId }).set(auth(otherOwnerToken))).status).toBe(404);
    expect((await request(app).get('/api/inventory/mine').query({ pharmacyId })).status).toBe(401);
  });

  it('drops to LOW_STOCK, records history and notifies the owner', async () => {
    const res = await request(app).put(`/api/inventory/${inventoryId}`).set(auth(ownerToken)).send({ quantity: 4, note: 'Counted shelf' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('LOW_STOCK');
    expect(res.body.data.changeType).toBe('QUANTITY_ADJUSTMENT');
    const h = await prisma.inventoryHistory.findFirstOrThrow({ where: { inventoryId }, orderBy: { id: 'desc' } });
    expect(h).toMatchObject({ previousQuantity: 40, newQuantity: 4, note: 'Counted shelf' });
    expect(await prisma.notification.count({ where: { userId: ownerId, type: 'RESTOCK_NEEDED' } })).toBe(1);
  });

  it('notifies users who saved the pharmacy when stock comes back', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: demoAccounts.user } });
    await request(app).post('/api/users/me/favorites').set(auth(userToken)).send({ pharmacyId });
    await request(app).put(`/api/inventory/${inventoryId}`).set(auth(ownerToken)).send({ isAvailable: false });
    const out = await prisma.pharmacyInventory.findUniqueOrThrow({ where: { id: inventoryId } });
    expect(out.isAvailable).toBe(false);
    const before = await prisma.notification.count({ where: { userId: user.id, type: 'AVAILABILITY_CHANGED' } });
    const res = await request(app).put(`/api/inventory/${inventoryId}`).set(auth(ownerToken)).send({ isAvailable: true, quantity: 100 });
    expect(res.body.data.changeType).toBe('MARKED_AVAILABLE');
    expect(res.body.data.status).toBe('IN_STOCK');
    expect(await prisma.notification.count({ where: { userId: user.id, type: 'AVAILABILITY_CHANGED' } })).toBe(before + 1);
  });

  it('verify refreshes a stale row and logs VERIFIED', async () => {
    await prisma.pharmacyInventory.update({ where: { id: inventoryId }, data: { lastVerifiedAt: new Date(Date.now() - 200 * 3600_000) } });
    const stale = await request(app).get('/api/inventory/mine').query({ pharmacyId }).set(auth(ownerToken));
    expect(stale.body.data[0].status).toBe('UNVERIFIED_STALE');
    const res = await request(app).post(`/api/inventory/${inventoryId}/verify`).set(auth(ownerToken)).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('IN_STOCK');
    expect(res.body.data.freshness).toBe('FRESH');
  });

  it('shows the new row in public search once the pharmacy is approved', async () => {
    const res = await request(app).get('/api/inventory/search').query({ medicineId, pageSize: 100 });
    const row = res.body.data.find((r: { inventoryId: number }) => r.inventoryId === inventoryId);
    expect(row).toBeDefined();
    expect(row.quantity).toBe(100);
    expect(row.quantityConfirmed).toBe(true);
  });

  it('returns paginated history newest first', async () => {
    const res = await request(app).get('/api/inventory/history').query({ pharmacyId, pageSize: 2 }).set(auth(ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].changeType).toBe('VERIFIED');
    expect(res.body.meta.total).toBeGreaterThanOrEqual(5);
  });

  it('serves analytics for a seeded pharmacy, flagging synthetic demand', async () => {
    const token = await loginAs(app, demoAccounts.pharmacy);
    const seeded = await prisma.pharmacy.findFirstOrThrow({ where: { owner: { email: demoAccounts.pharmacy }, status: 'APPROVED' } });
    const res = await request(app).get('/api/inventory/analytics').query({ pharmacyId: seeded.id }).set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.data.demandIsSynthetic).toBe(true);
    expect(res.body.data.dailyDemand.length).toBe(30);
    expect(res.body.data.topMedicines.length).toBeGreaterThan(0);
    expect(res.body.data.stockSummary.totalItems).toBeGreaterThan(0);
    expect((await request(app).get('/api/inventory/analytics').query({ pharmacyId: seeded.id }).set(auth(ownerToken))).status).toBe(404);
  });

  it('admins can manage any pharmacy inventory', async () => {
    const res = await request(app).put(`/api/inventory/${inventoryId}`).set(auth(adminToken)).send({ price: 30 });
    expect(res.status).toBe(200);
    expect(res.body.data.changeType).toBe('PRICE_CHANGE');
  });
});
