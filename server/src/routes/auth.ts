import bcrypt from 'bcrypt';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { config, googleEnabled } from '../config.ts';
import { HttpError, parse } from '../lib/http.ts';
import { email, password, text } from '../lib/zod.ts';
import { requireUser } from '../middleware/auth.ts';
import { authLimiter, mailLimiter } from '../middleware/security.ts';
import { Session, Token, User, type UserDoc } from '../models/index.ts';
import { checkLogin, clearFailures, countFailure } from '../services/guard.ts';
import { sendMail } from '../services/mail.ts';
import { cookieBase, endSession, hashToken, newToken, startSession } from '../services/sessions.ts';

export const authRouter = Router();
export const BCRYPT_ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 12;
// Compared against when no account matches, so response time does not reveal which emails exist.
const dummyHash = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

/** Opened only for the owner. Written out by name, so nothing new is sent by accident. */
function privateDetails(u: UserDoc) {
  const p = u.profile, a = u.accessibilityPreferences, l = u.locationPreferences, c = p?.emergencyContact;
  return {
    profile: {
      dateOfBirth: p?.dateOfBirth, gender: p?.gender, pronouns: p?.pronouns, bio: p?.bio, phone: p?.phone, city: p?.city, country: p?.country, languages: p?.languages ?? [], mobilityAids: p?.mobilityAids ?? [],
      preferredContact: p?.preferredContact ?? 'email', showContributions: p?.showContributions ?? true, emergencyContact: { name: c?.name, relationship: c?.relationship, phone: c?.phone },
    },
    accessibilityPreferences: { requirements: a?.requirements ?? [], disabilities: a?.disabilities ?? [], ownWords: a?.ownWords, helpNotes: a?.helpNotes, shareWithAssistant: a?.shareWithAssistant ?? false, display: a?.display },
    locationPreferences: { city: l?.city, lat: l?.lat, lng: l?.lng, radiusKm: l?.radiusKm ?? 10 },
  };
}
export const publicUser = (u: UserDoc) => ({
  id: String(u._id), name: u.name, email: u.email, role: u.role, emailVerified: u.emailVerified, profileImage: u.profileImage ?? null,
  ...privateDetails(u),
  notificationSettings: u.notificationSettings, onboardingCompleted: u.onboardingCompleted,
  savedLocations: u.savedLocations.map(String), savedPosts: u.savedPosts.map(String),
  reputation: u.reputation, badges: u.badges, createdAt: u.get('createdAt'),
});

async function issueLink(user: UserDoc, kind: 'verify_email' | 'reset_password') {
  const token = newToken();
  await Token.deleteMany({ userId: user._id, kind });
  await Token.create({ userId: user._id, kind, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + (kind === 'verify_email' ? 48 : 1) * 3_600_000) });
  // The token sits in the fragment so it never reaches server logs or a Referer header.
  if (kind === 'verify_email') {
    return sendMail(user.email, 'Confirm your email for EVERYONE', `Hello ${user.name},\n\nConfirm your email address to start contributing:\n${config.CLIENT_URL}/login#verify=${token}\n\nThe link works for 48 hours. If you did not create this account, ignore this message.`);
  }
  return sendMail(user.email, 'Reset your EVERYONE password', `Hello ${user.name},\n\nChoose a new password here:\n${config.CLIENT_URL}/reset-password#token=${token}\n\nThe link works for one hour. If you did not ask for this, ignore this message.`);
}

/** Tells the owner about a change to how their account opens, in case it was not them. */
export const securityNotice = (user: UserDoc, what: string) => sendMail(user.email, 'A change to your EVERYONE account', `Hello ${user.name},\n\n${what}\n\nIf this was you, there is nothing to do. If not, choose a new password now:\n${config.CLIENT_URL}/forgot-password`).catch(() => false);

authRouter.post('/register', authLimiter, async (req, res) => {
  const body = parse(z.object({ name: text(2, 80, 'Name'), email, password, accountType: z.enum(['personal', 'business']).default('personal') }), req.body);
  if (await User.exists({ email: body.email })) {
    throw new HttpError(409, 'An account with this email already exists.', { email: 'An account with this email already exists. Try logging in.' });
  }
  const user = await User.create({
    name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, BCRYPT_ROUNDS),
    role: body.accountType === 'business' ? 'business' : 'user',
  });
  const emailSent = await issueLink(user, 'verify_email');
  await startSession(req, res, user._id);
  res.status(201).json({ user: publicUser(user), emailSent });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const body = parse(z.object({ email, password: z.string().min(1, 'Password is required.').max(200) }), req.body);
  await checkLogin(body.email);
  const user = await User.findOne({ email: body.email }).select('+passwordHash');
  const ok = await bcrypt.compare(body.password, user?.passwordHash ?? dummyHash);
  if (!user || !user.passwordHash || !ok) {
    await countFailure(body.email);
    throw new HttpError(401, 'The email or password is not correct.');
  }
  await clearFailures(body.email);
  if (user.status !== 'active') throw new HttpError(403, 'This account is suspended. Contact us if you think this is a mistake.');
  await startSession(req, res, user._id);
  res.json({ user: publicUser(user) });
});

authRouter.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.json({ ok: true });
});

authRouter.get('/me', (req, res) => void res.json({ user: req.user ? publicUser(req.user) : null }));

async function consumeToken(token: string, kind: 'verify_email' | 'reset_password') {
  const found = await Token.findOneAndDelete({ tokenHash: hashToken(token), kind, expiresAt: { $gt: new Date() } });
  if (!found) throw new HttpError(400, 'This link has expired or was already used. Please request a new one.');
  return found.userId;
}

authRouter.post('/verify-email', authLimiter, async (req, res) => {
  const { token } = parse(z.object({ token: z.string().min(20).max(100) }), req.body);
  await User.updateOne({ _id: await consumeToken(token, 'verify_email') }, { emailVerified: true });
  res.json({ ok: true });
});

authRouter.post('/resend-verification', mailLimiter, requireUser, async (req, res) => {
  if (req.user!.emailVerified) throw new HttpError(409, 'Your email is already confirmed.');
  res.json({ emailSent: await issueLink(req.user!, 'verify_email') });
});

authRouter.post('/forgot-password', mailLimiter, async (req, res) => {
  const body = parse(z.object({ email }), req.body);
  const user = await User.findOne({ email: body.email, status: 'active' });
  // Not awaited: the answer must take the same time whether or not the account exists.
  if (user) void issueLink(user, 'reset_password').catch((err) => req.log.error({ err }, 'reset mail'));
  res.json({ ok: true });
});

authRouter.post('/reset-password', authLimiter, async (req, res) => {
  const body = parse(z.object({ token: z.string().min(20, 'This link is not complete.').max(100), password }), req.body);
  const userId = await consumeToken(body.token, 'reset_password');
  const user = await User.findOneAndUpdate({ _id: userId }, { passwordHash: await bcrypt.hash(body.password, BCRYPT_ROUNDS), emailVerified: true });
  await Session.deleteMany({ userId });
  if (user) { await clearFailures(user.email); void securityNotice(user, 'Your password was changed.'); }
  res.json({ ok: true });
});

/* ---------- Google (authorisation code flow with state and PKCE) ---------- */
const STATE = 'everyone_oauth';
const redirectUri = `${config.CLIENT_URL}/api/auth/google/callback`;
const fail = (res: Response, reason: string) => res.redirect(`${config.CLIENT_URL}/login?error=${reason}`);

authRouter.get('/google', authLimiter, (_req, res) => {
  if (!googleEnabled) return fail(res, 'google_unavailable');
  const state = newToken(), verifier = newToken();
  res.cookie(STATE, `${state}.${verifier}`, { ...cookieBase, maxAge: 600_000 });
  res.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: config.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email profile', state,
    code_challenge: hashToS256(verifier), code_challenge_method: 'S256', prompt: 'select_account',
  }));
});
const hashToS256 = (v: string) => Buffer.from(hashToken(v), 'hex').toString('base64url');

authRouter.get('/google/callback', authLimiter, async (req, res) => {
  const [state, verifier] = String(req.cookies?.[STATE] ?? '').split('.');
  res.clearCookie(STATE, cookieBase);
  if (!googleEnabled || !state || req.query.state !== state || typeof req.query.code !== 'string') return fail(res, req.query.error === 'access_denied' ? 'google_cancelled' : 'google_failed');
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        code: req.query.code, client_id: config.GOOGLE_CLIENT_ID!, client_secret: config.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier,
      }),
    });
    if (!r.ok) return fail(res, 'google_failed');
    const { access_token } = (await r.json()) as { access_token: string };
    const info = (await (await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(10_000),
    })).json()) as { sub: string; email: string; email_verified: boolean; name?: string };
    if (!info.sub || !info.email || !info.email_verified) return fail(res, 'google_unverified');

    let user = await User.findOne({ googleId: info.sub }).select('+googleId') ?? await User.findOne({ email: info.email.toLowerCase() }).select('+googleId');
    // This address already opens with another Google account. Never swap one for the other.
    if (user?.googleId && user.googleId !== info.sub) return fail(res, 'google_other');
    const linking = Boolean(user && !user.googleId);
    if (user && user.status !== 'active') return fail(res, 'suspended');
    if (user && !user.emailVerified) {
      // Someone may have registered this address without owning it. Google has proved ownership, so drop their password.
      await User.updateOne({ _id: user._id }, { $unset: { passwordHash: 1 } });
      await Session.deleteMany({ userId: user._id });
    }
    user ??= new User({ name: (info.name ?? info.email.split('@')[0]).slice(0, 80), email: info.email });
    user.set({ googleId: info.sub, emailVerified: true });
    await user.save();
    if (linking) void securityNotice(user, 'You can now log in with Google as well.');
    await startSession(req, res, user._id);
    res.redirect(`${config.CLIENT_URL}${user.onboardingCompleted ? '/dashboard' : '/onboarding'}`);
  } catch (err) {
    req.log.error({ err }, 'Google sign-in failed');
    fail(res, 'google_failed');
  }
});
