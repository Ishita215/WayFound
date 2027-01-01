import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { config, secureCookies } from '../config.ts';
import { Session, type Id } from '../models/index.ts';

export const COOKIE = 'everyone_session';
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const cookieBase = { httpOnly: true, secure: secureCookies, sameSite: 'lax', path: '/' } as const;

export async function startSession(req: Request, res: Response, userId: Id) {
  // Logging in always starts afresh, and the session this browser had before ends.
  const before = req.cookies?.[COOKIE];
  if (typeof before === 'string' && before) await Session.deleteOne({ tokenHash: hashToken(before) });
  const token = newToken();
  const maxAge = config.SESSION_DAYS * 86_400_000;
  await Session.create({
    userId, tokenHash: hashToken(token), userAgent: String(req.headers['user-agent'] ?? '').slice(0, 200),
    expiresAt: new Date(Date.now() + maxAge),
  });
  res.cookie(COOKIE, token, { ...cookieBase, maxAge });
}

export async function endSession(req: Request, res: Response) {
  const token = req.cookies?.[COOKIE];
  if (token) await Session.deleteOne({ tokenHash: hashToken(token) });
  res.clearCookie(COOKIE, cookieBase);
}
