import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { demoAccounts, loginAs, uniqueEmail } from './helpers/auth';

const app = createApp();
let userToken: string;
let otherToken: string;

beforeAll(async () => {
  userToken = await loginAs(app, demoAccounts.user);
  const reg = await request(app).post('/api/auth/register').send({ name: 'Other', email: uniqueEmail('other'), password: 'Str0ngPass' });
  otherToken = reg.body.data.token;
});

afterAll(async () => {
  await prisma.$disconnect();
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('favourites', () => {
  it('lists the seeded favourites', async () => {
    const res = await request(app).get('/api/users/me/favorites').set(auth(userToken));
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(2);
    expect(res.body.data[0].pharmacy).toHaveProperty('name');
  });

  it('adds (idempotently) and removes an approved pharmacy', async () => {
    const pharmacy = await prisma.pharmacy.findFirstOrThrow({ where: { status: 'APPROVED' }, orderBy: { id: 'desc' } });
    const add = await request(app).post('/api/users/me/favorites').set(auth(otherToken)).send({ pharmacyId: pharmacy.id });
    expect(add.status).toBe(201);
    const again = await request(app).post('/api/users/me/favorites').set(auth(otherToken)).send({ pharmacyId: pharmacy.id });
    expect(again.status).toBe(201);
    const list = await request(app).get('/api/users/me/favorites').set(auth(otherToken));
    expect(list.body.data).toHaveLength(1);

    expect((await request(app).delete(`/api/users/me/favorites/${pharmacy.id}`).set(auth(otherToken))).status).toBe(200);
    expect((await request(app).delete(`/api/users/me/favorites/${pharmacy.id}`).set(auth(otherToken))).status).toBe(404);
  });

  it('refuses to favourite a pending pharmacy', async () => {
    const pending = await prisma.pharmacy.findFirstOrThrow({ where: { status: 'PENDING' } });
    const res = await request(app).post('/api/users/me/favorites').set(auth(otherToken)).send({ pharmacyId: pending.id });
    expect(res.status).toBe(404);
  });

  it('validates the request body', async () => {
    const res = await request(app).post('/api/users/me/favorites').set(auth(otherToken)).send({ pharmacyId: 'abc' });
    expect(res.status).toBe(400);
  });
});

describe('recent searches', () => {
  it('returns only the caller’s searches, newest first', async () => {
    const res = await request(app).get('/api/users/me/searches?limit=5').set(auth(userToken));
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeLessThanOrEqual(5);
    const times = res.body.data.map((s: { createdAt: string }) => new Date(s.createdAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);

    const other = await request(app).get('/api/users/me/searches').set(auth(otherToken));
    expect(other.body.data).toHaveLength(0);
  });
});

describe('notifications', () => {
  it('lists, marks one read and marks all read for the owner only', async () => {
    const ownerToken = await loginAs(app, demoAccounts.pharmacy);
    const list = await request(app).get('/api/notifications').set(auth(ownerToken));
    expect(list.status).toBe(200);
    expect(list.body.meta.unreadCount).toBeGreaterThan(0);
    const first = list.body.data[0];

    // Another user cannot touch it.
    expect((await request(app).patch(`/api/notifications/${first.id}/read`).set(auth(otherToken))).status).toBe(404);

    const one = await request(app).patch(`/api/notifications/${first.id}/read`).set(auth(ownerToken));
    expect(one.status).toBe(200);
    const after = await request(app).get('/api/notifications').set(auth(ownerToken));
    expect(after.body.meta.unreadCount).toBe(list.body.meta.unreadCount - 1);

    await request(app).patch('/api/notifications/read-all').set(auth(ownerToken));
    const unread = await request(app).get('/api/notifications?unreadOnly=true').set(auth(ownerToken));
    expect(unread.body.data).toHaveLength(0);
    expect(unread.body.meta.unreadCount).toBe(0);
  });
});
