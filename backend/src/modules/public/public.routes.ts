import { Router } from 'express';
import { sendSuccess } from '../../lib/http';
import { getPlatformStats } from './public.service';

export const publicRouter = Router();

/** GET /api/public/stats - live counts shown on the landing page. */
publicRouter.get('/stats', async (_req, res) => {
  sendSuccess(res, await getPlatformStats());
});
