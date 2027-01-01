import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AreaImport, Location } from '../src/models/index.ts';
import { regionStore } from '../src/services/osm.ts';
import { guest, useDatabase } from './helpers.ts';

useDatabase('area');
afterEach(() => vi.unstubAllGlobals());

const row = (name: string, category: string, type: string, box: number[], importance = 0.6) => ({ name, display_name: `${name}, Testland`, category, type, importance, lat: String((box[0] + box[1]) / 2), lon: String((box[2] + box[3]) / 2), boundingbox: box.map(String) });
const TOWN = [10.01, 10.09, 20.01, 20.09];
const world: Record<string, any[]> = { testville: [row('Testville', 'place', 'city', TOWN)], halt: [row('Halt', 'railway', 'station', [11, 11, 21, 21], 0.41)], 'big shop': [row('Big Shop', 'shop', 'mall', [10, 10, 20, 20])] };
let cells = 0, broken = false;
beforeEach(() => {
  cells = 0; broken = false;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => {
    if (url.includes('/search?')) return Response.json(world[new URL(url).searchParams.get('q')!] ?? []);
    if (broken) return Response.json({ elements: [], remark: 'runtime error: Query timed out' });
    const [s, w] = /bbox:([\d.]+),([\d.]+)/.exec(new URLSearchParams(init.body).get('data')!)!.slice(1).map(Number), id = ++cells * 10 + Math.round(s * 1000 + w);
    return Response.json({ elements: [{ type: 'node', id, lat: s + 0.02, lon: w + 0.02, tags: { name: `Cafe ${id}`, amenity: 'cafe' } }, { type: 'node', id: id + 5000, lat: s + 0.03, lon: w + 0.03, tags: { name: `Clinic ${id}`, amenity: 'clinic' } }] });
  }));
});
const ask = async (q: string) => (await guest().get('/api/geo/understand').query({ q }).expect(200)).body;
const load = (body: object) => guest().post('/api/locations/load-area').send(body);

describe('searching by city or area', () => {
  it('understands areas, types of place and names', async () => {
    expect(await ask('Testville')).toMatchObject({ text: '', category: null, area: { name: 'Testville' } });
    expect(await ask('cafes in Testville')).toMatchObject({ text: '', category: 'cafe', area: { name: 'Testville' } });
    expect(await ask('hospitals testville')).toMatchObject({ category: 'hospital', area: { name: 'Testville' } });
    expect(await ask("McDonald's testville")).toMatchObject({ text: "McDonald's", area: { name: 'Testville' } });
    expect(await ask('all places in testville')).toMatchObject({ text: '', category: null, area: { name: 'Testville' } });
    expect(await ask('hotels')).toEqual({ text: '', category: 'hotel', area: null });
    expect(await ask('big shop')).toEqual({ text: 'big shop', category: null, area: null });
    expect(await ask('restaurants near me')).toEqual({ text: '', category: 'restaurant', area: null });
    const [w, s, e, n] = (await ask('halt')).area.bbox;
    expect(e - w).toBeCloseTo(0.02); expect(n - s).toBeCloseTo(0.02);
  });
  it('loads every part once and then finds places that have no city written on them', async () => {
    const body = { bbox: [20.01, 10.01, 20.09, 10.09], lat: 10.05, lng: 20.05 };
    const both = await Promise.all([load(body).expect(200), load(body).expect(200)]);
    expect(both[0].body.total).toBe(4);
    let r; do r = (await load(body).expect(200)).body; while (r.done < r.total);
    await load(body).expect(200);
    expect(cells).toBe(4);
    expect(await Location.countDocuments({ city: '' })).toBe(8);
    const bbox = '20.01,10.01,20.09,10.09';
    expect((await guest().get('/api/locations/markers').query({ bbox })).body).toMatchObject({ total: 8 });
    expect((await guest().get('/api/locations').query({ bbox, category: 'hospital' })).body.total).toBe(4);
  });
  it('does not mark a part as loaded when the map service fails, and limits huge areas', async () => {
    broken = true;
    await load({ bbox: [30.01, 30.01, 30.02, 30.02] }).expect(502);
    expect(await AreaImport.countDocuments({ cell: /^2\/60[01]:/ })).toBe(0);
    broken = false;
    expect((await load({ bbox: [30.01, 30.01, 30.02, 30.02] }).expect(200)).body).toMatchObject({ done: 1, total: 1 });
    expect((await load({ bbox: [-170, -80, 170, 80], lat: 40, lng: 40 }).expect(200)).body.total).toBeLessThan(260);
    await load({ bbox: [5, 5, 1, 1] }).expect(422);
  });
  it('finds words by how they start, whatever the accents, capitals or punctuation', async () => {
    await Location.create({ name: "Café D'Été & Sons", category: 'cafe', address: 'Hill Road', city: 'Panaji', source: 'admin', coordinates: { coordinates: [73.8, 15.5] }, accessibilityFeatures: [{ key: 'ramp', status: 'available', source: 'verified' }] });
    const total = async (q: string) => (await guest().get('/api/locations').query({ q }).expect(200)).body.total;
    for (const q of ['cafe dete', 'CAFÉ sons', "d'ete", 'hill pan']) expect(await total(q)).toBe(1);
    for (const q of ['dete rome', '&&', '^.*']) expect(await total(q)).toBe(0);
  });
  it('never asks the public server about a country that was loaded from a file', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 120_000 });
    await regionStore().insertOne({ _id: 'regions', list: [{ name: 'box', rings: [[[50, 50], [51, 50], [51, 51], [50, 51]]], loadedAt: new Date() }] });
    expect((await load({ bbox: [50.11, 50.11, 50.19, 50.19] }).expect(200)).body).toEqual({ imported: 0, done: 4, total: 4 });
    vi.useRealTimers();
    expect(cells).toBe(0);
  });
});
