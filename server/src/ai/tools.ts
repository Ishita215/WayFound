import { z } from 'zod';
import {
  CATEGORY_KEYS, FEATURE_KEYS, FEATURE_SOURCE_LABELS, FEATURES, MARKER_LABELS, REPORT_CATEGORY_KEYS, categoryLabel, reportCategoryLabel,
} from '../../../shared/taxonomy.ts';
import { objectId } from '../lib/zod.ts';
import { Location, Report, type UserDoc } from '../models/index.ts';
import { findArea } from '../services/geo.ts';
import { loadArea } from '../services/osm.ts';
import { cardFields, searchPlaces, toCard, type Card } from '../services/places.ts';
import { tool } from './provider.ts';

export const PAGES = {
  home: '/', start: '/start', ultron: '/ultron', needs: '/needs', map: '/accessibility-map', explore: '/explore', community: '/community', businesses: '/businesses', guide: '/accessibility-guide', about: '/about',
  how_it_works: '/how-it-works', contact: '/contact', dashboard: '/dashboard', profile: '/dashboard/profile', preferences: '/dashboard/preferences', saved_places: '/dashboard/saved-places',
  my_reports: '/dashboard/my-reports', notifications: '/dashboard/notifications', login: '/login', register: '/register',
} as const;

export type Action =
  | { type: 'navigate'; to: string }
  | { type: 'open_place'; id: string }
  | { type: 'start_report'; locationId: string; category?: string; description?: string }
  | { type: 'save_place'; id: string }
  | { type: 'directions'; id: string }
  | { type: 'display'; settings: Record<string, unknown> };

export interface Context { user?: UserDoc; near?: { lat: number; lng: number }; locationId?: string; places: Map<string, Card>; actions: Action[] }

const date = (d: unknown) => (d ? new Date(d as string).toISOString().slice(0, 10) : null);

/** What a language model sees: every fact carries its source and date, and gaps are explicit. */
export function evidence(c: Card, openReports: { category: string; date: string | null }[] = []) {
  return {
    id: c.id, name: c.name, category: categoryLabel(c.category), address: [c.address, c.city].filter(Boolean).join(', ') || 'not recorded', distance_km: c.distanceKm,
    overall: MARKER_LABELS[c.markerStatus as keyof typeof MARKER_LABELS].label, checked_by_reviewer: c.verificationStatus === 'verified' ? date(c.verifiedAt) : false,
    facilities: c.features.filter((f: any) => f.status !== 'unknown').map((f: any) => ({ facility: FEATURES.find((x) => x.key === f.key)!.label, status: f.status, source: FEATURE_SOURCE_LABELS[f.source as keyof typeof FEATURE_SOURCE_LABELS], date: date(f.updatedAt), note: f.note })),
    not_recorded: FEATURES.filter((x) => !c.features.some((f: any) => f.key === x.key && f.status !== 'unknown')).map((x) => x.label),
    limitations: c.limitations.map((l: any) => l.text), confirmed_open_barriers: openReports, sample_data: c.isDemo || undefined,
  };
}

export async function loadPlace(ctx: Context, id: string) {
  const l = await Location.findOne({ _id: id, published: true }).select(cardFields).lean();
  if (!l) return null;
  const card = toCard(l);
  ctx.places.set(card.id, card);
  const reports = await Report.find({ locationId: l._id, status: { $in: ['verified', 'action_required'] } }).select('category observedAt').lean();
  return { card, reports: reports.map((r) => ({ category: reportCategoryLabel(r.category), date: date(r.observedAt) })) };
}

export interface FindInput { query?: string; area?: string; categories?: any[]; features?: any[]; near_user?: boolean; limit?: number }
export async function findPlaces(ctx: Context, input: FindInput) {
  let where: { lat?: number; lng?: number; radius?: number; bbox?: string } = {};
  let area: string | null = null;
  if (input.area) {
    const hit = await findArea(input.area).catch(() => null);
    if (!hit) return { error: `The area "${input.area}" was not found.`, results: [] as Card[], total: 0 };
    area = hit.name;
    // The first question about a city loads its centre. If the map service is busy, answer with what is stored.
    await loadArea([hit.lng - 0.01, hit.lat - 0.01, hit.lng + 0.01, hit.lat + 0.01], hit).catch(() => {});
    where = { bbox: hit.bbox.join(','), lat: hit.lat, lng: hit.lng, radius: 60 };
  } else if (input.near_user && ctx.near) where = { ...ctx.near, radius: 10 };
  const found = await searchPlaces({ q: input.query, category: input.categories, features: input.features, ...where, limit: input.limit ?? 5 });
  for (const c of found.items) ctx.places.set(c.id, c);
  return { area, results: found.items, total: found.total };
}

export const DISPLAY = z.object({
  highContrast: z.boolean().optional(), textSize: z.enum(['default', 'large', 'larger']).optional(), reducedMotion: z.boolean().optional(),
  underlineLinks: z.boolean().optional(), strongFocus: z.boolean().optional(),
});

export const buildTools = (ctx: Context) => [
  tool({
    name: 'search_places',
    description: 'Search places in the EVERYONE database. Use it before naming any place. `features` keeps only places where each facility is recorded as available. Leave `area` out to search near the user, or everywhere if their position is unknown.',
    schema: z.object({
      query: z.string().optional().describe('Part of a name or street. Leave out for category searches.'), area: z.string().optional().describe('City or neighbourhood, for example "Connaught Place, New Delhi"'),
      categories: z.array(z.enum(CATEGORY_KEYS)).optional(), features: z.array(z.enum(FEATURE_KEYS)).optional(), near_user: z.boolean().optional(),
    }),
    run: async (input) => {
      const r = await findPlaces(ctx, { ...input, near_user: input.near_user ?? !input.area });
      return { error: r.error, user_position_known: Boolean(ctx.near), total_matches: r.total, places: r.results.map((c) => evidence(c)) };
    },
  }),
  tool({
    name: 'get_place',
    description: 'Full recorded accessibility information for one place, including confirmed barriers. Call it once per place to compare places.',
    schema: z.object({ place_id: objectId }),
    run: async ({ place_id }) => {
      const p = await loadPlace(ctx, place_id);
      return p ? evidence(p.card, p.reports) : { error: 'No such place.' };
    },
  }),
  tool({
    name: 'open_page', description: 'Open a page of the website for the user when they ask to go somewhere in the app.',
    schema: z.object({ page: z.enum(Object.keys(PAGES) as [keyof typeof PAGES, ...(keyof typeof PAGES)[]]) }),
    run: async ({ page }) => { ctx.actions.push({ type: 'navigate', to: PAGES[page] }); return { opened: page }; },
  }),
  tool({
    name: 'act_on_place', description: 'Open a place, save it, or start directions to it, when the user asks for that.',
    schema: z.object({ place_id: objectId, action: z.enum(['open', 'save', 'directions']) }),
    run: async ({ place_id, action }) => {
      if (!(await loadPlace(ctx, place_id))) return { error: 'No such place.' };
      if (action === 'save' && !ctx.user) return { error: 'The user must log in to save places.' };
      ctx.actions.push(action === 'open' ? { type: 'open_place', id: place_id } : action === 'save' ? { type: 'save_place', id: place_id } : { type: 'directions', id: place_id });
      return { ok: true };
    },
  }),
  tool({
    name: 'start_report', description: 'Open the barrier report form for a place with details filled in. This does not submit it: the user reviews and sends it.',
    schema: z.object({ place_id: objectId, category: z.enum(REPORT_CATEGORY_KEYS).optional(), description: z.string().max(1000).optional().describe('Only what the user said, in their words') }),
    run: async ({ place_id, category, description }) => {
      if (!(await loadPlace(ctx, place_id))) return { error: 'No such place.' };
      ctx.actions.push({ type: 'start_report', locationId: place_id, category, description });
      return { form_opened: true, submitted: false };
    },
  }),
  tool({
    name: 'change_display', description: 'Change how the website looks when the user asks: contrast, text size, motion, link underlines, focus outline.',
    schema: DISPLAY,
    run: async (settings) => { ctx.actions.push({ type: 'display', settings }); return { ok: true }; },
  }),
];
