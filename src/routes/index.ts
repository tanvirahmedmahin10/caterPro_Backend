import { Router } from 'express';
import { BookingRoutes } from '../modules/booking/booking.route.js';

const router = Router();
const moduleRoutes = [
  {
    path: '/bookings',
    route: BookingRoutes,
  },
];
moduleRoutes.forEach((route) => {
  router.use(route.path, route.route);
});
export default router;