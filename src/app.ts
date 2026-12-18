import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import { bookingController } from './modules/booking/booking.controller.js';
import router from './routes/index.js';
import globalErrorHandler from './middlewares/globalErrorHandler.js';


const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/v1",router)
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Express TypeScript API is running',
  });
});
app.use(globalErrorHandler)

export default app;