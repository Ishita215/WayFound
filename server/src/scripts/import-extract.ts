// Loads every place from an OpenStreetMap extract, such as a country from download.geofabrik.de. Needs `osmium` (osmium-tool).
// Usage: npm run import-extract -- <file.osm.pbf> [<area.poly>] [name]
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import mongoose from 'mongoose';
import { config } from '../config.ts';
import { Location } from '../models/index.ts';
import { EXTRACT_FILTER, isPlace, regionStore, saveElements, type Region } from '../services/osm.ts';
import { prepareSearch } from '../services/prepare.ts';

// npm changes the folder, so paths are taken from where the command was typed.
const from = (p?: string) => p && path.resolve(process.env.INIT_CWD ?? '.', p);
const name = process.argv[4] ?? 'area', file = from(process.argv[2]), poly = from(process.argv[3]);
if (!file) { console.error('Usage: npm run import-extract -- <file.osm.pbf> [<area.poly>] [name]'); process.exit(1); }

/** Middle of the shape's outline, the same point Overpass gives. */
function middle(coordinates: any): [number, number] {
  let w = 180, s = 90, e = -180, n = -90;
  const walk = (c: any) => { if (typeof c[0] === 'number') { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(walk); };
  walk(coordinates);
  return [(w + e) / 2, (s + n) / 2];
}
/** Reads the .poly outline that comes with an extract. Rings that begin with "!" are holes, which the even-odd rule handles. */
function readPoly(text: string): Region['rings'] {
  const rings: Region['rings'] = [];
  let ring: [number, number][] | null = null;
  for (const line of text.split('\n').slice(1)) {
    const point = line.trim().split(/\s+/).map(Number);
    if (line.trim() === 'END') { if (ring) rings.push(ring); ring = null; } else if (point.length === 2 && point.every(Number.isFinite) && ring) ring.push([point[0], point[1]]); else if (line.trim()) ring = [];
  }
  return rings;
}

const dir = await mkdtemp(path.join(tmpdir(), 'extract-'));
try {
  const some = path.join(dir, 'places.osm.pbf'), settings = path.join(dir, 'export.json');
  await writeFile(settings, JSON.stringify({ attributes: { type: true, id: true, timestamp: true }, linear_tags: false, area_tags: true }));
  console.log('Picking out places.');
  const picked = spawnSync('osmium', ['tags-filter', '--no-progress', '-o', some, file, ...EXTRACT_FILTER], { stdio: 'inherit' });
  if (picked.error || picked.status !== 0) throw new Error(picked.error ? 'osmium was not found. Install osmium-tool.' : 'The file could not be read.');

  await mongoose.connect(config.MONGO_URI);
  await Location.init();
  const out = spawn('osmium', ['export', '--no-progress', '-c', settings, '-f', 'geojsonseq', '-x', 'print_record_separator=false', some], { stdio: ['ignore', 'pipe', 'inherit'] });
  const ended = new Promise<number | null>((done) => out.on('close', done));
  let batch: any[] = [], saved = 0;
  const flush = async () => { const b = batch; batch = []; saved += await saveElements(b); if (saved % 50_000 < b.length) console.log(`${saved.toLocaleString('en')} places saved`); };
  for await (const line of createInterface({ input: out.stdout })) {
    const { geometry, properties: p } = JSON.parse(line);
    if (!isPlace(p)) continue;
    const [lon, lat] = middle(geometry.coordinates);
    batch.push({ type: p['@type'], id: p['@id'], lat, lon, tags: p, timestamp: p['@timestamp'] ? new Date(Number(p['@timestamp']) * 1000 || p['@timestamp']).toISOString() : undefined });
    if (batch.length >= 2000) await flush();
  }
  await flush();
  if (await ended !== 0) throw new Error('Reading stopped early, so some places may be missing. Run this again.');
  await prepareSearch();
  if (poly) {
    const old = (await regionStore().findOne({ _id: 'regions' }))?.list ?? [];
    await regionStore().updateOne({ _id: 'regions' }, { $set: { list: [...old.filter((r) => r.name !== name), { name, rings: readPoly(await readFile(poly, 'utf8')), loadedAt: new Date() }] } }, { upsert: true });
  }
  console.log(`Done. ${saved.toLocaleString('en')} places from the file are saved.`);
} catch (err) { console.error((err as Error).message); process.exitCode = 1; } finally { await rm(dir, { recursive: true, force: true }); await mongoose.disconnect(); }
