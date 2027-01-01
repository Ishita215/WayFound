import { Router } from 'express';
import { z } from 'zod';
import { CATEGORY_KEYS, FEATURES } from '../../../shared/taxonomy.ts';
import { HttpError, notFound, paged, paging, parse } from '../lib/http.ts';
import { jsonField, objectId, optionalText, text } from '../lib/zod.ts';
import { requireRole, requireUser, requireVerified } from '../middleware/auth.ts';
import { writeLimiter } from '../middleware/security.ts';
import { AuditLog, Business, Location, LocationView, Report, Review, User } from '../models/index.ts';
import { storeImages, upload } from '../services/media.ts';
import { applyDerived, setFeature, toCard } from '../services/places.ts';
import { audit, awardContribution, notify } from '../services/platform.ts';
import { safeUrl } from '../services/osm.ts';
import { refreshBarriers } from '../services/places.ts';
import { featureUpdate, placeFields } from './locations.ts';

/* ---------- Public directory ---------- */
export const businessesRouter = Router();
businessesRouter.get('/', async (req, res) => {
  const p = paging(req, 30, 12);
  const filter = { verificationStatus: 'approved' as const };
  const [rows, total] = await Promise.all([Business.find(filter).sort({ businessName: 1 }).skip(p.skip).limit(p.limit).populate('locationId'), Business.countDocuments(filter)]);
  res.json(paged(rows.filter((b) => b.locationId).map((b) => ({ id: String(b._id), name: b.businessName, category: b.businessCategory, place: toCard(b.locationId) })), total, p));
});
businessesRouter.get('/:id', async (req, res) => {
  const b = await Business.findOne({ _id: parse(objectId, req.params.id), verificationStatus: 'approved' }).populate('locationId');
  if (!b?.locationId) throw notFound('This business');
  const locationId = (b.locationId as any)._id;
  const [resolved, open, updates] = await Promise.all([
    Report.countDocuments({ locationId, status: 'resolved' }), Report.countDocuments({ locationId, status: { $in: ['verified', 'action_required'] } }),
    AuditLog.find({ targetId: locationId, action: 'business.accessibility' }).sort({ createdAt: -1 }).limit(8).select('detail createdAt'),
  ]);
  res.json({
    id: String(b._id), name: b.businessName, category: b.businessCategory, description: b.description, contact: b.contactInformation,
    statement: b.accessibilityInformation?.statement, approvedAt: b.decidedAt, place: toCard(b.locationId), resolved, open,
    updates: updates.map((u) => ({ at: u.get('createdAt'), changes: u.detail?.changes ?? [] })),
  });
});

/* ---------- Owner portal ---------- */
export const businessPortal = Router();
businessPortal.use(requireUser);

const claimBase = z.object({
  businessName: text(2, 160, 'Business name'), businessCategory: z.enum(CATEGORY_KEYS, { error: 'Choose a category.' }), description: optionalText(2000),
  contactEmail: z.preprocess((v) => v || undefined, z.email('Enter a valid email address.').max(254).optional()), contactPhone: optionalText(40), website: optionalText(300),
  evidence: text(20, 2000, 'Proof of your connection'), imageAlts: jsonField(z.array(z.string().max(200)).max(5)).optional(),
  locationId: z.preprocess((v) => v || undefined, objectId.optional()),
  newPlace: jsonField(placeFields.pick({ address: true, city: true, lat: true, lng: true })).optional(),
});

businessPortal.get('/mine', async (req, res) => {
  const rows = await Business.find({ ownerId: req.user!._id }).sort({ createdAt: -1 }).populate('locationId');
  res.json({ items: rows.map((b) => ({
    id: String(b._id), businessName: b.businessName, businessCategory: b.businessCategory, description: b.description, contactInformation: b.contactInformation,
    statement: b.accessibilityInformation?.statement ?? '', verificationStatus: b.verificationStatus, decisionNote: b.decisionNote, createdAt: b.get('createdAt'),
    place: b.locationId ? toCard(b.locationId) : null,
  })) });
});

businessPortal.post('/claims', requireVerified, writeLimiter, upload.array('images', 5), async (req, res) => {
  const body = parse(claimBase, req.body);
  if (!body.locationId && !body.newPlace) throw new HttpError(422, 'Choose your place, or add a new one.', { locationId: 'Choose your place, or add a new one.' });
  if (body.locationId) {
    if (!(await Location.exists({ _id: body.locationId, published: true }))) throw notFound('This place');
    if (await Business.exists({ locationId: body.locationId, verificationStatus: 'approved' })) throw new HttpError(409, 'Someone already manages this place. Contact us if that is wrong.');
    if (await Business.exists({ locationId: body.locationId, ownerId: req.user!._id, verificationStatus: 'pending' })) throw new HttpError(409, 'You already have a claim waiting for this place.');
  }
  const evidenceImages = await storeImages(req.files as Express.Multer.File[], body.imageAlts);
  let locationId: any = body.locationId;
  if (!locationId) {
    // Hidden until an administrator approves the claim.
    const { lat, lng, address, city } = body.newPlace!;
    const l = await Location.create({
      name: body.businessName, category: body.businessCategory, address, city, description: body.description, coordinates: { type: 'Point', coordinates: [lng, lat] },
      phone: body.contactPhone, website: safeUrl(body.website), source: 'business', submittedBy: req.user!._id, published: false,
    });
    locationId = l._id;
  }
  const b = await Business.create({
    ownerId: req.user!._id, locationId, businessName: body.businessName, businessCategory: body.businessCategory, description: body.description,
    contactInformation: { email: body.contactEmail, phone: body.contactPhone, website: safeUrl(body.website) }, evidence: body.evidence, evidenceImages,
  });
  if (req.user!.role === 'user') await User.updateOne({ _id: req.user!._id }, { role: 'business' });
  await audit(req, 'business.claim', 'Business', b._id, { businessName: b.businessName });
  res.status(201).json({ id: String(b._id) });
});

const owned = Router({ mergeParams: true });
businessPortal.use('/:businessId', requireRole('business', 'admin'), async (req, res, next) => {
  // Ownership is checked in the database for every request, whatever the interface shows.
  const b = await Business.findOne({ _id: parse(objectId, req.params.businessId), ownerId: req.user!._id });
  if (!b) throw notFound('This business');
  if (b.verificationStatus !== 'approved') throw new HttpError(403, 'An administrator still needs to approve this claim.', undefined, 'claim_not_approved');
  res.locals.business = b;
  next();
}, owned);

const days = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));

owned.get('/dashboard', async (_req, res) => {
  const b = res.locals.business;
  const l = (await Location.findById(b.locationId))!;
  const [views, open, resolved, reviews, activity] = await Promise.all([
    LocationView.aggregate([{ $match: { locationId: l._id } }, { $group: { _id: null, n: { $sum: '$count' } } }]),
    Report.countDocuments({ locationId: l._id, status: { $in: ['verified', 'action_required'] } }), Report.countDocuments({ locationId: l._id, status: 'resolved' }),
    Review.find({ locationId: l._id, hidden: false }).sort({ createdAt: -1 }).limit(3).select('rating reviewText accessibilityExperience createdAt'),
    AuditLog.find({ targetId: { $in: [l._id, b._id] } }).sort({ createdAt: -1 }).limit(6).select('action actorName actorRole createdAt detail'),
  ]);
  const known = l.accessibilityFeatures.filter((f) => f.status !== 'unknown').length;
  res.json({
    place: toCard(l), views: views[0]?.n ?? 0, open, resolved, reviews, activity, known, totalFeatures: FEATURES.length,
    completeness: Math.round((known / FEATURES.length) * 100), verificationRequestedAt: l.verificationStatus === 'pending' ? l.verificationRequestedAt : null,
  });
});

owned.put('/profile', async (req, res) => {
  const body = parse(z.object({
    businessName: text(2, 160, 'Business name'), description: optionalText(2000), statement: optionalText(2000), openingHours: optionalText(300),
    contactInformation: z.object({ email: z.union([z.literal(''), z.email('Enter a valid email address.')]).optional(), phone: optionalText(40), website: optionalText(300) }),
  }), req.body);
  const b = res.locals.business;
  const website = safeUrl(body.contactInformation.website);
  if (body.contactInformation.website && !website) throw new HttpError(422, 'Enter a valid web address.', { 'contactInformation.website': 'Enter a valid web address.' });
  b.set({ businessName: body.businessName, description: body.description, contactInformation: { ...body.contactInformation, website }, 'accessibilityInformation.statement': body.statement });
  await b.save();
  await Location.updateOne({ _id: b.locationId }, { description: body.description, openingHours: body.openingHours, phone: body.contactInformation.phone, website, lastUpdated: new Date() });
  await audit(req, 'business.profile', 'Business', b._id);
  res.json({ ok: true });
});

owned.get('/accessibility', async (_req, res) => {
  const l = (await Location.findById(res.locals.business.locationId))!;
  const history = await AuditLog.find({ targetId: l._id, action: { $in: ['business.accessibility', 'admin.location', 'admin.verify', 'business.photo'] } }).sort({ createdAt: -1 }).limit(20).select('action actorName createdAt detail');
  res.json({ place: toCard(l), photographs: l.photographs, history, verificationRequestedAt: l.verificationRequestedAt });
});

owned.put('/accessibility', async (req, res) => {
  const body = parse(z.object({ features: z.array(featureUpdate).max(FEATURES.length) }), req.body);
  const l = (await Location.findById(res.locals.business.locationId))!;
  const changes: any[] = [];
  for (const f of body.features) {
    const old = l.accessibilityFeatures.find((x) => x.key === f.key);
    if ((old?.status ?? 'unknown') === f.status && (old?.note ?? '') === (f.note ?? '')) continue;
    changes.push({ key: f.key, from: old?.status ?? 'unknown', to: f.status, fromSource: old?.source });
    setFeature(l, f.key, f.status, 'business', f.note);
  }
  if (!changes.length) return void res.json({ place: toCard(l), changes });
  // A reviewer checked the old values, so the verified status cannot carry over to new ones.
  const needsReview = l.verificationStatus === 'verified';
  if (needsReview) l.set({ verificationStatus: 'pending', verificationRequestedAt: new Date() });
  l.lastUpdated = new Date();
  applyDerived(l);
  await l.save();
  await audit(req, 'business.accessibility', 'Location', l._id, { changes });
  res.json({ place: toCard(l), changes, needsReview });
});

owned.post('/photos', writeLimiter, upload.array('images', 5), async (req, res) => {
  const { imageAlts } = parse(z.object({ imageAlts: jsonField(z.array(z.string().trim().min(3, 'Describe each photo.').max(200)).max(5)) }), req.body);
  const files = req.files as Express.Multer.File[];
  if (!files?.length) throw new HttpError(422, 'Choose at least one photo.', { images: 'Choose at least one photo.' });
  if (imageAlts.length !== files.length) throw new HttpError(422, 'Describe each photo.', { images: 'Describe each photo.' });
  const l = (await Location.findById(res.locals.business.locationId))!;
  if (l.photographs.length + files.length > 30) throw new HttpError(422, 'A place can have up to 30 photos.');
  for (const i of await storeImages(files, imageAlts)) l.photographs.push({ ...i, uploadedBy: req.user!._id });
  l.lastUpdated = new Date();
  await l.save();
  await audit(req, 'business.photo', 'Location', l._id, { added: files.length });
  res.status(201).json({ photographs: l.photographs });
});
owned.delete('/photos/:photoId', async (req, res) => {
  await Location.updateOne({ _id: res.locals.business.locationId }, { $pull: { photographs: { _id: parse(objectId, req.params.photoId), uploadedBy: req.user!._id } } });
  res.json({ ok: true });
});

owned.post('/request-verification', async (req, res) => {
  const l = (await Location.findById(res.locals.business.locationId))!;
  if (l.verificationStatus === 'pending') throw new HttpError(409, 'A verification is already waiting for a reviewer.');
  if (!l.accessibilityFeatures.some((f) => f.status !== 'unknown')) throw new HttpError(422, 'Add some accessibility details first, so there is something to check.');
  l.set({ verificationStatus: 'pending', verificationRequestedAt: new Date() });
  applyDerived(l);
  await l.save();
  await audit(req, 'business.request_verification', 'Location', l._id);
  res.json({ ok: true });
});

owned.get('/reports', async (req, res) => {
  const p = paging(req);
  // Unreviewed reports stay private to moderators, so a business cannot pressure a reporter. Reporters are never named.
  const filter: any = { locationId: res.locals.business.locationId, status: { $in: ['verified', 'action_required', 'resolved'] } };
  if (req.query.status === 'open') filter.status = { $in: ['verified', 'action_required'] };
  if (req.query.status === 'resolved') filter.status = 'resolved';
  const [rows, total] = await Promise.all([Report.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit), Report.countDocuments(filter)]);
  res.json(paged(rows.map((r) => ({
    id: String(r._id), category: r.category, description: r.description, severity: r.severity, impact: r.impact, status: r.status, images: r.images, observedAt: r.observedAt,
    history: r.statusHistory.map((h) => ({ status: h.status, note: h.note, byRole: h.byRole, at: h.at })), businessResponse: r.businessResponse?.message ? r.businessResponse : null,
  })), total, p));
});
owned.post('/reports/:reportId/respond', writeLimiter, async (req, res) => {
  const body = parse(z.object({ message: text(10, 1000, 'Your response'), resolved: z.boolean().default(false) }), req.body);
  const b = res.locals.business;
  const r = await Report.findOne({ _id: parse(objectId, req.params.reportId), locationId: b.locationId, status: { $in: ['verified', 'action_required'] } });
  if (!r) throw notFound('This open report');
  r.set('businessResponse', { message: body.message, at: new Date(), by: req.user!._id });
  if (body.resolved) {
    r.status = 'resolved';
    r.statusHistory.push({ status: 'resolved', note: body.message, byRole: 'business', by: req.user!._id } as any);
  }
  await r.save();
  if (body.resolved) {
    await refreshBarriers(b.locationId);
    await awardContribution(r.submittedBy, 'report_resolved', r._id, r.locationId, `Barrier fixed at ${b.businessName}`);
  }
  await audit(req, body.resolved ? 'business.resolve_report' : 'business.respond_report', 'AccessibilityReport', r._id);
  await notify(r.submittedBy, 'report', body.resolved ? 'A barrier you reported was marked as fixed' : `${b.businessName} replied to your report`, body.message, `/dashboard/my-reports?report=${r._id}`);
  res.json({ ok: true });
});

owned.get('/analytics', async (_req, res) => {
  const locationId = res.locals.business.locationId;
  const range = days(30);
  const [views, byStatus, byCategory, ratings] = await Promise.all([
    LocationView.find({ locationId, day: { $gte: range[0] } }).lean(),
    Report.aggregate([{ $match: { locationId, status: { $in: ['verified', 'action_required', 'resolved'] } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Report.aggregate([{ $match: { locationId, status: { $in: ['verified', 'action_required', 'resolved'] } } }, { $group: { _id: '$category', n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    Review.aggregate([{ $match: { locationId, hidden: false } }, { $group: { _id: '$rating', n: { $sum: 1 } } }]),
  ]);
  const v = new Map(views.map((x) => [x.day, x.count]));
  res.json({
    views: range.map((day) => ({ day, count: v.get(day) ?? 0 })), reportsByStatus: byStatus.map((x) => ({ key: x._id, count: x.n })),
    reportsByCategory: byCategory.map((x) => ({ key: x._id, count: x.n })), ratings: [5, 4, 3, 2, 1].map((n) => ({ rating: n, count: ratings.find((r) => r._id === n)?.n ?? 0 })),
  });
});
