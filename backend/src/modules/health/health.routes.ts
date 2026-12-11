import { Router } from 'express';
import axios from 'axios';
import { prisma } from '../../lib/prisma';
import { env } from '../../config/env';

export const healthRouter = Router();

type ComponentStatus = 'up' | 'down';

async function checkDatabase(): Promise<ComponentStatus> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return 'up';
  } catch {
    return 'down';
  }
}

async function checkMlService(): Promise<ComponentStatus> {
  try {
    const response = await axios.get(`${env.ML_SERVICE_URL}/health`, { timeout: 2000 });
    return response.status === 200 ? 'up' : 'down';
  } catch {
    return 'down';
  }
}

/**
 * GET /api/health
 * Liveness + dependency check used by hosting platforms.
 * The API is "ok" when the database is reachable; the ML service is reported
 * separately because the rest of the platform keeps working without it.
 */
healthRouter.get('/', async (_req, res) => {
  const [database, mlService] = await Promise.all([checkDatabase(), checkMlService()]);
  const healthy = database === 'up';
  res.status(healthy ? 200 : 503).json({
    success: healthy,
    data: {
      status: healthy ? 'ok' : 'degraded',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      components: { api: 'up', database, mlService },
    },
  });
});
