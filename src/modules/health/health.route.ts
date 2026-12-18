import { Router } from 'express';
import { healthController } from './health.controller.js';

const router = Router();

router.get('/', healthController.checkHealth);

export const HealthRoutes = router;
