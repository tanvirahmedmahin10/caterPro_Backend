import { NextFunction, Request, Response } from "express"

const globalErrorHandler=(err:any,req:Request,res:Response,next:NextFunction)=>{

    res.status(500).json({
        sucess:false,
        message:err.message||"Internal Sever Error"
    })
}

export default globalErrorHandler