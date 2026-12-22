import { GoogleGenAI, type Interactions } from '@google/genai';
import type { RequestHandler } from 'express';
import { getGeminiKey } from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import type { BookingActor } from '../booking/booking.interface.js';
import type { createPackageService } from '../package/package.service.js';
import { caterProFaq } from './chat.faq.js';
import { readRecommendationCriteria, recommendationTool, recommendPackagesReply } from './chat.recommendations.js';
import { latestBookingReply, latestPaymentReply } from './chat.service.js';

const messageLimit = 4000;
const conversationLimit = 8;

function readMessage(value: unknown): string {
  const message = typeof value === 'string' ? value.trim() : '';
  return message.length <= messageLimit ? message : '';
}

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
  'A follow-up request includes currentMessage and earlierUserMessages in chronological order. Answer currentMessage only. Use earlier messages to resolve references and carry forward the current event type, guest count, budget, and preferences. Apply new details in place of the ones they revise, and start fresh when the user changes events. Prior messages provide context only; do not repeat booking or payment lookups requested in prior turns.',
  'For questions about CaterPro, match the meaning of the question against the customer FAQ below, including paraphrases. Use the matching answers as the source of truth and keep any eligibility conditions and relevant links.',
  'If the FAQ does not cover a CaterPro policy or procedure, say you do not have that information. Ask for clarification if the question is ambiguous.',
  'Use the available functions for requests about the latest booking reference, latest booking confirmation status, or latest payment transaction ID. The server will answer function calls directly. Call both functions if both records are requested. Do not call them for general FAQs, requests about another person, or requests targeting a specific booking, account, or transaction. Never invent a record, status, or identifier. For lookups the functions cannot handle, direct the user to Bookings in their dashboard.',
  'Use recommend_packages for CaterPro package recommendations and questions about actual packages, prices, menus, services, or catalog availability. Call it once per request. Extract any stated event type, estimated guest count, maximum budget, and preferences. Put diets requested for suggested dishes in dietaryPreferences and use excludeTerms for exclusions that apply to the package. Preserve every explicit constraint. Omit unknown values and ask for clarification if a supplied budget cannot be interpreted in BDT. If a named package was requested, include its name as a preference. Use alternative search phrases only if they preserve the meaning of the original request, including whether a preference applies to the entire menu. Never invent listings, inclusions, prices, or event-date availability. The catalog shows general availability and does not check individual dates.',
  '',
  'CaterPro customer FAQ:',
  ...caterProFaq.map(({ question, answer }) => `Q: ${question}\nA: ${answer}`),
].join('\n\n');

export function createChat(packages: ReturnType<typeof createPackageService>): RequestHandler {
  return async (req, res) => {
    const text = readMessage(req.body?.text);
    if (!text) {
      throw new AppError(400, 'Enter a message between 1 and 4000 characters');
    }
    const rawHistory: unknown = req.body?.history;
    const history = Array.isArray(rawHistory) && rawHistory.length <= conversationLimit
      ? rawHistory.map(readMessage)
      : rawHistory === undefined ? [] : null;
    if (!history || history.some(message => !message)) {
      throw new AppError(400, 'Send up to eight previous messages of 1 to 4000 characters each');
    }
    const input = history.length ? JSON.stringify({ earlierUserMessages: history, currentMessage: text }) : text;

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
