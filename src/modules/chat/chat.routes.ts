import { Router } from 'express';
import type { createAuth } from '../auth/auth.config.js';
import { requireRole, requireUser } from '../auth/auth.middleware.js';
import { createPackageService } from '../package/package.service.js';
import { createChat } from './chat.controller.js';

export function createChatRoutes(auth: ReturnType<typeof createAuth>) {
  const chatRouter = Router();
  chatRouter.post('/', requireUser(auth), requireRole('CUSTOMER', 'MANAGER', 'ADMIN'), createChat(createPackageService(auth)));
  return chatRouter;
}
