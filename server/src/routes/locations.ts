import { Router } from 'express';
import { z } from 'zod';
import { CATEGORY_KEYS, FEATURE_KEYS, type ReportStatus } from '../../../shared/taxonomy.ts';
import { HttpError, notFound, paged, paging, parse } from '../lib/http.ts';
import { jsonField, lat, lng, objectId, optionalText, text } from '../lib/zod.ts';
import { requireVerified } from '../middleware/auth.ts';
import { areaLimiter, writeLimiter } from '../middleware/security.ts';
import { Business, Location, LocationView, Report, Review } from '../models/index.ts';
import { storeImages, upload } from '../services/media.ts';
import { loadArea } from '../services/osm.ts';
import { recommend, refreshRating, searchPlaces, searchSchema, toCard } from '../services/places.ts';
import { refreshReputation } from '../services/platform.ts';

export const locationsRouter = Router();
export const PUBLIC_REPORT: ReportStatus[] = ['verified', 'action_required', 'resolved'];

locationsRouter.get('/', async (req, res) => void res.json(await searchPlaces(parse(searchSchema, req.query))));

/** Small payload for map markers. */
locationsRouter.get('/markers', async (req, res) => {
  const r = await searchPlaces({ ...parse(searchSchema.omit({ limit: true, page: true }), req.query), limit: 20_000, sort: 'information' }, true);
  res.json({ total: r.total, items: r.items.map(({ id, name, category, address, city, lat, lng, markerStatus, isDemo }) => ({ id, name, category, address, city, lat, lng, markerStatus, isDemo })) });
});

locationsRouter.get('/recommended', async (req, res) => {
  const u = req.user;
  const l = u?.locationPreferences;
  const near = l?.lat != null && l.lng != null ? { lat: l.lat, lng: l.lng, radiusKm: l.radiusKm ?? 10 } : undefined;
  res.json({ items: u ? await recommend(u.accessibilityPreferences?.requirements ?? [], near, 12) : [] });
});

/** Loads one missing part of an area. The website calls it until everything is there. */
locationsRouter.post('/load-area', areaLimiter, async (req, res) => {
  const body = parse(z.object({ bbox: z.tuple([lng, lat, lng, lat]), lat: lat.optional(), lng: lng.optional() }), req.body);
  const { bbox } = body;
  if (bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) throw new HttpError(422, 'That map area is not valid.');
  res.json(await loadArea(bbox, body.lat !== undefined && body.lng !== undefined ? { lat: body.lat, lng: body.lng } : undefined));
});

locationsRouter.get('/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const l = await Location.findOne({ _id: id, published: true });
  if (!l) throw notFound('This place');
  const day = new Date().toISOString().slice(0, 10);
  const [business, reports, pendingReports] = await Promise.all([
    Business.findOne({ locationId: id, verificationStatus: 'approved' }).select('businessName accessibilityInformation'),
    Report.find({ locationId: id, status: { $in: PUBLIC_REPORT } }).sort({ createdAt: -1 }).limit(10),
    Report.countDocuments({ locationId: id, status: { $in: ['submitted', 'under_review'] } }),
    LocationView.updateOne({ locationId: id, day }, { $inc: { count: 1 } }, { upsert: true }),
  ]);
  res.json({
    ...toCard(l),
    description: l.description, openingHours: l.openingHours, phone: l.phone, website: l.website, osmId: l.osmId, osmTimestamp: l.osmTimestamp,
    photographs: l.photographs.map((p) => ({ url: p.url, alt: p.alt, createdAt: p.createdAt })),
    nextReviewAt: l.nextReviewAt ?? null,
    verificationHistory: l.verificationHistory.map((v) => ({ date: v.date, reviewer: v.reviewerName, evidence: v.evidence, outcome: v.outcome, nextReviewAt: v.nextReviewAt })).reverse(),
    business: business ? { id: String(business._id), name: business.businessName, statement: business.accessibilityInformation?.statement } : null,
    reports: reports.map((r) => ({
      id: String(r._id), category: r.category, description: r.description, severity: r.severity, impact: r.impact, status: r.status, images: r.images,
      observedAt: r.observedAt, isDemo: r.isDemo, businessResponse: r.businessResponse?.message ? { message: r.businessResponse.message, at: r.businessResponse.at } : null,
    })),
    pendingReports,
  });
});

/* ---------- Reviews ---------- */
locationsRouter.get('/:id/reviews', async (req, res) => {
  const p = paging(req, 50, 10);
  const filter = { locationId: parse(objectId, req.params.id), hidden: false };
  const sort: any = req.query.sort === 'rating' ? { rating: -1 } : { createdAt: -1 };
  const [rows, total] = await Promise.all([Review.find(filter).sort(sort).skip(p.skip).limit(p.limit).populate<{ userId: any }>('userId', 'name profileImage'), Review.countDocuments(filter)]);
  res.json(paged(rows.map((r) => ({
    id: String(r._id), author: r.userId ? { name: r.userId.name, image: r.userId.profileImage ?? null } : { name: 'Former member', image: null },
    rating: r.rating, reviewText: r.reviewText, accessibilityExperience: r.accessibilityExperience, images: r.images,
    helpful: r.helpful.length, markedHelpful: req.user ? r.helpful.some((x) => x.equals(req.user!._id)) : false,
    mine: req.user ? req.user._id.equals(r.userId?._id) : false, isDemo: r.isDemo, createdAt: r.get('createdAt'),
  })), total, p));
});

const reviewSchema = z.object({
  rating: z.coerce.number({ error: 'Choose a rating.' }).int().min(1, 'Choose a rating.').max(5),
  reviewText: text(10, 2000, 'Your review'), accessibilityExperience: optionalText(1000),
  imageAlts: jsonField(z.array(z.string().max(200)).max(5)).optional(),
});
locationsRouter.post('/:id/reviews', requireVerified, writeLimiter, upload.array('images', 5), async (req, res) => {
  const locationId = parse(objectId, req.params.id);
  const body = parse(reviewSchema, req.body);
  if (!(await Location.exists({ _id: locationId, published: true }))) throw notFound('This place');
  if (await Business.exists({ locationId, ownerId: req.user!._id })) throw new HttpError(403, 'You cannot review a place you manage.');
  if (await Review.exists({ locationId, userId: req.user!._id })) throw new HttpError(409, 'You have already reviewed this place. Delete your earlier review to write a new one.');
  const images = await storeImages(req.files as Express.Multer.File[], body.imageAlts);
  const review = await Review.create({ ...body, images, locationId, userId: req.user!._id });
  await refreshRating(review.locationId);
  res.status(201).json({ id: String(review._id) });
});
locationsRouter.delete('/:id/reviews/:reviewId', requireVerified, async (req, res) => {
  const r = await Review.findOneAndDelete({ _id: parse(objectId, req.params.reviewId), userId: req.user!._id });
  if (!r) throw notFound('Your review');
  await refreshRating(r.locationId);
  res.json({ ok: true });
});
locationsRouter.post('/:id/reviews/:reviewId/helpful', requireVerified, async (req, res) => {
  const r = await Review.findOne({ _id: parse(objectId, req.params.reviewId), hidden: false });
  if (!r) throw notFound('This review');
  if (r.userId.equals(req.user!._id)) throw new HttpError(403, 'You cannot mark your own review as helpful.');
  const had = r.helpful.some((x) => x.equals(req.user!._id));
  await Review.updateOne({ _id: r._id }, had ? { $pull: { helpful: req.user!._id } } : { $addToSet: { helpful: req.user!._id } });
  await refreshReputation(r.userId);
  res.json({ helpful: r.helpful.length + (had ? -1 : 1), markedHelpful: !had });
});

export const placeFields = z.object({
  name: text(2, 160, 'Name'), category: z.enum(CATEGORY_KEYS, { error: 'Choose a category.' }), address: text(3, 300, 'Address'), city: text(1, 80, 'City'),
  lat: z.coerce.number({ error: 'Set the position on the map.' }).min(-90).max(90), lng: z.coerce.number({ error: 'Set the position on the map.' }).min(-180).max(180),
  description: optionalText(2000), openingHours: optionalText(300), phone: optionalText(40), website: optionalText(300),
});
export const featureUpdate = z.object({ key: z.enum(FEATURE_KEYS), status: z.enum(['available', 'not_available', 'unknown']), note: optionalText(300) });

