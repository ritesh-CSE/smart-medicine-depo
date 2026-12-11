import request from 'supertest';
import jwt from 'jsonwebtoken';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { containsSecretKeys, DEMO_PASSWORD, demoAccounts, loginAs, uniqueEmail } from './helpers/auth';

const app = createApp();
const strongPassword = 'Str0ngPass';

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/auth/register', () => {
  it('creates a USER account by default and returns a token without secrets', async () => {
    const email = uniqueEmail('reg');
    const res = await request(app).post('/api/auth/register').send({ name: 'New Person', email, password: strongPassword });
    expect(res.status).toBe(201);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).toMatchObject({ email, role: 'USER', isActive: true });
    expect(containsSecretKeys(res.body)).toBe(false);

    const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(stored.passwordHash).not.toBe(strongPassword);
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(await prisma.auditLog.count({ where: { action: 'USER_REGISTERED', entityId: String(stored.id) } })).toBe(1);
  });

  it('normalises email case and whitespace', async () => {
    const email = uniqueEmail('case');
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Case Test', email: `  ${email.toUpperCase()}  `, password: strongPassword });
    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe(email);
  });

  it('allows facility roles to self-register', async () => {
    for (const role of ['PHARMACY_OWNER', 'HOSPITAL_OPERATOR', 'BLOOD_BANK_OPERATOR']) {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Facility Person', email: uniqueEmail(role.toLowerCase()), password: strongPassword, role });
      expect(res.status).toBe(201);
      expect(res.body.data.user.role).toBe(role);
    }
  });

  it('refuses self-registration as ADMIN', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Sneaky', email: uniqueEmail('admin'), password: strongPassword, role: 'ADMIN' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects unexpected fields (mass assignment)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Sneaky', email: uniqueEmail('mass'), password: strongPassword, isActive: false, passwordHash: 'x' });
    expect(res.status).toBe(400);
  });

  it('rejects a duplicate email with 409', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Dup', email: demoAccounts.user, password: strongPassword });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it.each([
    ['too short', 'Ab1'],
    ['no uppercase', 'lowercase1'],
    ['no digit', 'NoDigitsHere'],
  ])('rejects a weak password (%s)', async (_label, password) => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Weak', email: uniqueEmail('weak'), password });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('password');
  });

  it('rejects an invalid email and a missing name', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'not-an-email', password: strongPassword });
    expect(res.status).toBe(400);
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['name', 'email']));
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with valid credentials and records last login', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: demoAccounts.pharmacy, password: DEMO_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe('PHARMACY_OWNER');
    expect(res.body.data.tokenType).toBe('Bearer');
    expect(res.body.data.user.lastLoginAt).not.toBeNull();
    expect(containsSecretKeys(res.body)).toBe(false);

    const decoded = jwt.verify(res.body.data.token, env.JWT_SECRET) as jwt.JwtPayload;
    expect(decoded.sub).toBe(String(res.body.data.user.id));
    expect(decoded.role).toBe('PHARMACY_OWNER');
  });

  it('returns the same generic 401 for a wrong password and an unknown email', async () => {
    const wrongPassword = await request(app).post('/api/auth/login').send({ email: demoAccounts.user, password: 'Wrong1234' });
    const unknownEmail = await request(app).post('/api/auth/login').send({ email: 'nobody@demo.local', password: 'Wrong1234' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.body.error.message).toBe('Invalid email or password');
  });

  it('rejects a disabled account with 403 after the password is verified', async () => {
    const email = uniqueEmail('disabled');
    await request(app).post('/api/auth/register').send({ name: 'Disabled', email, password: strongPassword });
    await prisma.user.update({ where: { email }, data: { isActive: false } });
    const res = await request(app).post('/api/auth/login').send({ email, password: strongPassword });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('rejects a missing password with 400', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: demoAccounts.user });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/auth/me and token handling', () => {
  it('returns the profile for a valid token', async () => {
    const token = await loginAs(app, demoAccounts.user);
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(demoAccounts.user);
    expect(containsSecretKeys(res.body)).toBe(false);
  });

  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it.each([
    ['garbage token', 'Bearer not-a-jwt'],
    ['wrong scheme', 'Basic abc'],
    ['token signed with another secret', `Bearer ${jwt.sign({ role: 'ADMIN' }, 'x'.repeat(40), { subject: '1' })}`],
  ])('rejects a %s', async (_label, header) => {
    const res = await request(app).get('/api/auth/me').set('Authorization', header);
    expect(res.status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: demoAccounts.user } });
    const expired = jwt.sign({ role: user.role }, env.JWT_SECRET, {
      subject: String(user.id),
      issuer: 'smart-medicine-locator-api',
      audience: 'smart-medicine-locator-web',
      expiresIn: -10,
    });
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects a tampered role claim (alg none)', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: demoAccounts.user } });
    const unsigned = jwt.sign({ role: 'ADMIN' }, '', {
      algorithm: 'none',
      subject: String(user.id),
      issuer: 'smart-medicine-locator-api',
      audience: 'smart-medicine-locator-web',
    });
    const res = await request(app).get('/api/admin/dashboard').set('Authorization', `Bearer ${unsigned}`);
    expect(res.status).toBe(401);
  });

  it('invalidates existing tokens once an account is deactivated', async () => {
    const email = uniqueEmail('revoked');
    const reg = await request(app).post('/api/auth/register').send({ name: 'Revoked', email, password: strongPassword });
    const token = reg.body.data.token as string;
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(200);
    await prisma.user.update({ where: { email }, data: { isActive: false } });
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(401);
  });
});

describe('profile and password', () => {
  it('updates name and phone and rejects unknown fields', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Profile Person', email: uniqueEmail('profile'), password: strongPassword });
    const token = reg.body.data.token as string;
    const res = await request(app)
      .put('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Renamed Person', phone: '+91 98765 43210' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: 'Renamed Person', phone: '+91 98765 43210' });

    const forbiddenField = await request(app).put('/api/auth/me').set('Authorization', `Bearer ${token}`).send({ role: 'ADMIN' });
    expect(forbiddenField.status).toBe(400);
  });

  it('changes the password only when the current password is correct', async () => {
    const email = uniqueEmail('pw');
    const reg = await request(app).post('/api/auth/register').send({ name: 'Pw Person', email, password: strongPassword });
    const token = reg.body.data.token as string;

    const wrong = await request(app)
      .put('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'Nope12345', newPassword: 'N3wPassword' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('INVALID_CURRENT_PASSWORD');

    const ok = await request(app)
      .put('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: strongPassword, newPassword: 'N3wPassword' });
    expect(ok.status).toBe(200);

    expect((await request(app).post('/api/auth/login').send({ email, password: strongPassword })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'N3wPassword' })).status).toBe(200);
  });
});
