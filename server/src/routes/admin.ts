import { Router } from 'express';
import { z } from 'zod';
import { FEATURE_KEYS, REPORT_CATEGORY_KEYS, REPORT_STATUSES, reportCategoryLabel } from '../../../shared/taxonomy.ts';
import { HttpError, escapeRegex, notFound, paged, paging, parse } from '../lib/http.ts';
import { objectId, optionalText, text } from '../lib/zod.ts';
import { requireRole } from '../middleware/auth.ts';
import { AuditLog, Business, Comment, ContactMessage, Flag, Location, Post, Report, Review, Session, User } from '../models/index.ts';
import { applyDerived, refreshBarriers, refreshRating, setFeature, toCard } from '../services/places.ts';
import { audit, awardContribution, contributionStats, notify, refreshReputation, withdrawContribution } from '../services/platform.ts';
import { safeUrl } from '../services/osm.ts';
import { featureUpdate, placeFields } from './locations.ts';

export const adminRouter = Router();
adminRouter.use(requireRole('admin'));

const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/* ---------- Overview ---------- */
adminRouter.get('/overview', async (_req, res) => {
  const real = { isDemo: false };
  const [users, locations, reports, pending, verified, resolved, posts, comments, reviews, claims, verifications, flags, messages, recent] = await Promise.all([
    User.countDocuments({ email: { $ne: 'deleted@everyone.invalid' } }), Location.countDocuments({ published: true, ...real }), Report.countDocuments(real),
    Report.countDocuments({ status: { $in: ['submitted', 'under_review'] } }), Location.countDocuments({ verificationStatus: 'verified', ...real }),
    Report.countDocuments({ status: 'resolved', ...real }), Post.countDocuments(real), Comment.countDocuments(), Review.countDocuments(real),
    Business.countDocuments({ verificationStatus: 'pending' }), Location.countDocuments({ verificationStatus: 'pending' }),
    Flag.countDocuments({ status: 'open' }), ContactMessage.countDocuments({ handled: false }),
    AuditLog.find().sort({ createdAt: -1 }).limit(8),
  ]);
  res.json({ users, locations, reports, pending, verified, resolved, engagement: { posts, comments, reviews }, queues: { reports: pending, claims, verifications, flags, messages }, recent });
});

adminRouter.get('/analytics', async (req, res) => {
  const n = Math.min(180, Math.max(7, Number(req.query.days) || 30));
  const since = new Date(Date.now() - (n - 1) * 86_400_000); since.setUTCHours(0, 0, 0, 0);
  const daily = async (model: any) => {
    const rows = await model.aggregate([{ $match: { createdAt: { $gte: since }, isDemo: { $ne: true } } }, { $group: { _id: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d' } }, n: { $sum: 1 } } }]);
    const by = new Map(rows.map((r: any) => [r._id, r.n]));
    return Array.from({ length: n }, (_, i) => { const day = new Date(since.getTime() + i * 86_400_000).toISOString().slice(0, 10); return { day, count: (by.get(day) as number) ?? 0 }; });
  };
  const group = async (model: any, field: string, match: any = {}) =>
    (await model.aggregate([{ $match: { isDemo: { $ne: true }, ...match } }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }, { $sort: { n: -1 } }])).map((r: any) => ({ key: r._id, count: r.n }));
  const [signups, reports, reviews, posts, reportsByStatus, reportsByCategory, placesByMarker, placesByCategory, times] = await Promise.all([
    daily(User), daily(Report), daily(Review), daily(Post), group(Report, 'status'), group(Report, 'category'), group(Location, 'markerStatus', { published: true }), group(Location, 'category', { published: true }),
    Report.aggregate([{ $match: { status: 'resolved', isDemo: false } }, { $project: { ms: { $subtract: [{ $max: '$statusHistory.at' }, '$createdAt'] } } }, { $group: { _id: null, avg: { $avg: '$ms' } } }]),
  ]);
  res.json({ days: n, signups, reports, reviews, posts, reportsByStatus, reportsByCategory, placesByMarker, placesByCategory, averageResolutionDays: times[0] ? Math.round((times[0].avg / 86_400_000) * 10) / 10 : null });
});

/* ---------- Users ---------- */
adminRouter.get('/users', async (req, res) => {
  const p = paging(req);
  const filter: any = { email: { $ne: 'deleted@everyone.invalid' } };
  const q = str(req.query.q);
  if (q) { const rx = new RegExp(escapeRegex(q.slice(0, 100)), 'i'); filter.$or = [{ name: rx }, { email: rx }]; }
  if (str(req.query.role)) filter.role = String(req.query.role);
  if (str(req.query.status)) filter.status = String(req.query.status);
  const [rows, total] = await Promise.all([User.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit), User.countDocuments(filter)]);
  // Accessibility preferences are deliberately absent: administrators have no need for them.
  res.json(paged(rows.map((u) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role, status: u.status, statusReason: u.statusReason, emailVerified: u.emailVerified, reputation: u.reputation, isDemo: u.isDemo, createdAt: u.get('createdAt'), lastSeenAt: u.lastSeenAt })), total, p));
});
adminRouter.get('/users/:id', async (req, res) => {
  const u = await User.findById(parse(objectId, req.params.id));
  if (!u) throw notFound('This user');
  const [stats, reports, flags] = await Promise.all([
    contributionStats(u._id), Report.find({ submittedBy: u._id }).sort({ createdAt: -1 }).limit(10).populate<{ locationId: any }>('locationId', 'name').select('category status createdAt locationId'),
    Post.find({ userId: u._id }).distinct('_id').then(async (posts) => Flag.countDocuments({ targetId: { $in: [...posts, ...(await Comment.find({ userId: u._id }).distinct('_id')), ...(await Review.find({ userId: u._id }).distinct('_id'))] } })),
  ]);
  res.json({ id: String(u._id), name: u.name, email: u.email, stats, flags, reports: reports.map((r) => ({ id: String(r._id), category: r.category, status: r.status, place: r.locationId?.name, createdAt: r.get('createdAt') })) });
});
adminRouter.patch('/users/:id', async (req, res) => {
  const body = parse(z.object({ status: z.enum(['active', 'suspended']).optional(), role: z.enum(['user', 'business', 'admin']).optional(), reason: optionalText(300) }), req.body);
  const u = await User.findById(parse(objectId, req.params.id));
  if (!u) throw notFound('This user');
  if (u._id.equals(req.user!._id)) throw new HttpError(403, 'You cannot change your own role or status.');
  if (body.status === 'suspended' && !body.reason) throw new HttpError(422, 'Give a reason for the suspension.', { reason: 'Give a reason for the suspension.' });
  const before = { status: u.status, role: u.role };
  if (body.status) u.set({ status: body.status, statusReason: body.status === 'suspended' ? body.reason : undefined });
  if (body.role) u.role = body.role;
  await u.save();
  if (body.status === 'suspended') await Session.deleteMany({ userId: u._id });
  await audit(req, 'admin.user', 'User', u._id, { before, after: { status: u.status, role: u.role }, reason: body.reason });
  res.json({ ok: true });
});

/* ---------- Places ---------- */
adminRouter.get('/locations', async (req, res) => {
  const p = paging(req);
  const filter: any = {};
  const q = str(req.query.q);
  if (q) { const rx = new RegExp(escapeRegex(q.slice(0, 100)), 'i'); filter.$or = [{ name: rx }, { address: rx }, { city: rx }]; }
  if (str(req.query.verification)) filter.verificationStatus = String(req.query.verification);
  if (str(req.query.source)) filter.source = String(req.query.source);
  const [rows, total] = await Promise.all([Location.find(filter).sort({ updatedAt: -1 }).skip(p.skip).limit(p.limit), Location.countDocuments(filter)]);
  res.json(paged(rows.map((l) => ({ ...toCard(l), description: l.description, openingHours: l.openingHours, phone: l.phone, website: l.website, published: l.published })), total, p));
});
adminRouter.get('/locations/duplicates', async (_req, res) => {
  const groups = await Location.aggregate([
    { $match: { published: true } },
    { $group: { _id: { name: { $toLower: '$name' }, category: '$category', lat: { $round: [{ $arrayElemAt: ['$coordinates.coordinates', 1] }, 3] }, lng: { $round: [{ $arrayElemAt: ['$coordinates.coordinates', 0] }, 3] } }, ids: { $push: '$_id' }, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } }, { $limit: 50 },
  ]);
  const rows = await Location.find({ _id: { $in: groups.flatMap((g) => g.ids) } });
  const by = new Map(rows.map((r) => [String(r._id), r]));
  res.json({ groups: groups.map((g) => g.ids.map((id: any) => toCard(by.get(String(id))))) });
});
adminRouter.post('/locations', async (req, res) => {
  const { lat, lng, website, ...body } = parse(placeFields, req.body);
  const l = await Location.create({ ...body, website: safeUrl(website), coordinates: { type: 'Point', coordinates: [lng, lat] }, source: 'admin', submittedBy: req.user!._id });
  await audit(req, 'admin.location_create', 'Location', l._id, { name: l.name });
  res.status(201).json(toCard(l));
});
adminRouter.patch('/locations/:id', async (req, res) => {
  const body = parse(placeFields.partial().extend({ features: z.array(featureUpdate).max(30).optional(), limitations: z.array(z.string().trim().min(3).max(300)).max(20).optional(), published: z.boolean().optional() }), req.body);
  const l = await Location.findById(parse(objectId, req.params.id));
  if (!l) throw notFound('This place');
  const { lat, lng, features, limitations, website, ...rest } = body;
  l.set(rest);
  if (website !== undefined) l.website = safeUrl(website);
  if (lat !== undefined && lng !== undefined) l.set('coordinates.coordinates', [lng, lat]);
  const changes: any[] = [];
  for (const f of features ?? []) {
    const old = l.accessibilityFeatures.find((x) => x.key === f.key);
    if ((old?.status ?? 'unknown') === f.status && (old?.note ?? '') === (f.note ?? '')) continue;
    changes.push({ key: f.key, from: old?.status ?? 'unknown', to: f.status });
    setFeature(l, f.key, f.status, 'verified', f.note);
  }
  if (limitations) {
    const old = new Map(l.accessibilityLimitations.map((x) => [x.text, x]));
    l.set('accessibilityLimitations', limitations.map((t) => old.get(t) ?? { text: t, source: 'verified', date: new Date() }));
  }
  l.lastUpdated = new Date();
  applyDerived(l);
  await l.save();
  await audit(req, 'admin.location', 'Location', l._id, { fields: Object.keys(body), changes });
  res.json(toCard(l));
});
adminRouter.post('/locations/:id/merge', async (req, res) => {
  const keepId = parse(objectId, req.params.id);
  const { duplicateId } = parse(z.object({ duplicateId: objectId }), req.body);
  if (keepId === duplicateId) throw new HttpError(422, 'Choose two different places.');
  const [keep, dup] = await Promise.all([Location.findById(keepId), Location.findById(duplicateId)]);
  if (!keep || !dup) throw notFound('One of these places');
  if (await Business.exists({ locationId: dup._id, verificationStatus: 'approved' })) throw new HttpError(409, 'The duplicate has an approved owner. Keep that listing instead.');
  const reviewers = await Review.distinct('userId', { locationId: keep._id });
  await Promise.all([
    Report.updateMany({ locationId: dup._id }, { locationId: keep._id }), Review.updateMany({ locationId: dup._id, userId: { $nin: reviewers } }, { locationId: keep._id }),
    Post.updateMany({ locationId: dup._id }, { locationId: keep._id }), Business.updateMany({ locationId: dup._id }, { locationId: keep._id }),
    User.updateMany({ savedLocations: dup._id }, { $addToSet: { savedLocations: keep._id } }),
  ]);
  for (const f of dup.accessibilityFeatures) if (!keep.accessibilityFeatures.some((x) => x.key === f.key)) keep.accessibilityFeatures.push(f);
  for (const ph of dup.photographs) keep.photographs.push(ph);
  await keep.save();
  // Unpublished rather than deleted, so a mistaken merge can be investigated and re-imports do not bring it back.
  await Location.updateOne({ _id: dup._id }, { published: false });
  await refreshBarriers(keep._id);
  await refreshRating(keep._id);
  await audit(req, 'admin.location_merge', 'Location', keep._id, { merged: String(dup._id), name: dup.name });
  res.json({ ok: true });
});

/* ---------- Verification ---------- */
adminRouter.get('/verifications', async (req, res) => {
  const p = paging(req);
  const filter: any = req.query.view === 'due' ? { verificationStatus: 'verified', nextReviewAt: { $lte: new Date() } }
    : req.query.view === 'verified' ? { verificationStatus: 'verified' } : { verificationStatus: 'pending' };
  const [rows, total] = await Promise.all([Location.find(filter).sort({ verificationRequestedAt: 1 }).skip(p.skip).limit(p.limit), Location.countDocuments(filter)]);
  const owners = await Business.find({ locationId: { $in: rows.map((r) => r._id) }, verificationStatus: 'approved' });
  res.json(paged(rows.map((l) => ({
    ...toCard(l), photographs: l.photographs, requestedAt: l.verificationRequestedAt, nextReviewAt: l.nextReviewAt, history: l.verificationHistory, business: owners.find((o) => o.locationId.equals(l._id))?.businessName ?? null,
  })), total, p));
});
adminRouter.post('/verifications/:id', async (req, res) => {
  const body = parse(z.object({
    outcome: z.enum(['verified', 'needs_information', 'rejected'], { error: 'Choose an outcome.' }), evidence: text(10, 2000, 'Evidence'),
    nextReviewAt: z.preprocess((v) => v || undefined, z.coerce.date().refine((d) => d > new Date(), 'Choose a date in the future.').optional()),
  }), req.body);
  const l = await Location.findById(parse(objectId, req.params.id));
  if (!l) throw notFound('This place');
  const verified = body.outcome === 'verified';
  if (verified && !l.accessibilityFeatures.some((f) => f.status !== 'unknown')) throw new HttpError(422, 'There is no accessibility information to verify yet.');
  l.verificationHistory.push({ reviewer: req.user!._id, reviewerName: req.user!.name, ...body } as any);
  l.set({ verificationStatus: verified ? 'verified' : 'unverified', verifiedAt: verified ? new Date() : undefined, nextReviewAt: verified ? body.nextReviewAt : undefined, lastUpdated: new Date() });
  applyDerived(l);
  await l.save();
  await audit(req, 'admin.verify', 'Location', l._id, { outcome: body.outcome });
  const owner = await Business.findOne({ locationId: l._id, verificationStatus: 'approved' });
  if (owner) await notify(owner.ownerId, 'business', verified ? `${l.name} is now verified` : `${l.name} needs changes before it can be verified`, body.evidence, '/business/accessibility');
  res.json(toCard(l));
});
adminRouter.get('/claims', async (req, res) => {
  const p = paging(req);
  const filter = { verificationStatus: (['approved', 'rejected'].includes(String(req.query.status)) ? req.query.status : 'pending') as 'pending' };
  const [rows, total] = await Promise.all([Business.find(filter).sort({ createdAt: 1 }).skip(p.skip).limit(p.limit).populate<{ ownerId: any }>('ownerId', 'name email').populate<{ locationId: any }>('locationId'), Business.countDocuments(filter)]);
  res.json(paged(rows.map((b) => ({
    id: String(b._id), businessName: b.businessName, businessCategory: b.businessCategory, evidence: b.evidence, evidenceImages: b.evidenceImages, contactInformation: b.contactInformation, decisionNote: b.decisionNote,
    createdAt: b.get('createdAt'), owner: b.ownerId ? { name: b.ownerId.name, email: b.ownerId.email } : null, place: b.locationId ? { ...toCard(b.locationId), published: b.locationId.published } : null,
  })), total, p));
});
adminRouter.post('/claims/:id', async (req, res) => {
  const body = parse(z.object({ decision: z.enum(['approved', 'rejected']), note: text(5, 1000, 'Note') }), req.body);
  const b = await Business.findById(parse(objectId, req.params.id));
  if (!b) throw notFound('This claim');
  if (b.verificationStatus !== 'pending') throw new HttpError(409, 'This claim has already been decided.');
  if (body.decision === 'approved' && (await Business.exists({ locationId: b.locationId, verificationStatus: 'approved' }))) throw new HttpError(409, 'Another business already manages this place.');
  b.set({ verificationStatus: body.decision, decisionNote: body.note, decidedBy: req.user!._id, decidedAt: new Date() });
  await b.save();
  if (body.decision === 'approved') await Location.updateOne({ _id: b.locationId, source: 'business' }, { published: true });
  await audit(req, 'admin.claim', 'Business', b._id, body);
  await notify(b.ownerId, 'business', body.decision === 'approved' ? 'Your business claim was approved' : 'Your business claim was not approved', body.note, '/business/dashboard');
  res.json({ ok: true });
});

/* ---------- Reports ---------- */
adminRouter.get('/reports', async (req, res) => {
  const p = paging(req);
  const filter: any = {};
  if (str(req.query.status) === 'pending') filter.status = { $in: ['submitted', 'under_review'] };
  else if (REPORT_STATUSES.includes(req.query.status as any)) filter.status = req.query.status;
  if (REPORT_CATEGORY_KEYS.includes(req.query.category as any)) filter.category = req.query.category;
  const [rows, total] = await Promise.all([
    Report.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate<{ submittedBy: any }>('submittedBy', 'name email reputation').populate<{ locationId: any }>('locationId', 'name address')
      .populate<any>('AIClassification.possibleDuplicates', 'category description status createdAt'), Report.countDocuments(filter),
  ]);
  res.json(paged(rows.map((r: any) => ({
    id: String(r._id), reporter: r.submittedBy ? { name: r.submittedBy.name, email: r.submittedBy.email, reputation: r.submittedBy.reputation } : null,
    location: r.locationId ? { id: String(r.locationId._id), name: r.locationId.name, address: r.locationId.address } : null,
    category: r.category, description: r.description, images: r.images, severity: r.severity, impact: r.impact, status: r.status, observedAt: r.observedAt, createdAt: r.createdAt, isDemo: r.isDemo,
    ai: r.AIClassification?.provider ? { ...r.AIClassification.toObject(), possibleDuplicates: (r.AIClassification.possibleDuplicates ?? []).map((d: any) => ({ id: String(d._id), description: d.description, status: d.status, createdAt: d.createdAt })) } : null,
    duplicateOf: r.duplicateOf ? String(r.duplicateOf) : null, notes: r.adminNotes, history: r.statusHistory, businessResponse: r.businessResponse?.message ? r.businessResponse : null,
  })), total, p));
});

adminRouter.patch('/reports/:id', async (req, res) => {
  const body = parse(z.object({
    status: z.enum(['under_review', 'verified', 'action_required', 'resolved', 'rejected']).optional(), category: z.enum(REPORT_CATEGORY_KEYS).optional(),
    publicNote: optionalText(500), adminNote: optionalText(1000), duplicateOf: objectId.nullable().optional(),
    applyFeature: z.object({ key: z.enum(FEATURE_KEYS), status: z.enum(['available', 'not_available', 'unknown']) }).optional(),
  }), req.body);
  const r = await Report.findById(parse(objectId, req.params.id)).populate<{ locationId: any }>('locationId', 'name');
  if (!r) throw notFound('This report');
  if (body.status === 'rejected' && !body.publicNote) throw new HttpError(422, 'Tell the reporter why.', { publicNote: 'Tell the reporter why the report was not accepted.' });
  if (body.duplicateOf === String(r._id)) throw new HttpError(422, 'A report cannot duplicate itself.');
  const locationId = r.locationId._id, place = r.locationId.name, before = r.status;
  const changed = body.status && body.status !== r.status;
  if (body.category) r.category = body.category;
  if (body.duplicateOf !== undefined) r.set('duplicateOf', body.duplicateOf ?? undefined);
  if (body.adminNote) r.adminNotes.push({ note: body.adminNote, by: req.user!._id, byName: req.user!.name } as any);
  if (changed) {
    r.status = body.status!;
    r.statusHistory.push({ status: body.status, note: body.publicNote, byRole: 'reviewer', by: req.user!._id } as any);
    if (r.AIClassification?.provider && body.status !== 'under_review') r.set('AIClassification.reviewed', true);
  }
  await r.save();
  if (body.applyFeature) {
    if (!['verified', 'action_required', 'resolved'].includes(r.status)) throw new HttpError(422, 'Confirm the report before changing the place.');
    const l = (await Location.findById(locationId))!;
    setFeature(l, body.applyFeature.key, body.applyFeature.status, 'community', `From a confirmed report: ${reportCategoryLabel(r.category)}`);
    await l.save();
  }
  await refreshBarriers(locationId);
  if (changed) {
    const who = r.submittedBy, label = `${reportCategoryLabel(r.category)} at ${place}`;
    if (body.status === 'rejected') {
      await withdrawContribution(who, 'report_verified', r._id); await withdrawContribution(who, 'report_resolved', r._id);
      await awardContribution(who, 'report_rejected', r._id, locationId, label);
    } else {
      await withdrawContribution(who, 'report_rejected', r._id);
      if (body.status === 'under_review') { await withdrawContribution(who, 'report_verified', r._id); await withdrawContribution(who, 'report_resolved', r._id); }
      else await awardContribution(who, 'report_verified', r._id, locationId, label);
      if (body.status === 'resolved') await awardContribution(who, 'report_resolved', r._id, locationId, label);
    }
    const words = { under_review: 'is being reviewed', verified: 'was verified', action_required: 'was verified and needs action', resolved: 'was resolved', rejected: 'was not accepted' }[body.status!];
    await notify(who, 'report', `Your report ${words}`, `${label}.${body.publicNote ? ` ${body.publicNote}` : ''}`, `/dashboard/my-reports?report=${r._id}`);
    if (['verified', 'action_required'].includes(body.status!)) {
      const owner = await Business.findOne({ locationId, verificationStatus: 'approved' });
      if (owner) await notify(owner.ownerId, 'business', 'A barrier was confirmed at your place', label, '/business/reports');
    }
  }
  await audit(req, 'admin.report', 'AccessibilityReport', r._id, { before, after: r.status, applyFeature: body.applyFeature });
  res.json({ ok: true, status: r.status });
});

/* ---------- Moderation ---------- */
const targets: Record<string, any> = { post: Post, comment: Comment, review: Review };
adminRouter.get('/flags', async (req, res) => {
  const p = paging(req);
  const filter = { status: (['removed', 'dismissed'].includes(String(req.query.status)) ? req.query.status : 'open') as 'open' };
  const [rows, total] = await Promise.all([Flag.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate<{ reporterId: any }>('reporterId', 'name'), Flag.countDocuments(filter)]);
  res.json(paged(await Promise.all(rows.map(async (f) => {
    const t = await targets[f.targetType].findById(f.targetId).populate('userId', 'name');
    return { id: String(f._id), targetType: f.targetType, reason: f.reason, status: f.status, reporter: f.reporterId?.name ?? 'Former member', createdAt: f.get('createdAt'), content: t ? { title: t.title, text: t.content ?? t.reviewText, author: t.userId?.name, hidden: t.hidden } : null };
  })), total, p));
});
adminRouter.post('/flags/:id', async (req, res) => {
  const { decision } = parse(z.object({ decision: z.enum(['removed', 'dismissed']) }), req.body);
  const f = await Flag.findById(parse(objectId, req.params.id));
  if (!f) throw notFound('This item');
  const target = await targets[f.targetType].findById(f.targetId);
  await Flag.updateMany({ targetId: f.targetId, status: 'open' }, { status: decision, decidedBy: req.user!._id, decidedAt: new Date() });
  if (target && target.hidden !== (decision === 'removed')) {
    target.hidden = decision === 'removed';
    await target.save();
    if (f.targetType === 'review') await refreshRating(target.locationId);
    if (f.targetType === 'comment') await Post.updateOne({ _id: target.postId }, { $inc: { commentCount: target.hidden ? -1 : 1 } });
    await refreshReputation(target.userId);
    if (target.hidden) await notify(target.userId, 'system', `Your ${f.targetType} was removed`, 'A moderator removed it because it does not follow the community guidelines.');
  }
  await audit(req, 'admin.moderation', f.targetType, f.targetId, { decision });
  res.json({ ok: true });
});
adminRouter.get('/messages', async (req, res) => {
  const p = paging(req);
  const filter = { handled: req.query.status === 'handled' };
  const [rows, total] = await Promise.all([ContactMessage.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit), ContactMessage.countDocuments(filter)]);
  res.json(paged(rows, total, p));
});
adminRouter.post('/messages/:id/handled', async (req, res) => {
  const m = await ContactMessage.findByIdAndUpdate(parse(objectId, req.params.id), { handled: true });
  if (!m) throw notFound('This message');
  await audit(req, 'admin.message', 'ContactMessage', m._id);
  res.json({ ok: true });
});
adminRouter.get('/audit', async (req, res) => {
  const p = paging(req);
  const [rows, total] = await Promise.all([AuditLog.find().sort({ createdAt: -1 }).skip(p.skip).limit(p.limit), AuditLog.countDocuments()]);
  res.json(paged(rows, total, p));
});
