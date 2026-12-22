import { Router } from "express";
import { getGeminiKey } from "../../config/env.js";
import { GoogleGenAI } from "@google/genai";
import type { createAuth } from '../auth/auth.config.js';
import { requireRole, requireUser } from '../auth/auth.middleware.js';
import { createPackageService } from '../package/package.service.js';
import { createChat } from './chat.controller.js';

export function createChatRoutes(auth: ReturnType<typeof createAuth>) {
    const chatRouter = Router();
    chatRouter.post('/', requireUser(auth), requireRole('CUSTOMER', 'MANAGER', 'ADMIN'), createChat(createPackageService(auth)));
    chatRouter.use(demoRoutes);
    return chatRouter;
}

const demoRoutes = Router();
const env = getGeminiKey();
const ai = new GoogleGenAI({ apiKey: env.gemini_api_key });

demoRoutes.get('/general',async(req,res)=>{
    const interaction = await ai.interactions.create({
        model:env.gemini_model as string,
        input:'how earth rotates'
    })
    console.log(interaction.output_text)
    res.send({
        message:interaction.output_text
    })
})

demoRoutes.get("/stream", async(req, res) => {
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
