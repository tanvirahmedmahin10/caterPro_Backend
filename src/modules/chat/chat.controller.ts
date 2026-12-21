import { GoogleGenAI } from '@google/genai';
import type { RequestHandler } from 'express';
import { getGeminiKey } from '../../config/env.js';
import AppError from '../../errors/AppError.js';

export const createChat: RequestHandler = async (req, res) => {
  const text: unknown = req.body?.text;
  const input = typeof text === 'string' ? text.trim() : '';
  if (!input || input.length > 4000) {
    throw new AppError(400, 'Enter a message between 1 and 4000 characters');
  }

  const { gemini_api_key: apiKey, gemini_model: model } = getGeminiKey();
  if (!apiKey || !model) throw new AppError(503, 'Assistant replies are temporarily unavailable');

  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 30000 } });
  const interaction = await ai.interactions.create({
    model,
    input,
    store: false,
    system_instruction:
      'You are CaterPro Assistant. Help with general catering and event planning. For current packages, availability, and prices, direct users to the CaterPro catalog.',
  }).catch(() => {
    throw new AppError(502, 'Couldn’t get a reply. Try again.');
  });

  const message = interaction.output_text?.trim();
  if (!message) throw new AppError(502, 'The assistant returned an empty reply. Try again.');

  res.set('Cache-Control', 'no-store').json({ message });
};
