import type { NextFunction, Request, Response } from 'express';
import { HttpError, forbidden } from '../lib/http.ts';
import { Session, User, type Id, type UserDoc } from '../models/index.ts';
import { COOKIE, hashToken } from '../services/sessions.ts';

declare global {
  namespace Express {
    interface Request { user?: UserDoc; sessionId?: Id }
  }
}

/** Loads the signed-in user from the database on every request, so role and status changes apply at once. */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (typeof token !== 'string' || !token) return next();
  const session = await Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
  if (!session) return next();
  const user = await User.findById(session.userId);
  if (user && user.status === 'active') {
    req.user = user;
    req.sessionId = session._id;
    if (Date.now() - session.lastUsedAt.getTime() > 3_600_000) {
      await Session.updateOne({ _id: session._id }, { lastUsedAt: new Date() });
      await User.updateOne({ _id: user._id }, { lastSeenAt: new Date() }, { timestamps: false });
    }
  }
  next();
}

export function requireUser(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) throw new HttpError(401, 'Please log in to continue.');
  next();
}

/** Contributions need a confirmed address, which keeps throwaway accounts out of the evidence. */
export function requireVerified(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) throw new HttpError(401, 'Please log in to continue.');
  if (!req.user.emailVerified) throw new HttpError(403, 'Confirm your email address before contributing. You can resend the link from your profile.', undefined, 'email_unverified');
  next();
}

export const requireRole = (...roles: string[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) throw new HttpError(401, 'Please log in to continue.');
  if (!roles.includes(req.user.role)) throw forbidden();
  next();
};
