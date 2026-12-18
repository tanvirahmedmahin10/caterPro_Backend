import { IBooking } from "./booking.interface.js"
import { Booking } from "./booking.model.js"

const getAllBookings=async()=>{
     const booking=await Booking.find()
return booking
}
const createBookings=async(payload:IBooking)=>{
    const existingBranch=await Booking.findOne({
        bookingId:payload.bookingId
    })
    if(existingBranch){
        throw new Error(`Branch with code ${payload.bookingId} already exists`)
    }
const booking=await Booking.create(payload)
return booking
}

const getBookingById=async(id:string)=>{
    const booking =await Booking.findById(id)
    if(!booking){
        throw new Error(`Branch with id ${id} not found`)
    }
    return booking
}
export const BookingService={
    getAllBookings,
    createBookings,
    getBookingById
}