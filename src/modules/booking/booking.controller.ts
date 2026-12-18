import { NextFunction, Request, Response } from "express";
import { BookingService } from "./booking.service.js";

const getAllBookings=(req:Request, res:Response,next:NextFunction) => {

  try{
res.status(200).json({
    success: true,
    data: BookingService.getAllBookings(),
  });
  }
  catch(error){
  next(error)
  }
  }
  export const bookingController={
    getAllBookings
  }