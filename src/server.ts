


import { Request, Response } from "express";
import app from "./app.js";
import env from "./config/env.js";
import connectDB from "./config/db.js";



const port = 8000;



const startServer = async (): Promise<void> => {
  try {
    await connectDB();
    app.listen(env.PORT, () => {
      console.log(`Server running on port ${env.PORT}`);
    });
  } catch (error) {
    console.error('Application startup failed:', error);
    process.exit(1);
  }
};
startServer();