import { Router } from 'express';
import env from '../../config/env.js';

export function createSslcommerzReturnRoutes() {
  const router = Router();
  for (const result of ['success', 'fail', 'cancel']) {
    router.post(`/${result}`, (_req, res) => {
      // Browser returns are navigation only. They are not proof of payment.
      res.set('Cache-Control', 'no-store');
      res.redirect(303, new URL('/dashboard/customer/bookings?checkout=returned', env.CLIENT_ORIGIN).href);
    });
  }
  return router;
}
