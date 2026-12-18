


import { Request, Response } from "express";
import app from "./app.js";



const port = 8000;


const server = app.listen(port, () => {
  console.log(
    `Server is running on http://localhost:${port}`,
  );
});