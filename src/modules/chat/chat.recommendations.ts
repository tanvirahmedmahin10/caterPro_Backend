import type { Interactions } from '@google/genai';
import type { IMenuItem } from '../booking/booking.interface.js';
import type { createPackageService } from '../package/package.service.js';
import { isPositiveSafeInteger } from '../package/package.validation.js';

const termsSchema = { type: 'array', items: { type: 'string' } };
const groupsSchema = { type: 'array', items: termsSchema };

export const recommendationTool = {
  type: 'function',
  name: 'recommend_packages',
  description: 'Find available CaterPro packages and their actual prices, menus, and listed services.',
  parameters: {
    type: 'object',
    properties: {
      eventTerms: { ...termsSchema, description: 'Event type as short interchangeable catalog phrases, such as wedding and wedding reception.' },
      guestCount: { type: 'integer', description: 'Estimated guest count.' },
      budget: { type: 'number', description: 'Maximum budget in BDT (taka, not minor units).' },
      budgetBasis: { type: 'string', enum: ['total', 'per_guest'], description: 'Use total unless the user specifies a per-guest budget.' },
      preferences: { ...groupsSchema, description: 'One group of interchangeable phrases per requested food, cuisine, service, or other preference. Every group must match.' },
      dietaryPreferences: { ...groupsSchema, description: 'One group of interchangeable labels per diet that suggested dishes should match, such as ["vegetarian"] or ["gluten free", "without gluten"]. Only include diets the user explicitly requested for the menu.' },
      excludeTerms: { ...termsSchema, description: 'Specific phrases the user wants excluded from the listing or menu.' },
    },
  },
} as const satisfies Interactions.Tool;

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

function readTerms(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 12) return null;
  const terms = [];
  for (const term of value) {
    if (typeof term !== 'string' || term.length > 100) return null;
    const normalized = normalize(term);
    if (!normalized) return null;
    terms.push(normalized);
  }
  return terms;
}

function readGroups(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 12) return null;
  const groups: string[][] = [];
  for (const group of value) {
    const terms = readTerms(group);
    if (!terms?.length) return null;
    groups.push(terms);
  }
  return groups;
}

export function readRecommendationCriteria(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (Object.keys(value).some(key => !Object.hasOwn(recommendationTool.parameters.properties, key))) return null;
  const { eventTerms, guestCount, budget, budgetBasis, preferences, dietaryPreferences, excludeTerms } = value as Record<string, unknown>;
  const events = readTerms(eventTerms);
  const excluded = readTerms(excludeTerms);
  const preferred = readGroups(preferences);
  const diets = readGroups(dietaryPreferences);
  if (!events || !excluded || !preferred || !diets) return null;
  if (guestCount !== undefined && (typeof guestCount !== 'number' || !isPositiveSafeInteger(guestCount))) return null;
  if (budgetBasis !== undefined && budgetBasis !== 'total' && budgetBasis !== 'per_guest') return null;

  let budgetMinor: number | undefined;
  if (budget !== undefined) {
    if (typeof budget !== 'number') return null;
    budgetMinor = Math.round(budget * 100);
    if (!Number.isSafeInteger(budgetMinor) || budgetMinor < 0 || budgetMinor / 100 !== budget) return null;
  }

  return { events, guestCount, budgetMinor, budgetBasis, preferred, diets, excluded };
}

const bdt = new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT', maximumFractionDigits: 0 });

function formatPrice(minorUnits: number) {
  const fraction = minorUnits % 100;
  const whole = bdt.format((minorUnits - fraction) / 100);
  return fraction ? `${whole}.${String(fraction).padStart(2, '0')}` : whole;
}

function markdownText(value: string) {
  return value.trim().replace(/\s+/g, ' ').replace(/[!-/:-@\[-`{-~]/g, '\\$&');
}

function hasTerm(fields: string[], term: string) {
  return fields.some(field => field.replaceAll(` non ${term} `, ' ').replaceAll(` not ${term} `, ' ').includes(` ${term} `));
}

function formatDish(food: IMenuItem) {
  return `${markdownText(food.name)} (${markdownText(food.category)})`;
}

function selectMenuPicks(menu: { food: IMenuItem; fields: string[] }[], preferred: string[][], diets: string[][]) {
  const eligible = menu.filter(({ fields }) => diets.every(group => group.some(term => hasTerm(fields, term))));
  const ranked = eligible.map(({ food, fields }) => ({
    food,
    score: preferred.filter(group => group.some(term => hasTerm(fields, term))).length,
  })).sort((first, second) => second.score - first.score);

  const courses = new Map<string, IMenuItem>();
  for (const { food } of ranked) {
    const category = normalize(food.category);
    if (!courses.has(category)) courses.set(category, food);
    if (courses.size === 4) break;
  }
  return [...courses.values()];
}

export async function recommendPackagesReply(
  packages: ReturnType<typeof createPackageService>,
  { events, guestCount, budgetMinor, budgetBasis, preferred, diets, excluded }: NonNullable<ReturnType<typeof readRecommendationCriteria>>,
) {
  const totalBudget = budgetMinor !== undefined && budgetBasis !== 'per_guest';
  if (totalBudget && guestCount === undefined) {
    return 'How many guests are you planning for? I’ll use that with the total budget you shared to check available packages.';
  }

  const budgetDivisor = totalBudget ? (guestCount ?? 1) : 1;
  const maxPrice = Math.floor((budgetMinor ?? Number.MAX_SAFE_INTEGER) / budgetDivisor);
  const candidates = await packages.recommendationCandidates(guestCount, maxPrice);
  const matches: string[] = [];
  try {
    for (let item = await candidates.next(); item; item = await candidates.next()) {
      if (!isPositiveSafeInteger(item.pricePerPerson) || !isPositiveSafeInteger(item.minimumGuestCount)) continue;
      const total = guestCount === undefined ? undefined : item.pricePerPerson * guestCount;
      if (total !== undefined && (!Number.isSafeInteger(total) || (totalBudget && total > budgetMinor))) continue;

      const core = [item.name, item.categoryName, item.description, item.additionalInformation ?? '']
        .map(value => ` ${normalize(value)} `);
      if (events.length && !events.some(term => hasTerm(core, term))) continue;
      const menu = item.menuItems.map(food => ({
        food,
        fields: [food.name, food.category, food.description].map(value => ` ${normalize(value)} `),
      }));
      const fields = [...core, ...menu.flatMap(({ fields }) => fields)];
      if (preferred.some(group => !group.some(term => hasTerm(fields, term)))) continue;
      if (excluded.some(term => hasTerm(fields, term))) continue;
      const picks = selectMenuPicks(menu, preferred, diets);
      if (!picks.length) continue;

      matches.push([
        `### [${markdownText(item.name)}](/packages/${item._id})`,
        `${markdownText(item.categoryName)} · Minimum ${item.minimumGuestCount} guests`,
        `**Price:** ${formatPrice(item.pricePerPerson)} per guest${total === undefined ? '' : ` · **${formatPrice(total)} total for ${guestCount} guests**`}`,
        `**${picks.length > 1 ? 'Suggested combination' : 'Suggested dish'}:** ${picks.map(formatDish).join(' + ')}`,
        `**Full included menu:** ${item.menuItems.map(formatDish).join(', ')}`,
        `**Package details:** ${markdownText(item.description)}`,
        ...(item.additionalInformation?.trim() ? [`**Additional services and details:** ${markdownText(item.additionalInformation)}`] : []),
      ].join('\n\n'));
      if (matches.length === 3) break;
    }
  } finally {
    await candidates.close();
  }

  if (!matches.length) {
    return 'No available CaterPro packages matched your criteria. You can change the guest count, budget, or preferences and try again, or browse [Packages](/packages).';
  }
  return [
    ...matches,
    ...(diets.length || excluded.length ? ['Confirm any dietary requirements with the caterer. Suggestions are based on the published dish descriptions and package details.'] : []),
  ].join('\n\n');
}
