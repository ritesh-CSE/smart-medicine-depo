import { Router } from 'express';
import { authenticate, requireUser } from '../../middleware/auth';
import { authLimiter } from '../../middleware/rateLimiter';
import { validateBody } from '../../lib/validation';
import { sendSuccess } from '../../lib/http';
import { changePasswordSchema, loginSchema, registerSchema, updateProfileSchema } from './auth.schemas';
import * as authService from './auth.service';

export const authRouter = Router();

authRouter.post('/register', authLimiter, validateBody(registerSchema), async (req, res) => {
  sendSuccess(res, await authService.register(req.body, req), 201);
});

authRouter.post('/login', authLimiter, validateBody(loginSchema), async (req, res) => {
  sendSuccess(res, await authService.login(req.body));
});

authRouter.get('/me', authenticate, async (req, res) => {
  sendSuccess(res, await authService.getProfile(requireUser(req).id));
});

authRouter.put('/me', authenticate, validateBody(updateProfileSchema), async (req, res) => {
  sendSuccess(res, await authService.updateProfile(requireUser(req).id, req.body, req));
});

authRouter.put('/password', authenticate, authLimiter, validateBody(changePasswordSchema), async (req, res) => {
  await authService.changePassword(requireUser(req).id, req.body, req);
  sendSuccess(res, { message: 'Password updated' });
});
