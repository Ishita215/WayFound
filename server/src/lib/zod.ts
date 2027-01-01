import { z } from 'zod';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Not a valid identifier.');
export const text = (min: number, max: number, label: string) =>
  z.string({ error: `${label} is required.` }).trim()
    .min(min, min <= 1 ? `${label} is required.` : `${label} needs at least ${min} characters.`)
    .max(max, `${label} can be at most ${max} characters.`);
export const optionalText = (max: number) => z.string().trim().max(max, `Use at most ${max} characters.`).optional();
const COMMON = /^(password|passw0rd|qwerty|qwertyuiop|asdfghjkl|letmein|welcome|iloveyou|abcdefghij?|abcd1234|admin|everyone|india|krishna|football|cricket)[\d!@#$.]*$|^(.)\2+\d*$|^(.{1,4})\3{2,}$|^[a-z]?0?1234567890?[a-z]?$/i;
export const password = z.string({ error: 'Password is required.' })
  .min(10, 'Use at least 10 characters.')
  .refine((v) => Buffer.byteLength(v) <= 72, 'Use a shorter password (72 bytes at most).')
  .refine((v) => /[a-z]/i.test(v) && /\d/.test(v), 'Include at least one letter and one number.')
  .refine((v) => !COMMON.test(v), 'This password is easy to guess. Try three or four unrelated words and a number.');
export const email = z.string({ error: 'Email is required.' }).trim().toLowerCase().max(254).pipe(z.email('Enter an email address like name@example.com.'));
export const lat = z.coerce.number().min(-90).max(90);
export const lng = z.coerce.number().min(-180).max(180);
/** Multipart forms send everything as strings, so arrays and objects arrive as JSON. */
export const jsonField = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => {
    if (typeof v !== 'string') return v;
    try { return JSON.parse(v); } catch { return v; }
  }, schema);
