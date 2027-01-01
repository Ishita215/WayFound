import { createHash } from 'node:crypto';
import { HttpError } from '../lib/http.ts';
import { LoginAttempt } from '../models/index.ts';

const LIMIT = 10, MINUTES = 15;
const keyOf = (email: string) => createHash('sha256').update(`login:${email}`).digest('hex');

/**
 * Counts wrong passwords per account, wherever they come from. The limit by internet address does not stop someone
 * who uses many computers. Unknown addresses are counted too, so the answer never shows who has an account.
 */
export async function checkLogin(email: string) {
  const a = await LoginAttempt.findOne({ key: keyOf(email), expiresAt: { $gt: new Date() } });
  if (a && a.count >= LIMIT) throw new HttpError(429, `Too many wrong passwords for this account. Wait ${MINUTES} minutes, or reset your password.`);
}
export async function countFailure(email: string) {
  const key = keyOf(email), now = new Date();
  await LoginAttempt.deleteOne({ key, expiresAt: { $lte: now } });
  await LoginAttempt.updateOne({ key }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + MINUTES * 60_000) } }, { upsert: true });
}
export const clearFailures = (email: string) => LoginAttempt.deleteOne({ key: keyOf(email) });
