import { featureLabel, type CategoryKey, type FeatureKey, type FeatureStatus } from '../../../shared/taxonomy.ts';
import { config } from '../config.ts';
import { HttpError } from '../lib/http.ts';
import { AreaImport, Location } from '../models/index.ts';
import { getJson } from './geo.ts';
import { derive } from './places.ts';

type Tags = Record<string, string>;
export type Bbox = [west: number, south: number, east: number, north: number];

export function categoryFromTags(t: Tags): CategoryKey {
  const a = t.amenity;
  if (a === 'restaurant' || a === 'fast_food' || a === 'food_court') return 'restaurant';
  if (a === 'cafe') return 'cafe';
  if (a === 'hospital' || a === 'clinic') return 'hospital';
  if (t.railway || t.public_transport || a === 'bus_station') return 'transport';
  if (t.shop) return 'shopping';
  if (t.leisure === 'park' || t.leisure === 'garden') return 'park';
  if (a === 'university' || a === 'college' || a === 'school' || a === 'library') return 'education';
  if (t.tourism === 'hotel') return 'hotel';
  if (t.tourism || a === 'cinema' || a === 'theatre') return 'culture';
  if (a === 'bank' || a === 'post_office' || a === 'townhall' || a === 'pharmacy') return 'public_service';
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

/** Imports named places from OpenStreetMap for an area. Cells already fetched this week are skipped. */
export async function importArea(bbox: Bbox) {
  const cells = cellsFor(bbox);
  if (cells.length > 9) throw new HttpError(422, 'Zoom in further to load places for this area.');
  const done = new Set((await AreaImport.find({ cell: { $in: cells.map((c) => c.id) }, expiresAt: { $gt: new Date() } })).map((c) => c.cell));
  const todo = cells.filter((c) => !done.has(c.id));
  if (!todo.length) return { imported: 0, cached: true };

  const w = Math.min(...todo.map((c) => c.bbox[0])), s = Math.min(...todo.map((c) => c.bbox[1]));
  const e = Math.max(...todo.map((c) => c.bbox[2])), n = Math.max(...todo.map((c) => c.bbox[3]));
  const box = [s, w, n, e].map((v) => v.toFixed(5)).join(',');
  const query = `[out:json][timeout:40][bbox:${box}];(
    nwr[name][wheelchair][~"^(amenity|shop|tourism|leisure|railway|public_transport)$"~"."];
    nwr[name]["toilets:wheelchair"][~"^(amenity|shop|tourism|leisure|railway)$"~"."];
    nwr[name][amenity~"^(hospital|university|bus_station)$"];
    nwr[name][railway=station];
    nwr[name][shop=mall];
    nwr[name][tourism=museum];
  );out tags center meta 500;(nwr[name][amenity~"^(restaurant|cafe)$"];way[name][leisure=park];);out tags center meta 150;`;
  const data = await getJson(config.OVERPASS_URL, {
    method: 'POST', body: new URLSearchParams({ data: query }),
  }, 45_000);

  const imported = await saveElements(data.elements ?? []);
  await AreaImport.bulkWrite(todo.map((c) => ({
    updateOne: { filter: { cell: c.id }, update: { $set: { count: imported, expiresAt: new Date(Date.now() + 7 * DAY) } }, upsert: true },
  })));
  return { imported, cached: false };
}

export async function saveElements(elements: any[]) {
  const seen = new Map<string, any>();
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
    if (lat === undefined || !el.tags?.name) continue;
    seen.set(`${el.type}/${el.id}`, { ...el, lat, lng });
  }
  const existing = new Map((await Location.find({ osmId: { $in: [...seen.keys()] } })).map((l) => [l.osmId!, l]));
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
        filter: { osmId }, upsert: true,
        update: {
          $set: {
            accessibilityFeatures, accessibilityLimitations, osmTimestamp: updatedAt,
            ...derive({ accessibilityFeatures, accessibilityLimitations, verified, openBarriers: old?.openBarriers ?? 0 }),
          },
          $setOnInsert: {
            name: (t['name:en'] ?? t.name).slice(0, 160), category: categoryFromTags(t), address, city: t['addr:city'] ?? '',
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
