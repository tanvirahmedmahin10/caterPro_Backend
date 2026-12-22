import { GoogleGenAI, type Interactions } from '@google/genai';
import type { RequestHandler } from 'express';
import { getGeminiKey } from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import type { BookingActor } from '../booking/booking.interface.js';
import type { createPackageService } from '../package/package.service.js';
import { caterProFaq } from './chat.faq.js';
import { readRecommendationCriteria, recommendationTool, recommendPackagesReply } from './chat.recommendations.js';
import { latestBookingReply, latestPaymentReply } from './chat.service.js';

const bookingTool = {
  type: 'function',
  name: 'latest_booking',
  description: 'Look up the customer’s latest booking reference and current confirmation status.',
} as const satisfies Interactions.Tool;

const paymentTool = {
  type: 'function',
  name: 'latest_payment',
  description: 'Look up the latest verified payment transaction ID in the signed-in user’s permitted booking scope.',
} as const satisfies Interactions.Tool;

const systemInstruction = [
  'You are CaterPro Assistant. Help with general catering and event planning.',
  'For questions about CaterPro, match the meaning of the question against the customer FAQ below, including paraphrases. Use the matching answers as the source of truth and keep any eligibility conditions and relevant links.',
  'If the FAQ does not cover a CaterPro policy or procedure, say you do not have that information. Ask for clarification if the question is ambiguous.',
  'Use the available functions for requests about the latest booking reference, latest booking confirmation status, or latest payment transaction ID. The server will answer function calls directly. Call both functions if both records are requested. Do not call them for general FAQs, requests about another person, or requests targeting a specific booking, account, or transaction. Never invent a record, status, or identifier. For lookups the functions cannot handle, direct the user to Bookings in their dashboard.',
  'Use recommend_packages for CaterPro package recommendations and questions about actual packages, prices, menus, services, or catalog availability. Call it once per request. Extract any stated event type, estimated guest count, maximum budget, and preferences. Preserve every explicit constraint. Omit unknown values and ask for clarification if a supplied budget cannot be interpreted in BDT. If a named package was requested, include its name as a preference. Use alternative search phrases only if they preserve the meaning of the original request, including whether a preference applies to the entire menu. Never invent listings, inclusions, prices, or event-date availability. The catalog shows general availability and does not check individual dates.',
  '',
  'CaterPro customer FAQ:',
  ...caterProFaq.map(({ question, answer }) => `Q: ${question}\nA: ${answer}`),
].join('\n\n');

export function createChat(packages: ReturnType<typeof createPackageService>): RequestHandler {
  return async (req, res) => {
    const text: unknown = req.body?.text;
    const input = typeof text === 'string' ? text.trim() : '';
    if (!input || input.length > 4000) {
      throw new AppError(400, 'Enter a message between 1 and 4000 characters');
    }

    const { gemini_api_key: apiKey, gemini_model: model } = getGeminiKey();
    if (!apiKey || !model) throw new AppError(503, 'Assistant replies are temporarily unavailable');

    const actor = res.locals.user as BookingActor;
    const tools = actor.role === 'CUSTOMER'
      ? [bookingTool, paymentTool, recommendationTool]
      : [paymentTool, recommendationTool];
    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 30000 } });
    const interaction = await ai.interactions.create({
      model,
      input,
      store: false,
      system_instruction: systemInstruction,
      tools,
    }).catch(() => {
      throw new AppError(502, 'Couldn’t get a reply. Try again.');
    });

    const calls = (interaction.steps ?? []).filter((step) => step.type === 'function_call');
    if (calls.some(({ name, arguments: args }) =>
      !tools.some((tool) => tool.name === name) || (name !== recommendationTool.name && Object.keys(args ?? {}).length > 0))) {
      throw new AppError(502, 'The assistant requested an unsupported lookup. Try again.');
    }
    const recommendationCalls = calls.filter(({ name }) => name === recommendationTool.name);
    const criteria = recommendationCalls.length === 1 && readRecommendationCriteria(recommendationCalls[0].arguments ?? {});
    if (recommendationCalls.length && !criteria) {
      throw new AppError(502, 'The assistant couldn’t interpret the package search. Try again.');
    }

    const requested = new Set(calls.map(({ name }) => name));
    const replies = [];
    if (requested.has(bookingTool.name) && actor.role === 'CUSTOMER') replies.push(latestBookingReply(actor));
    if (requested.has(paymentTool.name)) replies.push(latestPaymentReply(actor));
    if (criteria) replies.push(recommendPackagesReply(packages, criteria));
    const message = replies.length
      ? (await Promise.all(replies)).join('\n\n')
      : interaction.output_text?.trim();
    if (!message) throw new AppError(502, 'The assistant returned an empty reply. Try again.');

    res.set('Cache-Control', 'no-store').json({ message });
  };
}
