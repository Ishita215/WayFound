import { execFileSync } from 'node:child_process';
import { request } from '@playwright/test';
import mongoose from 'mongoose';

export const PORT = process.env.E2E_PORT ?? '4199', BASE = `http://localhost:${PORT}`, PASSWORD = 'e2e-demo-password-1', DB = `mongodb://127.0.0.1:27017/everyone_e2e_${PORT}`;

/** Empties the test database, loads the demo accounts, then adds two places through the admin API. */
export default async function setup() {
  await mongoose.connect(DB);
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  execFileSync('npx', ['tsx', 'src/scripts/seed.ts', '--offline'], { cwd: 'server', env: { ...process.env, NODE_ENV: 'test', MONGO_URI: DB, SEED_DEMO_PASSWORD: PASSWORD }, stdio: 'pipe' });
  const admin = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const ok = async (r: any) => { if (!r.ok()) throw new Error(`${r.url()} ${r.status()} ${await r.text()}`); return r.json(); };
  await ok(await admin.post('/api/auth/login', { data: { email: 'admin@demo.example', password: PASSWORD } }));
  const add = async (name: string, category: string, lat: number, features: object[]) => {
    const p = await ok(await admin.post('/api/admin/locations', { data: { name, category, address: '12 Test Lane', city: 'New Delhi', lat, lng: 77.2177 } }));
    if (features.length) await ok(await admin.patch(`/api/admin/locations/${p.id}`, { data: { features } }));
  };
  await add('Harbour Kitchen', 'restaurant', 28.6321, [{ key: 'accessible_washroom', status: 'available' }, { key: 'step_free_entrance', status: 'available' }, { key: 'elevator', status: 'not_available' }]);
  await add('Closed Door Diner', 'restaurant', 28.6351, [{ key: 'accessible_washroom', status: 'not_available' }]);
  await add('Metro Gate Station', 'transport', 28.6281, []);
  await add('Corner Books', 'shopping', 28.6241, []);
  await admin.dispose();
  // A crowded map, so overlapping markers are tested too.
  await mongoose.connect(DB);
  const kinds = ['unknown', 'partial', 'reported'], cats = ['cafe', 'restaurant', 'shopping', 'healthcare'], now = new Date();
  await mongoose.connection.collection('locations').insertMany(Array.from({ length: 160 }, (_, i) => ({
    name: `Crowd ${i}`, words: ['crowd', `${i}`, 'road', 'new', 'delhi', cats[i % 4]], category: cats[i % 4], address: `${i} Crowd Road`, city: 'New Delhi', source: 'admin', markerStatus: kinds[i % 3], verificationStatus: 'unverified', published: true, isDemo: false,
    coordinates: { type: 'Point', coordinates: [77.2177 + 0.02 * Math.sin(i * 12.9898) * Math.cos(i), 28.6304 + 0.02 * Math.cos(i * 78.233)] },
    accessibilityFeatures: [], photographs: [], limitations: [], ratingAverage: 0, ratingCount: 0, openBarriers: 0, lastUpdated: now, createdAt: now, updatedAt: now,
  })));
  await mongoose.disconnect();
}
