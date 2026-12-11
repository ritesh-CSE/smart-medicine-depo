import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { apiLimiter } from './middleware/rateLimiter';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { healthRouter } from './modules/health/health.routes';
import { publicRouter } from './modules/public/public.routes';
import { authRouter } from './modules/auth/auth.routes';
import { usersRouter } from './modules/users/users.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { adminOpsRouter } from './modules/admin/adminOps.routes';
import { bloodBanksMineRouter, hospitalsMineRouter, pharmaciesMineRouter } from './modules/facilities/myFacilities.routes';
import { medicinesRouter } from './modules/medicines/medicines.routes';
import { pharmaciesRouter } from './modules/pharmacies/pharmacies.routes';
import { inventoryRouter } from './modules/inventory/inventory.routes';
import { locatorRouter } from './modules/locator/locator.routes';
import { predictionsRouter } from './modules/predictions/predictions.routes';
import { bloodBanksRouter, bloodSearchRouter } from './modules/emergency/bloodBanks.routes';
import { bedSearchRouter, hospitalsRouter } from './modules/emergency/hospitals.routes';
import { openApiDocument } from './docs/openapi';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // correct client IPs behind Render/Vercel proxies

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / server-to-server requests (no Origin header) and whitelisted origins.
        if (!origin || env.CORS_ORIGINS.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  if (env.NODE_ENV === 'development') app.use(morgan('dev'));

  app.use('/api/health', healthRouter); // not rate limited: used by uptime monitors
  app.use('/api', apiLimiter);
  app.use('/api/public', publicRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/medicines', medicinesRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/locator', locatorRouter);
  app.use('/api/pharmacies', pharmaciesMineRouter); // /mine must win over /:id
  app.use('/api/pharmacies', pharmaciesRouter);
  app.use('/api/hospitals', hospitalsMineRouter); // /mine must win over /:id
  app.use('/api/hospitals', hospitalsRouter);
  app.use('/api/blood-banks', bloodBanksMineRouter);
  app.use('/api/blood-banks', bloodBanksRouter);
  app.use('/api/blood', bloodSearchRouter);
  app.use('/api/beds', bedSearchRouter);
  app.use('/api/predictions', predictionsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/admin', adminOpsRouter);

  // Swagger UI needs inline scripts, so relax CSP for the docs route only.
  app.use(
    '/api/docs',
    helmet({ contentSecurityPolicy: false }),
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, { customSiteTitle: 'Smart Medicine Locator API' }),
  );
  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApiDocument);
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
