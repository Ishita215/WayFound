import type { QueryFilter } from 'mongoose';
import { z } from 'zod';
import {
  CATEGORY_KEYS, FEATURE_KEYS, MARKER_STATUSES, OPEN_CONFIRMED, REQUIREMENTS, accessibilityScore, featureLabel, markerStatus,
  type FeatureKey, type FeatureSource, type FeatureStatus,
} from '../../../shared/taxonomy.ts';
import { escapeRegex } from '../lib/http.ts';
import { simplify } from '../lib/words.ts';
import { lat, lng } from '../lib/zod.ts';
import { BOX_INDEX, Location, Report, Review, type Id, type LocationDoc } from '../models/index.ts';

type Derivable = { accessibilityFeatures: { status: FeatureStatus | string }[]; accessibilityLimitations: unknown[]; verified: boolean; openBarriers: number };
export const derive = (l: Derivable) => {
  const features = l.accessibilityFeatures as { status: FeatureStatus }[];
  return {
    markerStatus: markerStatus({ features, limitations: l.accessibilityLimitations, verified: l.verified, openBarriers: l.openBarriers }),
    score: accessibilityScore(features, l.verified),
    known: features.filter((f) => f.status !== 'unknown').length,
  };
};
export const applyDerived = (l: LocationDoc) =>
  l.set(derive({ accessibilityFeatures: l.accessibilityFeatures, accessibilityLimitations: l.accessibilityLimitations, verified: l.verificationStatus === 'verified', openBarriers: l.openBarriers }));

export function setFeature(l: LocationDoc, key: FeatureKey, status: FeatureStatus, source: FeatureSource, note?: string) {
  const value = { key, status, source, note: note || undefined, updatedAt: new Date() };
  const i = l.accessibilityFeatures.findIndex((f) => f.key === key);
  if (i >= 0) l.accessibilityFeatures.set(i, value as any);
  else l.accessibilityFeatures.push(value as any);
}

/** Recounts confirmed, unresolved barriers after any report changes. */
export async function refreshBarriers(locationId: Id) {
  const l = await Location.findById(locationId);
  if (!l) return;
  l.openBarriers = await Report.countDocuments({ locationId, status: { $in: OPEN_CONFIRMED }, duplicateOf: null });
  l.lastUpdated = new Date();
  applyDerived(l);
  await l.save();
}

export async function refreshRating(locationId: Id) {
  const [r] = await Review.aggregate([{ $match: { locationId, hidden: false } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]);
  await Location.updateOne({ _id: locationId }, { ratingAverage: r ? Math.round(r.avg * 10) / 10 : null, ratingCount: r?.n ?? 0 });
}

const list = <T extends z.ZodType>(item: T) => z.preprocess((v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : v), z.array(item).max(20)).optional();
export const searchSchema = z.object({
  q: z.string().trim().max(120).optional(),
  city: z.string().trim().max(80).optional(),
  category: list(z.enum(CATEGORY_KEYS)),
  features: list(z.enum(FEATURE_KEYS)),
  status: list(z.enum(MARKER_STATUSES)),
  bbox: z.string().regex(/^-?[\d.]+(,-?[\d.]+){3}$/).optional(),
  lat: lat.optional(), lng: lng.optional(),
  radius: z.coerce.number().min(0.1).max(100).optional(),
  sort: z.enum(['relevance', 'distance', 'updated', 'rating', 'name', 'information']).default('relevance'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(20_000).default(24),
});
export type SearchInput = z.input<typeof searchSchema>;

export const cardFields = {
  name: 1, category: 1, address: 1, city: 1, coordinates: 1, photographs: 1, accessibilityFeatures: 1, accessibilityLimitations: 1,
  verificationStatus: 1, verifiedAt: 1, markerStatus: 1, score: 1, ratingAverage: 1, ratingCount: 1, openBarriers: 1, source: 1, isDemo: 1, lastUpdated: 1,
} as const;

export function toCard(l: any) {
  const [lngV, latV] = l.coordinates.coordinates;
  return {
    id: String(l._id), name: l.name, category: l.category, address: l.address, city: l.city, lat: latV, lng: lngV,
    photo: l.photographs?.[0] ? { url: l.photographs[0].url, alt: l.photographs[0].alt } : null,
    features: (l.accessibilityFeatures ?? []).map((f: any) => ({ key: f.key, status: f.status, source: f.source, note: f.note, updatedAt: f.updatedAt })),
    limitations: (l.accessibilityLimitations ?? []).map((x: any) => ({ text: x.text, source: x.source, date: x.date })),
    verificationStatus: l.verificationStatus, verifiedAt: l.verifiedAt ?? null, markerStatus: l.markerStatus, score: l.score ?? null,
    ratingAverage: l.ratingAverage ?? null, ratingCount: l.ratingCount ?? 0, openBarriers: l.openBarriers ?? 0,
    source: l.source, isDemo: Boolean(l.isDemo), lastUpdated: l.lastUpdated,
    distanceKm: typeof l.distance === 'number' ? Math.round(l.distance / 10) / 100 : null,
  };
}
const markerFields = { name: 1, category: 1, address: 1, city: 1, coordinates: 1, markerStatus: 1, isDemo: 1 } as const;
export type Card = ReturnType<typeof toCard>;

export async function searchPlaces(raw: SearchInput, markersOnly = false) {
  const s = searchSchema.parse(raw);
  const and: QueryFilter<any>[] = [{ published: true }];
  const starting = (words: string[]) => words.map((w) => ({ words: { $regex: `^${escapeRegex(w)}` } }));
  if (s.q) { const words = simplify(s.q).slice(0, 8); and.push(...(words.length ? starting(words) : [{ _id: null }])); }
  if (s.city) and.push(...starting(simplify(s.city)));
  if (s.category?.length) and.push({ category: { $in: s.category } });
  if (s.status?.length) and.push({ markerStatus: { $in: s.status } });
  // Every selected facility must be recorded as available. Unknown does not count as a match.
  for (const key of s.features ?? []) and.push({ accessibilityFeatures: { $elemMatch: { key, status: 'available' } } });
  if (s.bbox) {
    const [w, so, e, n] = s.bbox.split(',').map(Number);
    and.push({ 'coordinates.coordinates.0': { $gte: w, $lte: e }, 'coordinates.coordinates.1': { $gte: so, $lte: n } });
  }
  const match = { $and: and };
  const near = s.lat !== undefined && s.lng !== undefined;
  const sorts: Record<string, any> = {
    relevance: near ? { distance: 1, _id: 1 } : { isDemo: 1, known: -1, lastUpdated: -1, _id: 1 },
    distance: near ? { distance: 1, _id: 1 } : { name: 1, _id: 1 },
    updated: { lastUpdated: -1, _id: 1 }, rating: { ratingAverage: -1, ratingCount: -1, _id: 1 },
    name: { name: 1, _id: 1 }, information: { known: -1, _id: 1 },
  };
  const fields = markersOnly ? markerFields : cardFields, skip = (s.page - 1) * s.limit;
  let items: any[], total: number;
  if (near) {
    const [r] = await Location.aggregate([
      { $geoNear: { near: { type: 'Point', coordinates: [s.lng!, s.lat!] }, distanceField: 'distance', maxDistance: (s.radius ?? 25) * 1000, spherical: true, query: match } },
      { $project: { ...cardFields, distance: 1, known: 1 } },
      { $facet: { items: [{ $sort: sorts[s.sort] }, { $skip: skip }, { $limit: s.limit }, { $project: { ...fields, distance: 1 } }], total: [{ $count: 'n' }] } },
    ]);
    items = r.items; total = r.total[0]?.n ?? 0;
  } else {
    // A box on the map is small compared with the whole collection, so always start from it.
    const hint = s.bbox ? BOX_INDEX : undefined, list = Location.find(match).select(fields).sort(sorts[s.sort]).skip(skip).limit(s.limit).allowDiskUse(true).lean(), count = Location.countDocuments(match);
    if (hint) { list.hint(hint); count.hint(hint); }
    [items, total] = await Promise.all([list, count]);
  }
  return { items: items.map(toCard) as Card[], total, page: s.page, pages: Math.max(1, Math.ceil(total / s.limit)) };
}

/** Ranks places by how many of the chosen needs they are recorded as meeting, and says why. */
export async function recommend(requirements: string[], near?: { lat: number; lng: number; radiusKm: number }, limit = 6) {
  const wanted = [...new Set(REQUIREMENTS.filter((r) => requirements.includes(r.key)).flatMap((r) => r.features as readonly FeatureKey[]))];
  if (!wanted.length) return [];
  const query = { published: true, isDemo: false, markerStatus: { $ne: 'barrier' }, accessibilityFeatures: { $elemMatch: { key: { $in: wanted }, status: 'available' } } };
  const rows = await Location.aggregate([
    ...(near ? [{ $geoNear: { near: { type: 'Point' as const, coordinates: [near.lng, near.lat] as [number, number] }, distanceField: 'distance', maxDistance: near.radiusKm * 1000, spherical: true, query } }] : [{ $match: query }]),
    {
      $addFields: {
        hits: { $size: { $filter: { input: '$accessibilityFeatures', cond: { $and: [{ $in: ['$$this.key', wanted] }, { $eq: ['$$this.status', 'available'] }] } } } },
        misses: { $size: { $filter: { input: '$accessibilityFeatures', cond: { $and: [{ $in: ['$$this.key', wanted] }, { $eq: ['$$this.status', 'not_available'] }] } } } },
        checked: { $cond: [{ $eq: ['$verificationStatus', 'verified'] }, 1, 0] },
      },
    },
    { $addFields: { rank: { $add: [{ $subtract: ['$hits', '$misses'] }, '$checked'] } } },
    { $match: { rank: { $gt: 0 } } },
    { $sort: { rank: -1, ...(near ? { distance: 1 as const } : { lastUpdated: -1 as const }) } },
    { $limit: limit },
  ]);
  return rows.map((l: any) => {
    const status = (key: string) => l.accessibilityFeatures.find((f: any) => f.key === key)?.status ?? 'unknown';
    return {
      ...toCard(l),
      matched: wanted.filter((k) => status(k) === 'available').map(featureLabel),
      missing: wanted.filter((k) => status(k) === 'not_available').map(featureLabel),
      unknown: wanted.filter((k) => status(k) === 'unknown').map(featureLabel),
    };
  });
}
