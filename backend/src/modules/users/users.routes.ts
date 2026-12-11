import { Router } from 'express';
import { z } from 'zod';
import { ApprovalStatus } from '@prisma/client';
import { authenticate, requireUser } from '../../middleware/auth';
import { parseWith, validateBody } from '../../lib/validation';
import { sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';

export const usersRouter = Router();
usersRouter.use(authenticate);

const pharmacyCardSelect = {
  id: true,
  name: true,
  address: true,
  city: true,
  phone: true,
  latitude: true,
  longitude: true,
  is24x7: true,
  openingHours: true,
  status: true,
  isDemo: true,
  locationVerified: true,
} as const;

/** GET /api/users/me/favorites - saved pharmacies (any approval state, so a suspended one is visible as such). */
usersRouter.get('/me/favorites', async (req, res) => {
  const favorites = await prisma.favorite.findMany({
    where: { userId: requireUser(req).id },
    orderBy: { createdAt: 'desc' },
    select: { id: true, createdAt: true, pharmacy: { select: pharmacyCardSelect } },
  });
  sendSuccess(res, favorites);
});

const addFavoriteSchema = z.object({ pharmacyId: z.number().int().positive() }).strict();

usersRouter.post('/me/favorites', validateBody(addFavoriteSchema), async (req, res) => {
  const user = requireUser(req);
  const { pharmacyId } = req.body as z.infer<typeof addFavoriteSchema>;
  const pharmacy = await prisma.pharmacy.findFirst({ where: { id: pharmacyId, status: ApprovalStatus.APPROVED }, select: { id: true } });
  if (!pharmacy) throw AppError.notFound('Pharmacy not found');
  const favorite = await prisma.favorite.upsert({
    where: { userId_pharmacyId: { userId: user.id, pharmacyId } },
    update: {},
    create: { userId: user.id, pharmacyId },
    select: { id: true, createdAt: true, pharmacy: { select: pharmacyCardSelect } },
  });
  sendSuccess(res, favorite, 201);
});

usersRouter.delete('/me/favorites/:pharmacyId', async (req, res) => {
  const { pharmacyId } = parseWith(z.object({ pharmacyId: z.coerce.number().int().positive() }), req.params);
  const result = await prisma.favorite.deleteMany({ where: { userId: requireUser(req).id, pharmacyId } });
  if (result.count === 0) throw AppError.notFound('Favourite not found');
  sendSuccess(res, { removed: true });
});

/** GET /api/users/me/searches - the signed-in user's recent medicine searches. */
usersRouter.get('/me/searches', async (req, res) => {
  const { limit } = parseWith(z.object({ limit: z.coerce.number().int().min(1).max(50).default(10) }), req.query);
  const searches = await prisma.medicineSearchLog.findMany({
    where: { userId: requireUser(req).id },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      query: true,
      searchType: true,
      resultsCount: true,
      createdAt: true,
      medicine: { select: { id: true, name: true, genericName: true } },
    },
  });
  sendSuccess(res, searches);
});
