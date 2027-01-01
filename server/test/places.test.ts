import { describe, expect, it } from 'vitest';
import { accessibilityScore, markerStatus } from '../../shared/taxonomy.ts';
import { triageWithRules } from '../src/ai/triage.ts';
import { Location } from '../src/models/index.ts';
import { accessibilityFromTags, safeUrl, saveElements } from '../src/services/osm.ts';
import { guest, place, signUp, useDatabase } from './helpers.ts';

useDatabase('places');
const status = (t: Record<string, string>, key: string) => accessibilityFromTags(t).features.find((f) => f.key === key)?.status;

describe('reading OpenStreetMap', () => {
  it('leaves missing tags unknown instead of unavailable', () => expect(accessibilityFromTags({ amenity: 'cafe' })).toEqual({ features: [], limitations: [] }));
  it('does not turn wheelchair access into other facilities', () => expect(accessibilityFromTags({ wheelchair: 'yes' }).features.map((f) => f.key)).toEqual(['wheelchair_entrance']));
  it('treats limited access as a limitation', () => {
    const r = accessibilityFromTags({ wheelchair: 'limited' });
    expect(r.features).toHaveLength(0);
    expect(r.limitations).toHaveLength(1);
  });
  it('reads steps, door width and parking', () => {
    expect(status({ 'entrance:step_count': '2' }, 'step_free_entrance')).toBe('not_available');
    expect(status({ step_count: '0' }, 'step_free_entrance')).toBe('available');
    expect(status({ 'entrance:width': '0.7' }, 'wide_doorways')).toBe('not_available');
    expect(status({ 'capacity:disabled': '3' }, 'accessible_parking')).toBe('available');
  });
  it('drops unsafe links', () => { expect(safeUrl('javascript:alert(1)')).toBeUndefined(); expect(safeUrl('example.com')).toBe('https://example.com/'); });
  it('never overwrites facts that people supplied', async () => {
    const el = { type: 'node', id: 9, lat: 28.6, lon: 77.2, tags: { name: 'Import Test', amenity: 'cafe', wheelchair: 'yes' } };
    await saveElements([el]);
    const l = (await Location.findOne({ osmId: 'node/9' }))!;
    l.accessibilityFeatures[0].set({ status: 'not_available', source: 'community' });
    await l.save();
    await saveElements([el]);
    const after = (await Location.findOne({ osmId: 'node/9' }))!;
    expect(after.accessibilityFeatures).toHaveLength(1);
    expect(after.accessibilityFeatures[0].status).toBe('not_available');
    expect(await Location.countDocuments({ osmId: 'node/9' })).toBe(1);
  });
});

describe('marker and score rules', () => {
  const yes = { status: 'available' as const }, no = { status: 'not_available' as const };
  const base = { limitations: [], verified: false, openBarriers: 0 };
  it('needs a reviewer before showing verified', () => {
    expect(markerStatus({ ...base, features: [yes] })).toBe('reported');
    expect(markerStatus({ ...base, features: [yes], verified: true })).toBe('verified');
    expect(markerStatus({ ...base, features: [] })).toBe('unknown');
    expect(markerStatus({ ...base, features: [yes, no], verified: true })).toBe('partial');
    expect(markerStatus({ ...base, features: [yes], verified: true, openBarriers: 1 })).toBe('barrier');
  });
  it('withholds a score until there is enough verified data', () => {
    expect(accessibilityScore([yes, yes, yes, yes, no], false)).toBeNull();
    expect(accessibilityScore([yes, yes, yes, yes], true)).toBeNull();
    expect(accessibilityScore([yes, yes, yes, yes, no], true)).toBe(80);
  });
});

describe('search', () => {
  it('matches only places where every chosen facility is recorded as available', async () => {
    const f = (key: string, s: string) => ({ key, status: s, source: 'osm' });
    await place({ name: 'Both', accessibilityFeatures: [f('wheelchair_entrance', 'available'), f('accessible_washroom', 'available')] });
    await place({ name: 'No washroom', accessibilityFeatures: [f('wheelchair_entrance', 'available'), f('accessible_washroom', 'not_available')] });
    await place({ name: 'Unknown washroom', accessibilityFeatures: [f('wheelchair_entrance', 'available')] });
    const r = await guest().get('/api/locations?category=restaurant&features=wheelchair_entrance,accessible_washroom').expect(200);
    expect(r.body.items.map((x: any) => x.name)).toEqual(['Both']);
  });
  it('sorts by distance and respects the radius', async () => {
    await place({ name: 'Near', category: 'park', coordinates: { type: 'Point', coordinates: [10, 10] } });
    await place({ name: 'Nearer', category: 'park', coordinates: { type: 'Point', coordinates: [10, 10.001] } });
    await place({ name: 'Far', category: 'park', coordinates: { type: 'Point', coordinates: [12, 10] } });
    const r = await guest().get('/api/locations?category=park&lat=10.002&lng=10&radius=5').expect(200);
    expect(r.body.items.map((x: any) => x.name)).toEqual(['Nearer', 'Near']);
    expect(r.body.items[0].distanceKm).toBeCloseTo(0.11, 1);
  });
  it('treats search text literally and refuses bad filters', async () => {
    expect((await guest().get('/api/locations?q=.*').expect(200)).body.total).toBe(0);
    await guest().get('/api/locations?category=castle').expect(422);
    await guest().get('/api/locations/not-an-id').expect(422);
  });
  it('hides unpublished places', async () => {
    const l = await place({ published: false });
    await guest().get(`/api/locations/${l._id}`).expect(404);
  });
  it('recommends from chosen needs and says what is missing', async () => {
    const a = await signUp();
    expect((await a.get('/api/locations/recommended')).body.items).toEqual([]);
    await a.patch('/api/me/preferences').send({ accessibilityPreferences: { requirements: ['wheelchair'] } });
    const [top] = (await a.get('/api/locations/recommended').expect(200)).body.items;
    expect(top.name).toBe('Both');
    expect(top.matched).toContain('Accessible washroom');
    expect(top.unknown).toContain('Elevator');
  });
});

describe('statistics and assistant', () => {
  it('does not count demo records', async () => {
    const before = (await guest().get('/api/stats')).body.locations;
    await place({ isDemo: true, source: 'sample' });
    expect((await guest().get('/api/stats')).body.locations).toBe(before);
  });
  const say = (message: string, extra = {}) => guest().post('/api/ai/assistant').send({ message, ...extra }).expect(200).then((r) => r.body);
  it('answers searches from the database and says which mode is active', async () => {
    const r = await say('Find a restaurant with wheelchair access and an accessible washroom');
    expect(r.mode).toBe('rules');
    expect(r.places.map((p: any) => p.name)).toEqual(['Both']);
  });
  it('says unknown when nobody has recorded something', async () => {
    const l = await Location.findOne({ name: 'Unknown washroom' });
    expect((await say('Does this place have a washroom?', { locationId: String(l!._id) })).reply).toMatch(/nobody has recorded/);
  });
  it('navigates, changes the display and prepares a report without sending it', async () => {
    expect((await say('open the map')).actions).toEqual([{ type: 'navigate', to: '/accessibility-map' }]);
    expect((await say('turn on high contrast')).actions[0]).toEqual({ type: 'display', settings: { highContrast: true } });
    const l = await Location.findOne({ name: 'Both' });
    expect((await say('The lift is broken here', { locationId: String(l!._id) })).actions[0]).toMatchObject({ type: 'start_report', category: 'broken_elevator' });
  });
  it('compares places and asks for a position when it needs one', async () => {
    const r = await say('compare Both and No washroom');
    expect(r.reply).toMatch(/Both\./);
    expect(r.reply).toMatch(/Not available: accessible washroom/);
    expect((await say('find cafes near me')).reply).toMatch(/need your location/);
  });
  it('is honest that photo analysis is not configured', async () => {
    const a = await signUp();
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: 'red' } }).png().toBuffer();
    expect((await a.post('/api/ai/analyze-image').attach('image', png, 'a.png').expect(503)).body.code).toBe('ai_unconfigured');
  });
  it('suggests categories and duplicates without a model', () => {
    const r = triageWithRules({ category: 'other', description: 'The lift is out of order again.' }, [{ id: 'a', category: 'broken_elevator', description: 'The lift is out of order' }]);
    expect(r).toMatchObject({ category: 'broken_elevator', confidence: 0.3, duplicate_ids: ['a'] });
  });
});
