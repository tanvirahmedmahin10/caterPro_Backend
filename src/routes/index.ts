import { Router } from 'express';
import { BookingRoutes } from '../modules/booking/booking.route.js';
import { HealthRoutes } from '../modules/health/health.route.js';

const router = Router();

const moduleRoutes = [
  {
    path: '/health',
    route: HealthRoutes,
  },
  {
    path: '/bookings',
    route: BookingRoutes,
  },
];
moduleRoutes.forEach((route) => {
  router.use(route.path, route.route);
});
export default router;
