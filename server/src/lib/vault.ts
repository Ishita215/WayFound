import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config, isProd, varDir } from '../config.ts';

/**
 * Encrypts private details before they reach the database, so a stolen database or backup does not reveal them.
 * AES-256-GCM: each value has its own random nonce, and any change to it is detected.
 * Stored as v1.<key id>.<nonce>.<tag>.<ciphertext>. The key lives outside the database, in DATA_KEY.
 */
const PREFIX = 'v1.';
const decode = (s: string) => {
  const key = Buffer.from(s, 'base64');
  if (key.length !== 32) throw new Error('DATA_KEY must be 32 bytes in base64. Create one with: openssl rand -base64 32');
  return key;
};
const idOf = (key: Buffer) => createHash('sha256').update('everyone-key-id').update(key).digest('hex').slice(0, 8);

function mainKey() {
  if (config.DATA_KEY) return decode(config.DATA_KEY);
  if (isProd) throw new Error('DATA_KEY is not set. It protects what people tell us about themselves. Create one with: openssl rand -base64 32');
  // Development only: one key per computer, made on first use and kept out of git.
  const file = path.join(varDir, 'data.key');
  mkdirSync(varDir, { recursive: true });
  try { writeFileSync(file, randomBytes(32).toString('base64'), { flag: 'wx', mode: 0o600 }); } catch (e: any) { if (e.code !== 'EEXIST') throw e; }
  return decode(readFileSync(file, 'utf8').trim());
}
const current = mainKey(), currentId = idOf(current);
/** Older keys only open values that were sealed before the key was changed. */
const keys = new Map([current, ...config.DATA_KEYS_OLD.split(',').map((s) => s.trim()).filter(Boolean).map(decode)].map((k) => [idOf(k), k]));

export const isSealed = (v: unknown): v is string => typeof v === 'string' && /^v1\.[0-9a-f]{8}\.[\w-]{16}\.[\w-]{22}\./.test(v);

/** `place` names the field, so a value copied into another field does not open. */
export function seal(value: unknown, place: string) {
  const nonce = randomBytes(12), c = createCipheriv('aes-256-gcm', current, nonce).setAAD(Buffer.from(place));
  const body = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
  return PREFIX + [currentId, nonce.toString('base64url'), c.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
}
export function open(sealed: string, place: string): unknown {
  const [, id, nonce, tag, body] = sealed.split('.'), key = keys.get(id);
  if (!key) throw new Error('Private details were sealed with a key this server does not have. Restore the earlier DATA_KEY.');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(nonce, 'base64url'), { authTagLength: 16 }).setAAD(Buffer.from(place)).setAuthTag(Buffer.from(tag, 'base64url'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8'));
}
