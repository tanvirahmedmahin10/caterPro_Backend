import { Router } from 'express';
import { getLatestReviews } from './review.controller.js';

export const reviewRoutes = Router();
reviewRoutes.get('/', getLatestReviews);
