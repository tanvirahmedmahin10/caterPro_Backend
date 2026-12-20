import type { Response } from 'express';

export default function sendResponse<T>(res: Response, status: number, message: string, data?: T, meta?: object) {
  res.status(status).json({ success: true, message, data, meta });
}
