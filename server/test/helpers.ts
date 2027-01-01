import mongoose from 'mongoose';
import supertest from 'supertest';
import { afterAll, beforeAll } from 'vitest';
import { createApp } from '../src/app.ts';
import { hashToken } from '../src/services/sessions.ts';
import { Location, Token, User } from '../src/models/index.ts';

export const PASSWORD = 'correct-horse-42';
const base = process.env.TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27017';

/** Every test file gets its own throwaway database, so files can run at the same time. */
export function useDatabase(name: string) {
  const dbName = `everyone_test_${name}`;
  beforeAll(async () => {
    await mongoose.connect(base, { dbName, serverSelectionTimeoutMS: 5000 });
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
  });
  afterAll(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
}
export const app = createApp();
export const guest = () => supertest.agent(app);

let n = 0;
export async function signUp(role: 'user' | 'business' | 'admin' = 'user', verified = true) {
  const email = `person${++n}@test.example`;
  const agent = supertest.agent(app);
  await agent.post('/api/auth/register').send({ name: `Person ${n}`, email, password: PASSWORD, accountType: role === 'business' ? 'business' : 'personal' }).expect(201);
  if (verified) await User.updateOne({ email }, { emailVerified: true });
  if (role === 'admin') await User.updateOne({ email }, { role: 'admin' });
  const user = (await User.findOne({ email }))!;
  return Object.assign(agent, { email, user, id: String(user._id) });
}
/** Puts a known token in the database, because the real one only exists in the email. */
export async function plantToken(userId: any, kind: 'verify_email' | 'reset_password', token: string, expiresAt = new Date(Date.now() + 60_000)) {
  await Token.create({ userId, kind, tokenHash: hashToken(token), expiresAt });
}
export const place = (over: Record<string, unknown> = {}) => Location.create({
  name: 'Test Bistro', category: 'restaurant', address: '1 Main Street', city: 'Testville', coordinates: { type: 'Point', coordinates: [77.2, 28.6] }, source: 'admin', ...over,
});
export const report = (locationId: unknown, over: Record<string, unknown> = {}) => ({
  locationId: String(locationId), category: 'broken_elevator', description: 'The elevator by the main door has stopped working.', observedAt: new Date().toISOString().slice(0, 10), severity: 'high', impact: ['wheelchair'], ...over,
});
