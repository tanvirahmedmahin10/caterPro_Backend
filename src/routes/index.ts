import { Router } from 'express';
import { BookingRoutes } from '../modules/booking/booking.route.js';
import { HealthRoutes } from '../modules/health/health.route.js';
import type { createAuth } from '../modules/auth/auth.config.js';
import { createUserRoleRoutes } from '../modules/user-role/user-role.route.js';

export default function createRoutes(auth?: ReturnType<typeof createAuth>) {
  const router = Router();
  router.use('/health', HealthRoutes);
  router.use('/bookings', BookingRoutes);
  if (auth) router.use('/users', createUserRoleRoutes(auth));
  return router;
}
