import { bookingController } from "./booking.controller.js";
import express from "express";

const router=express.Router()

router.get('/',bookingController.getAllBookings)
router.post('/',bookingController.createBooking)
router.get('/:id',bookingController.getBookingById)
export const BookingRoutes=router