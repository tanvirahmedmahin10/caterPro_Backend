import { bookingController } from "./booking.controller.js";
import express from "express";

const router=express.Router()

router.get('/',bookingController.getAllBookings)

export const BookingRoutes=router