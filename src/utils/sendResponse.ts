import type { Response } from 'express';

export default function sendResponse<T>(res: Response, status: number, message: string, data?: T) {
  res.status(status).json({ success: true, message, data });
}
