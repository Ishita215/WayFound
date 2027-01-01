import { featureLabel, type CategoryKey, type FeatureKey, type FeatureStatus } from '../../../shared/taxonomy.ts';
import { config } from '../config.ts';
import { HttpError } from '../lib/http.ts';
import { wordsOf } from '../lib/words.ts';
import mongoose from 'mongoose';
import { AreaImport, Location } from '../models/index.ts';
import { getJson } from './geo.ts';
import { derive } from './places.ts';

type Tags = Record<string, string>;
export type Bbox = [west: number, south: number, east: number, north: number];

export function categoryFromTags(t: Tags): CategoryKey {
  const a = t.amenity;
  if (a === 'restaurant' || a === 'fast_food' || a === 'food_court') return 'restaurant';
  if (a === 'cafe' || a === 'ice_cream') return 'cafe';
  if (a === 'hospital' || a === 'clinic' || a === 'doctors' || a === 'dentist') return 'hospital';
  if (t.railway || t.public_transport || a === 'bus_station') return 'transport';
  if (t.shop || a === 'marketplace') return 'shopping';
  if (t.leisure === 'park' || t.leisure === 'garden') return 'park';
  if (a === 'university' || a === 'college' || a === 'school' || a === 'library') return 'education';
  if (t.tourism === 'hotel') return 'hotel';
  if (t.tourism || a === 'cinema' || a === 'theatre' || a === 'arts_centre' || t.leisure) return 'culture';
  if (a === 'bank' || a === 'post_office' || a === 'townhall' || a === 'pharmacy' || a === 'police' || a === 'courthouse' || a === 'community_centre' || a === 'toilets') return 'public_service';
  return 'other';
}

/** Translates OpenStreetMap tags. A missing tag stays unknown: it never becomes "not available". */
export function accessibilityFromTags(t: Tags) {
  const features: { key: FeatureKey; status: FeatureStatus; note?: string }[] = [];
  const limitations: string[] = [];
  const add = (key: FeatureKey, status: FeatureStatus, note?: string) => {
    if (!features.some((f) => f.key === key)) features.push({ key, status, note });
  };
  const yesNo = (key: FeatureKey, value: string | undefined, note?: string) => {
    if (value === 'yes' || value === 'designated') add(key, 'available', note);
    else if (value === 'no') add(key, 'not_available', note);
  };

  if (t.wheelchair === 'limited') limitations.push('OpenStreetMap lists wheelchair access here as limited.');
  else yesNo('wheelchair_entrance', t.wheelchair);

  const steps = t['entrance:step_count'] ?? t.step_count;
  if (steps !== undefined && /^\d+$/.test(steps)) {
    add('step_free_entrance', steps === '0' ? 'available' : 'not_available', steps === '0' ? undefined : `${steps} step${steps === '1' ? '' : 's'} at the entrance`);
  }
  if (t['toilets:wheelchair'] === 'limited') limitations.push('The washroom has limited wheelchair access according to OpenStreetMap.');
  else yesNo('accessible_washroom', t['toilets:wheelchair']);

  yesNo('ramp', t['ramp:wheelchair'] ?? t.ramp);
  yesNo('elevator', t.elevator);
  const width = Number.parseFloat(t['entrance:width'] ?? t['door:width'] ?? '');
  if (width > 0 && width < 5) add('wide_doorways', width >= 0.85 ? 'available' : 'not_available', `Entrance is ${width} m wide`);
  if (/^[1-9]\d*$/.test(t['capacity:disabled'] ?? '')) add('accessible_parking', 'available', `${t['capacity:disabled']} marked spaces`);
  else yesNo('accessible_parking', t['capacity:disabled'] ?? t['parking:disabled']);
  yesNo('tactile_paths', t.tactile_paving);
  yesNo('braille_signage', t['tactile_writing:braille'] ?? t.braille);
  yesNo('audio_assistance', t['speech_output'] ?? t.audioguide);
  yesNo('hearing_loop', t.hearing_loop ?? t.audio_loop);
  yesNo('sign_language', t.sign_language);
  yesNo('service_animals', t.assistance_dog ?? t.guide_dog);

  const description = t['wheelchair:description:en'] ?? t['wheelchair:description'];
  if (description) {
    const f = features.find((x) => x.key === 'wheelchair_entrance');
    if (f) f.note = description.slice(0, 300);
    else limitations.push(description.slice(0, 300));
  }
  return { features, limitations };
}

const CELL = 0.05;
const DAY = 86_400_000;

function cellsFor([w, s, e, n]: Bbox) {
  const cells: { id: string; bbox: Bbox }[] = [];
  for (let x = Math.floor(w / CELL); x * CELL < e; x++) {
    for (let y = Math.floor(s / CELL); y * CELL < n; y++) {
      cells.push({ id: `${x}:${y}`, bbox: [x * CELL, y * CELL, (x + 1) * CELL, (y + 1) * CELL] });
    }
  }
  return cells;
}

// Raise this when the query below changes, so areas loaded with the old one are loaded again.
const EDITION = 2;
const REACH = 0.35;
const loading = new Map<string, Promise<number>>();
let queue: Promise<unknown> = Promise.resolve(), restUntil = 0, failures = 0;

/**
 * The public Overpass server is shared and free. So the whole application sends one request at a time with a pause after
 * each, keeps to OVERPASS_DAILY_LIMIT, and leaves the server alone for a while after any failure.
 */
function gently<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    if (Date.now() < restUntil) throw new HttpError(503, 'The map service is resting. Please try again in a few minutes.');
    const today = await AreaImport.countDocuments({ expiresAt: { $gt: new Date(Date.now() + 6 * DAY) } });
    if (today >= config.OVERPASS_DAILY_LIMIT) throw new HttpError(503, 'We have loaded as many new areas as we can today. Please try again tomorrow.');
    try { const value = await fn(); failures = 0; return value; } catch (err) { restUntil = Date.now() + Math.min(60, 5 * 2 ** failures++) * 60_000; throw err; }
  });
  queue = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, config.NODE_ENV === 'test' ? 0 : 1500)));
  return run;
}

const AMENITIES = 'restaurant fast_food food_court cafe bar pub ice_cream hospital clinic doctors dentist pharmacy bank post_office townhall library school college university cinema theatre arts_centre community_centre bus_station police courthouse place_of_worship marketplace toilets'.split(' ');
const LEISURE = 'park garden sports_centre stadium fitness_centre swimming_pool'.split(' ');
/** The same choice as the query below, for files that are read without Overpass. */
export const isPlace = (t: Tags) => Boolean(t.name && (AMENITIES.includes(t.amenity) || t.shop || t.tourism || LEISURE.includes(t.leisure) || ['station', 'halt'].includes(t.railway) || t.public_transport === 'station' || (t.wheelchair && (t.amenity || t.leisure || t.railway || t.public_transport))));
export const EXTRACT_FILTER = [`nwr/amenity=${AMENITIES.join(',')}`, 'nwr/shop', 'nwr/tourism', `nwr/leisure=${LEISURE.join(',')}`, 'nwr/railway=station,halt', 'nwr/public_transport=station', 'nwr/wheelchair'];

async function importCell(c: { id: string; bbox: Bbox }) {
  const [w, s, e, n] = c.bbox;
  const query = `[out:json][timeout:40][bbox:${[s, w, n, e].map((v) => v.toFixed(5)).join(',')}];(
    nwr[name][amenity~"^(${AMENITIES.join('|')})$"];
    nwr[name][shop];
    nwr[name][tourism];
    nwr[name][leisure~"^(${LEISURE.join('|')})$"];
    nwr[name][railway~"^(station|halt)$"];
    nwr[name][public_transport=station];
    nwr[name][wheelchair][~"^(amenity|leisure|railway|public_transport)$"~"."];
  );out tags center meta 6000;`;
  const data = await gently(() => getJson(config.OVERPASS_URL, { method: 'POST', body: new URLSearchParams({ data: query }) }, 45_000));
  // Overpass reports a query that ran out of time as a success with a remark.
  if (data.remark) throw new HttpError(502, 'The map service is busy. Please try again shortly.');
  const count = await saveElements(data.elements ?? []);
  await AreaImport.updateOne({ cell: c.id }, { $set: { count, expiresAt: new Date(Date.now() + 7 * DAY) } }, { upsert: true });
  return count;
}

/** Countries loaded in one go by `npm run import-extract`. Nothing inside them needs the public server. */
export interface Region { name: string; rings: [number, number][][]; loadedAt: Date }
let regions: { at: number; list: Region[] } | null = null;
export const regionStore = () => mongoose.connection.collection<{ _id: string; list: Region[] }>('meta');
async function covered(x: number, y: number) {
  if (!regions || Date.now() - regions.at > 60_000) regions = { at: Date.now(), list: (await regionStore().findOne({ _id: 'regions' }))?.list ?? [] };
  return regions.list.some((r) => r.rings.reduce((inside, ring) => ring.reduce((odd, [ax, ay], i) => {
    const [bx, by] = ring[(i || ring.length) - 1];
    return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
  }, inside), false));
}

/**
 * Loads the nearest missing part of an area from OpenStreetMap and says how much is done. Parts are about 5 km wide and
 * are kept for a week. Call it again until `done` equals `total`. Very large areas are limited to about 35 km around the centre.
 */
export async function loadArea([w, s, e, n]: Bbox, centre = { lat: (s + n) / 2, lng: (w + e) / 2 }) {
  const { lat, lng } = centre;
  const near = ([x0, y0, x1, y1]: Bbox) => Math.hypot((x0 + x1) / 2 - lng, (y0 + y1) / 2 - lat);
  const cells = cellsFor([Math.max(w, lng - REACH), Math.max(s, lat - REACH), Math.min(e, lng + REACH), Math.min(n, lat + REACH)])
    .map((c) => ({ ...c, id: `${EDITION}/${c.id}` })).sort((a, b) => near(a.bbox) - near(b.bbox));
  const done = new Set((await AreaImport.find({ cell: { $in: cells.map((c) => c.id) }, expiresAt: { $gt: new Date() } }).select('cell').lean()).map((c) => c.cell));
  for (const c of cells) if (await covered((c.bbox[0] + c.bbox[2]) / 2, (c.bbox[1] + c.bbox[3]) / 2)) done.add(c.id);
  const next = cells.find((c) => !done.has(c.id));
  if (!next) return { imported: 0, done: cells.length, total: cells.length };
  // Two people searching for the same city share one request.
  let job = loading.get(next.id);
  if (!job) loading.set(next.id, job = importCell(next).finally(() => loading.delete(next.id)));
  const imported = await job;
  return { imported, done: done.size + 1, total: cells.length };
}

/** The index only covers places that have a map id, so the database uses it only when the question says so too. */
const byOsmId = (osmId: any) => ({ $and: [{ osmId }, { osmId: { $type: 'string' } }] });

export async function saveElements(elements: any[]) {
  const seen = new Map<string, any>();
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
    if (lat === undefined || !el.tags?.name) continue;
    seen.set(`${el.type}/${el.id}`, { ...el, lat, lng });
  }
  const existing = new Map((await Location.find(byOsmId({ $in: [...seen.keys()] }))).map((l) => [l.osmId!, l]));
  const writes: any[] = [];
  for (const [osmId, el] of seen) {
    const t: Tags = el.tags;
    const { features, limitations } = accessibilityFromTags(t);
    const observed = new Date(t['check_date:wheelchair'] ?? t.check_date ?? el.timestamp ?? Date.now());
    const updatedAt = Number.isNaN(observed.getTime()) ? new Date() : observed;
    const old = existing.get(osmId);
    // Facts from people always outrank a re-import.
    const kept = (old?.accessibilityFeatures ?? []).filter((f) => f.source !== 'osm').map((f) => (f as any).toObject());
    const keptKeys = new Set(kept.map((f: any) => f.key));
    const accessibilityFeatures = [...kept, ...features.filter((f) => !keptKeys.has(f.key)).map((f) => ({ ...f, source: 'osm', updatedAt }))];
    const accessibilityLimitations = [
      ...(old?.accessibilityLimitations ?? []).filter((l) => l.source !== 'osm').map((l) => ({ text: l.text, source: l.source, date: l.date })),
      ...limitations.map((text) => ({ text, source: 'osm', date: updatedAt })),
    ];
    const verified = old?.verificationStatus === 'verified';
    const address = [[t['addr:housenumber'], t['addr:street'] ?? t['addr:place']].filter(Boolean).join(' '), t['addr:suburb'], t['addr:city'], t['addr:postcode']].filter(Boolean).join(', ');
    writes.push({
      updateOne: {
        filter: byOsmId(osmId), upsert: true,
        update: {
          $set: {
            accessibilityFeatures, accessibilityLimitations, osmTimestamp: updatedAt,
            ...derive({ accessibilityFeatures, accessibilityLimitations, verified, openBarriers: old?.openBarriers ?? 0 }),
          },
          $setOnInsert: {
            name: (t['name:en'] ?? t.name).slice(0, 160), category: categoryFromTags(t), address, city: t['addr:city'] ?? '', words: wordsOf({ name: (t['name:en'] ?? t.name).slice(0, 160), address, city: t['addr:city'], category: categoryFromTags(t) }),
            coordinates: { type: 'Point', coordinates: [el.lng, el.lat] },
            openingHours: t.opening_hours, phone: t.phone ?? t['contact:phone'], website: safeUrl(t.website ?? t['contact:website']),
            description: (t['description:en'] ?? t.description)?.slice(0, 2000),
            source: 'osm', lastUpdated: updatedAt, published: true, isDemo: false,
          },
        },
      },
    });
  }
  if (writes.length) await Location.bulkWrite(writes, { ordered: false });
  return writes.length;
}

export function safeUrl(url?: string) {
  if (!url) return undefined;
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    return ['http:', 'https:'].includes(u.protocol) ? u.href : undefined;
  } catch { return undefined; }
}

export const describeFeature = (f: { key: string; status: string }) => `${featureLabel(f.key)}: ${f.status.replace('_', ' ')}`;
