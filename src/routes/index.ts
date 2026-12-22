import { Router } from 'express';
import { createBookingRoutes } from '../modules/booking/booking.route.js';
import { HealthRoutes } from '../modules/health/health.route.js';
import type { createAuth } from '../modules/auth/auth.config.js';
import { createUserRoleRoutes } from '../modules/user-role/user-role.route.js';
import { createCategoryRoutes } from '../modules/category/category.route.js';
import { createPackageRoutes } from '../modules/package/package.route.js';
import { reviewRoutes } from '../modules/review/review.route.js';
import { createAnalyticsRoutes } from '../modules/analytics/analytics.route.js';
import { createChatRoutes } from '../modules/chat/chat.routes.js';
import { createPaymentHistoryRoutes } from '../modules/payment/payment.route.js';

export default function createRoutes(auth?: ReturnType<typeof createAuth>) {
  const router = Router();
  router.use('/health', HealthRoutes);
  router.use('/bookings', createBookingRoutes(auth));
  router.use('/categories', createCategoryRoutes(auth));
  router.use('/reviews', reviewRoutes);
  if (auth) {
    router.use('/payments', createPaymentHistoryRoutes(auth));
    router.use('/analytics', createAnalyticsRoutes(auth));
    router.use('/users', createUserRoleRoutes(auth));
    const packages = createPackageRoutes(auth);
    router.use('/packages', packages.catalog);
    router.use('/management/packages', packages.management);
    router.use('/chats', createChatRoutes(auth));
  }
  return router;
}
