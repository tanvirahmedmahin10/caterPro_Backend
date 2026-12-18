import { NextFunction, Request, Response } from "express";
import { BookingService } from "./booking.service.js";

const getAllBookings=async(req:Request, res:Response,next:NextFunction) => {
  const result=await BookingService.getAllBookings()

  try{
res.status(200).json({
    success: true,
    data: result,
  });
  }
  catch(error){
  next(error)
  }
  }

  const createBooking=async(req:Request, res:Response,next:NextFunction) => {

  try{

    const result=await BookingService.createBookings(req.body)

res.status(200).json({
    success: true,
    data: result,
  });
  }
  catch(error){
  next(error)
  }
  }
  const getBookingById=async(req:Request, res:Response,next:NextFunction) => {
  

  try{
    const {id}=req.params as {id:string}
    const result=await BookingService.getBookingById(id)
res.status(200).json({
    success: true,
    data: result,
  });
  }
  catch(error){
  next(error)
  }
  }
  export const bookingController={
    getAllBookings,
    createBooking,
    getBookingById
  }

