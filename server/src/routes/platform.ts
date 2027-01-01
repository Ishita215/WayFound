import { Router } from 'express';
import { z } from 'zod';
import { aiStatus } from '../ai/provider.ts';
import { cloudinaryEnabled, config, googleEnabled } from '../config.ts';
import { parse } from '../lib/http.ts';
import { email, lat, lng, text } from '../lib/zod.ts';
import { areaLimiter, mailLimiter, osmLimiter } from '../middleware/security.ts';
import { ContactMessage, Location, Post, Report, Review } from '../models/index.ts';
import { geocode, route } from '../services/geo.ts';
import { understand } from '../services/understand.ts';
import { mailConfigured } from '../services/mail.ts';

export const platformRouter = Router();

platformRouter.get('/config', (_req, res) => void res.json({
  google: googleEnabled, email: mailConfigured, ai: aiStatus(), wheelchairRouting: Boolean(config.OPENROUTESERVICE_API_KEY), cloudMedia: cloudinaryEnabled,
  defaultCenter: { city: config.DEFAULT_CITY, lat: config.DEFAULT_LAT, lng: config.DEFAULT_LNG },
}));

/** Demo records are never counted. */
platformRouter.get('/stats', async (_req, res) => {
  const real = { isDemo: false };
  const [locations, reports, reviews, posts, verified, confirmed] = await Promise.all([
    Location.countDocuments({ published: true, ...real }), Report.countDocuments(real), Review.countDocuments({ hidden: false, ...real }), Post.countDocuments({ hidden: false, ...real }),
    Location.countDocuments({ verificationStatus: 'verified', published: true, ...real }), Report.countDocuments({ status: { $in: ['verified', 'action_required', 'resolved'] }, ...real }),
  ]);
  res.json({ locations, contributions: reports + reviews + posts, reports, verified, confirmed });
});

platformRouter.get('/geo/search', osmLimiter, async (req, res) => {
  const { q } = parse(z.object({ q: z.string().trim().min(2, 'Type at least two characters.').max(120) }), req.query);
  res.json({ items: await geocode(q) });
});
/** Turns what someone typed into an area, a type of place and the remaining words. */
platformRouter.get('/geo/understand', areaLimiter, async (req, res) => {
  const { q } = parse(z.object({ q: z.string().trim().min(1).max(120) }), req.query);
  res.json(await understand(q));
});
platformRouter.get('/geo/route', osmLimiter, async (req, res) => {
  const q = parse(z.object({ fromLat: lat, fromLng: lng, toLat: lat, toLng: lng }), req.query);
  res.json(await route({ lat: q.fromLat, lng: q.fromLng }, { lat: q.toLat, lng: q.toLng }));
});

platformRouter.post('/contact', mailLimiter, async (req, res) => {
  const body = parse(z.object({ name: text(2, 80, 'Name'), email, topic: z.enum(['general', 'support', 'business', 'accessibility', 'privacy'], { error: 'Choose a topic.' }), message: text(10, 4000, 'Message') }), req.body);
  await ContactMessage.create(body);
  res.status(201).json({ ok: true });
});
