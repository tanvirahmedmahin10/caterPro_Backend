import { Router } from "express";
import { getGeminiKey } from "../../config/env.js";
import { GoogleGenAI } from "@google/genai";

export const chatRouter=Router()
const env=getGeminiKey()
const ai = new GoogleGenAI({apiKey:env.gemini_api_key});

chatRouter.get('/general',async(req,res)=>{
    const interaction = await ai.interactions.create({
        model:env.gemini_model as string,
        input:'how earth rotates'
    })
    console.log(interaction.output_text)
    res.send({
        message:interaction.output_text
    })
})

chatRouter.get("/stream", async(req, res) => {
  res.setHeader("Content-Type", "text/plain");
 const stream = await ai.interactions.create({
        model:env.gemini_model as string,
        input:'explain in one line patato fries is good for health',
        stream:true
    })
 
for await (const event of stream) {
  console.log(event);
}
 
  console.log("Stream completed");
   res.end();
});