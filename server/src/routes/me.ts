import bcrypt from 'bcrypt';
import { Router } from 'express';
import { z } from 'zod';
import { DISABILITY_KEYS, REQUIREMENT_KEYS } from '../../../shared/taxonomy.ts';
import { HttpError, notFound, paged, paging, parse } from '../lib/http.ts';
import { lat, lng, objectId, optionalText, password, text } from '../lib/zod.ts';
import { requireUser } from '../middleware/auth.ts';
import { writeLimiter } from '../middleware/security.ts';
import { AuditLog, Business, Comment, Contribution, Flag, Location, Notification, Post, Report, Review, Session, Token, User } from '../models/index.ts';
import { storeImage, upload } from '../services/media.ts';
import { cardFields, recommend, refreshRating, toCard } from '../services/places.ts';
import { contributionStats } from '../services/platform.ts';
import { endSession } from '../services/sessions.ts';
import { BCRYPT_ROUNDS, publicUser, securityNotice } from './auth.ts';

export const meRouter = Router();
meRouter.use(requireUser);

const phone = z.string().trim().max(30).regex(/^[+\d\s().-]*$/, 'Use digits, spaces and + ( ) - only.').optional();
const profileSchema = z.object({
  name: text(2, 80, 'Name'),
  profile: z.object({
    dateOfBirth: z.union([z.literal(''), z.iso.date('Enter a full date.').refine((d) => d > '1900-01-01' && new Date(d) < new Date(), 'Enter a date in the past.')]).optional(),
    gender: optionalText(40), pronouns: optionalText(40), bio: optionalText(500), phone, city: optionalText(80), country: optionalText(80),
    languages: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
    preferredContact: z.enum(['email', 'phone', 'text']).default('email'),
    mobilityAids: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
    emergencyContact: z.object({ name: optionalText(80), relationship: optionalText(60), phone }).default({}),
    showContributions: z.boolean().default(true),
  }),
});
const preferencesSchema = z.object({
  accessibilityPreferences: z.object({
    requirements: z.array(z.enum(REQUIREMENT_KEYS)).max(20),
    disabilities: z.array(z.enum(DISABILITY_KEYS)).max(20), ownWords: z.string().trim().max(500), helpNotes: z.string().trim().max(500),
    shareWithAssistant: z.boolean(),
    display: z.object({
      textSize: z.enum(['default', 'large', 'larger']), highContrast: z.boolean(), reducedMotion: z.boolean(),
      underlineLinks: z.boolean(), strongFocus: z.boolean(),
    }),
  }).partial().optional(),
  locationPreferences: z.object({ city: z.string().trim().max(80), lat, lng, radiusKm: z.coerce.number().min(1).max(100) }).partial().nullable().optional(),
  notificationSettings: z.object({ email: z.boolean(), reports: z.boolean(), community: z.boolean(), business: z.boolean() }).partial().optional(),
  onboardingCompleted: z.boolean().optional(),
});

meRouter.put('/profile', async (req, res) => {
  const body = parse(profileSchema, req.body);
  req.user!.set(body);
  await req.user!.save();
  res.json({ user: publicUser(req.user!) });
});

meRouter.post('/avatar', writeLimiter, upload.single('image'), async (req, res) => {
  if (!req.file) throw new HttpError(422, 'Choose a photo first.', { image: 'Choose a photo first.' });
  req.user!.profileImage = await storeImage(req.file.buffer, 512);
  await req.user!.save();
  res.json({ user: publicUser(req.user!) });
});
meRouter.delete('/avatar', async (req, res) => {
  req.user!.set('profileImage', undefined);
  await req.user!.save();
  res.json({ user: publicUser(req.user!) });
});

meRouter.patch('/preferences', async (req, res) => {
  const body = parse(preferencesSchema, req.body);
  const u = req.user!;
  for (const [k, v] of Object.entries(body.accessibilityPreferences ?? {})) u.set(`accessibilityPreferences.${k}`, v);
  for (const [k, v] of Object.entries(body.notificationSettings ?? {})) u.set(`notificationSettings.${k}`, v);
  if (body.locationPreferences === null) u.set('locationPreferences', undefined);
  else if (body.locationPreferences) u.set('locationPreferences', body.locationPreferences);
  if (body.onboardingCompleted !== undefined) u.onboardingCompleted = body.onboardingCompleted;
  await u.save();
  res.json({ user: publicUser(u) });
});
meRouter.delete('/preferences', async (req, res) => {
  req.user!.set({ accessibilityPreferences: undefined, locationPreferences: undefined, 'profile.mobilityAids': [] });
  await req.user!.save();
  res.json({ user: publicUser((await User.findById(req.user!._id))!) });
});

meRouter.post('/password', async (req, res) => {
  const body = parse(z.object({ current: z.string().max(200).default(''), password }), req.body);
  const user = (await User.findById(req.user!._id).select('+passwordHash'))!;
  if (user.passwordHash && !(await bcrypt.compare(body.current, user.passwordHash))) {
    throw new HttpError(422, 'Your current password is not correct.', { current: 'This is not your current password.' });
  }
  user.passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
  await user.save();
  await Session.deleteMany({ userId: user._id, _id: { $ne: req.sessionId } });
  void securityNotice(user, 'Your password was changed.');
  res.json({ ok: true });
});

meRouter.get('/sessions', async (req, res) => {
  const login = await User.findById(req.user!._id).select('+passwordHash +googleId');
  const rows = await Session.find({ userId: req.user!._id }).sort({ lastUsedAt: -1 });
  res.json({ hasPassword: Boolean(login?.passwordHash), google: Boolean(login?.googleId), items: rows.map((s) => ({ id: String(s._id), userAgent: s.userAgent, lastUsedAt: s.lastUsedAt, current: s._id.equals(req.sessionId) })) });
});
meRouter.delete('/google', async (req, res) => {
  const user = (await User.findById(req.user!._id).select('+passwordHash +googleId'))!;
  if (!user.passwordHash) throw new HttpError(409, 'Add a password first, so that you can still log in.');
  await User.updateOne({ _id: user._id }, { $unset: { googleId: 1 } });
  void securityNotice(user, 'Google can no longer be used to log in.');
  res.json({ ok: true });
});
meRouter.delete('/sessions', async (req, res) => {
  await Session.deleteMany({ userId: req.user!._id, _id: { $ne: req.sessionId } });
  res.json({ ok: true });
});

const COMPLETION: [string, (u: any) => boolean][] = [
  ['Add a photo', (u) => Boolean(u.profileImage)],
  ['Write a short bio', (u) => Boolean(u.profile?.bio)],
  ['Add your city', (u) => Boolean(u.profile?.city || u.locationPreferences?.city)],
  ['Confirm your email', (u) => u.emailVerified],
  ['Add an emergency contact', (u) => Boolean(u.profile?.emergencyContact?.phone)],
];

meRouter.get('/dashboard', async (req, res) => {
  const u = req.user!;
  const near = u.locationPreferences?.lat != null && u.locationPreferences.lng != null
    ? { lat: u.locationPreferences.lat, lng: u.locationPreferences.lng, radiusKm: u.locationPreferences.radiusKm ?? 10 } : undefined;
  const [stats, reports, notifications, unread, saved, recommended, activity] = await Promise.all([
    contributionStats(u._id),
    Report.find({ submittedBy: u._id }).sort({ createdAt: -1 }).limit(4).populate('locationId', 'name'),
    Notification.find({ userId: u._id }).sort({ createdAt: -1 }).limit(4),
    Notification.countDocuments({ userId: u._id, readStatus: false }),
    Location.find({ _id: { $in: u.savedLocations } }).select(cardFields).limit(4).lean(),
    recommend(u.accessibilityPreferences?.requirements ?? [], near, 3),
    Contribution.find({ userId: u._id }).sort({ createdAt: -1 }).limit(5),
  ]);
  const steps = COMPLETION.map(([label, done]) => ({ label, done: done(u) }));
  res.json({
    stats, unread, savedCount: u.savedLocations.length, saved: saved.map(toCard), recommended,
    reports: reports.map(myReport), notifications, activity,
    completion: { percent: Math.round((steps.filter((s) => s.done).length / steps.length) * 100), steps },
  });
});

export const myReport = (r: any) => ({
  id: String(r._id), location: r.locationId ? { id: String(r.locationId._id), name: r.locationId.name } : null,
  category: r.category, description: r.description, images: r.images, severity: r.severity, impact: r.impact, status: r.status,
  observedAt: r.observedAt, createdAt: r.createdAt,
  history: r.statusHistory.map((h: any) => ({ status: h.status, note: h.note, byRole: h.byRole, at: h.at })),
  businessResponse: r.businessResponse?.message ? { message: r.businessResponse.message, at: r.businessResponse.at } : null,
});

meRouter.get('/reports', async (req, res) => {
  const p = paging(req);
  const filter: any = { submittedBy: req.user!._id };
  if (typeof req.query.status === 'string' && req.query.status) filter.status = req.query.status;
  const [rows, total] = await Promise.all([
    Report.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate('locationId', 'name'), Report.countDocuments(filter),
  ]);
  res.json(paged(rows.map(myReport), total, p));
});

meRouter.get('/reviews', async (req, res) => {
  const p = paging(req);
  const filter = { userId: req.user!._id };
  const [rows, total] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate<{ locationId: any }>('locationId', 'name'), Review.countDocuments(filter),
  ]);
  res.json(paged(rows.map((r) => ({
    id: String(r._id), location: r.locationId ? { id: String(r.locationId._id), name: r.locationId.name } : null, rating: r.rating,
    reviewText: r.reviewText, accessibilityExperience: r.accessibilityExperience, helpful: r.helpful.length, hidden: r.hidden, createdAt: r.get('createdAt'),
  })), total, p));
});

meRouter.get('/contributions', async (req, res) => {
  const p = paging(req);
  const filter = { userId: req.user!._id };
  const [rows, total, stats] = await Promise.all([
    Contribution.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate('locationId', 'name'),
    Contribution.countDocuments(filter), contributionStats(req.user!._id),
  ]);
  res.json({ ...paged(rows, total, p), stats, reputation: req.user!.reputation, badges: req.user!.badges });
});

/* ---------- Saved ---------- */
meRouter.get('/saved', async (req, res) => {
  const [places, posts] = await Promise.all([
    Location.find({ _id: { $in: req.user!.savedLocations }, published: true }).select(cardFields).lean(),
    Post.find({ _id: { $in: req.user!.savedPosts }, hidden: false }).select('title category createdAt').lean(),
  ]);
  const order = new Map(req.user!.savedLocations.map((id, i) => [String(id), i]));
  res.json({
    places: places.map(toCard).sort((a, b) => order.get(b.id)! - order.get(a.id)!),
    posts: posts.map((x: any) => ({ id: String(x._id), title: x.title, category: x.category, createdAt: x.createdAt })),
  });
});
for (const [path, field, model] of [['saved/places', 'savedLocations', Location], ['saved/posts', 'savedPosts', Post]] as const) {
  meRouter.put(`/${path}/:id`, async (req, res) => {
    const id = parse(objectId, req.params.id);
    if (!(await (model as any).exists({ _id: id }))) throw notFound('That item');
    await User.updateOne({ _id: req.user!._id, [`${field}.499`]: { $exists: false } }, { $addToSet: { [field]: id } });
    res.json({ saved: true });
  });
  meRouter.delete(`/${path}/:id`, async (req, res) => {
    await User.updateOne({ _id: req.user!._id }, { $pull: { [field]: parse(objectId, req.params.id) } });
    res.json({ saved: false });
  });
}

/* ---------- Notifications ---------- */
meRouter.get('/notifications', async (req, res) => {
  const p = paging(req);
  const filter: any = { userId: req.user!._id };
  if (req.query.unread === 'true') filter.readStatus = false;
  const [rows, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit), Notification.countDocuments(filter),
    Notification.countDocuments({ userId: req.user!._id, readStatus: false }),
  ]);
  res.json({ ...paged(rows, total, p), unread });
});
meRouter.post('/notifications/read', async (req, res) => {
  const { id } = parse(z.object({ id: objectId.optional() }), req.body);
  await Notification.updateMany({ userId: req.user!._id, ...(id && { _id: id }) }, { readStatus: true });
  res.json({ ok: true });
});

/* ---------- Data rights ---------- */
meRouter.get('/export', async (req, res) => {
  const userId = req.user!._id;
  const [reports, reviews, posts, comments, contributions, notifications, businesses] = await Promise.all([
    Report.find({ submittedBy: userId }).select('-adminNotes -AIClassification').lean(), Review.find({ userId }).lean(), Post.find({ userId }).lean(),
    Comment.find({ userId }).lean(), Contribution.find({ userId }).lean(), Notification.find({ userId }).lean(), Business.find({ ownerId: userId }).lean(),
  ]);
  res.setHeader('Content-Disposition', 'attachment; filename="everyone-my-data.json"');
  res.json({ exportedAt: new Date(), account: publicUser(req.user!), reports, reviews, posts, comments, contributions, notifications, businesses });
});

meRouter.delete('/', async (req, res) => {
  const body = parse(z.object({ confirm: z.literal('DELETE', { error: 'Type DELETE to confirm.' }) }), req.body);
  void body;
  const user = req.user!;
  if (user.role === 'admin' && (await User.countDocuments({ role: 'admin', status: 'active' })) <= 1) {
    throw new HttpError(409, 'You are the only administrator. Give someone else that role first.');
  }
  const userId = user._id;
  const reviewed = await Review.distinct('locationId', { userId });
  // Reports stay as safety information about a place, but no longer point to a person.
  const anonymous = await anonymousUser();
  await Promise.all([
    Report.updateMany({ submittedBy: userId }, { submittedBy: anonymous }),
    Review.deleteMany({ userId }), Post.deleteMany({ userId }), Comment.deleteMany({ userId }), Contribution.deleteMany({ userId }),
    Notification.deleteMany({ userId }), Business.deleteMany({ ownerId: userId }), Flag.deleteMany({ reporterId: userId }), Token.deleteMany({ userId }),
    Review.updateMany({ helpful: userId }, { $pull: { helpful: userId } }), Post.updateMany({ likes: userId }, { $pull: { likes: userId } }),
    AuditLog.updateMany({ actorId: userId }, { actorName: 'Deleted account' }),
  ]);
  await endSession(req, res);
  await Session.deleteMany({ userId });
  await User.deleteOne({ _id: userId });
  await Promise.all(reviewed.map(refreshRating));
  res.json({ ok: true });
});

async function anonymousUser() {
  const email = 'deleted@everyone.invalid';
  const u = await User.findOneAndUpdate({ email }, { $setOnInsert: { name: 'Deleted account', email, status: 'suspended' } }, { upsert: true, returnDocument: 'after' });
  return u!._id;
}
