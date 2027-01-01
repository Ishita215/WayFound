import { config } from '../config.ts';
import { HttpError } from '../lib/http.ts';
import { logger } from '../lib/logger.ts';

const headers = { 'User-Agent': config.HTTP_USER_AGENT };
const cache = new Map<string, { at: number; value: unknown }>();

async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await load();
  if (cache.size > 1000) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), value });
  return value;
}

export async function getJson(url: string, init: RequestInit = {}, timeout = 12_000): Promise<any> {
  try {
    const res = await fetch(url, { ...init, headers: { ...headers, ...init.headers }, signal: AbortSignal.timeout(timeout) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    logger.warn({ err: String(err), host: new URL(url).host }, 'Map service failed');
    throw new HttpError(502, 'The map service is not responding. Please try again shortly.');
  }
}

// Nominatim allows one request per second across the whole application.
let queue: Promise<unknown> = Promise.resolve();
function spaced<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 1050)));
  return run;
}

export interface GeoHit { name: string; label: string; lat: number; lng: number; bbox: [number, number, number, number]; isArea: boolean; importance: number }

/** A city, district or neighbourhood, or a station that gives its name to one. Shops and landmarks are not areas. */
const isArea = (r: any) => (r.category === 'place' && !['house', 'houses', 'ocean', 'sea'].includes(r.type)) || (r.category === 'boundary' && r.type !== 'protected_area')
  || (r.category === 'landuse' && ['residential', 'commercial', 'retail'].includes(r.type)) || (r.category === 'railway' && r.type === 'station');

export async function findArea(q: string): Promise<GeoHit | null> {
  const hit = (await geocode(q)).find((h) => h.isArea);
  if (!hit) return null;
  // Small areas are often stored as one point, so give them at least about 1 km in each direction.
  const [w, s, e, n] = hit.bbox, pad = 0.01;
  return { ...hit, bbox: [Math.min(w, hit.lng - pad), Math.min(s, hit.lat - pad), Math.max(e, hit.lng + pad), Math.max(n, hit.lat + pad)] };
}

export function geocode(q: string): Promise<GeoHit[]> {
  const key = q.trim().toLowerCase();
  return cached(`geo:${key}`, 86_400_000, () => spaced(async () => {
    const rows = await getJson(`${config.NOMINATIM_URL}/search?${new URLSearchParams({ q: key, format: 'jsonv2', limit: '5', 'accept-language': 'en' })}`);
    return rows.map((r: any) => {
      const [s, n, w, e] = r.boundingbox.map(Number);
      return { name: r.name || r.display_name.split(',')[0], label: r.display_name, lat: Number(r.lat), lng: Number(r.lon), bbox: [w, s, e, n], isArea: isArea(r), importance: Number(r.importance) || 0 };
    });
  }));
}

type Point = { lat: number; lng: number };
export interface Route {
  distance: number; duration: number; geometry: [number, number][]; steps: { text: string; distance: number }[];
  profile: 'wheelchair' | 'foot'; provider: string; notice: string;
}

const say = (s: any): string => {
  const { type, modifier } = s.maneuver;
  const road = s.name ? ` onto ${s.name}` : '';
  if (type === 'depart') return `Start${s.name ? ` along ${s.name}` : ''}`;
  if (type === 'arrive') return 'Arrive at your destination';
  if (type === 'roundabout' || type === 'rotary') return `Go around the roundabout${road}`;
  return modifier && modifier !== 'straight' ? `Turn ${modifier}${road}` : `Continue${road}`;
};

export function route(from: Point, to: Point): Promise<Route> {
  const key = [from.lat, from.lng, to.lat, to.lng].map((n) => n.toFixed(5)).join(',');
  return cached(`route:${key}`, 3_600_000, async () => {
    if (config.OPENROUTESERVICE_API_KEY) {
      const data = await getJson('https://api.openrouteservice.org/v2/directions/wheelchair/geojson', {
        method: 'POST',
        headers: { Authorization: config.OPENROUTESERVICE_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ coordinates: [[from.lng, from.lat], [to.lng, to.lat]] }),
      });
      const f = data.features[0];
      return {
        distance: f.properties.summary.distance, duration: f.properties.summary.duration,
        geometry: f.geometry.coordinates.map(([x, y]: number[]) => [y, x]),
        steps: f.properties.segments.flatMap((s: any) => s.steps.map((t: any) => ({ text: t.instruction, distance: t.distance }))),
        profile: 'wheelchair', provider: 'openrouteservice',
        notice: 'This route avoids known steps and steep slopes where OpenStreetMap records them. Unmapped obstacles are possible.',
      } satisfies Route;
    }
    const data = await getJson(`${config.OSRM_FOOT_URL}/route/v1/foot/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`);
    const r = data.routes?.[0];
    if (!r) throw new HttpError(404, 'No walking route was found between these points.');
    return {
      distance: r.distance, duration: r.duration, geometry: r.geometry.coordinates.map(([x, y]: number[]) => [y, x]),
      steps: r.legs.flatMap((l: any) => l.steps.map((s: any) => ({ text: say(s), distance: s.distance }))),
      profile: 'foot', provider: 'OSRM',
      notice: 'This is an ordinary walking route. It has not been checked for steps, kerbs, slopes or surface.',
    } satisfies Route;
  });
}
