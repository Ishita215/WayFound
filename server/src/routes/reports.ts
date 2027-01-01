import { Router } from 'express';
import { z } from 'zod';
import { IMPACTS, REPORT_CATEGORY_KEYS, SEVERITIES } from '../../../shared/taxonomy.ts';
import { triageInBackground } from '../ai/triage.ts';
import { HttpError, notFound, parse } from '../lib/http.ts';
import { jsonField, objectId, text } from '../lib/zod.ts';
import { requireUser, requireVerified } from '../middleware/auth.ts';
import { writeLimiter } from '../middleware/security.ts';
import { Location, Report } from '../models/index.ts';
import { storeImages, upload } from '../services/media.ts';
import { notify } from '../services/platform.ts';
import { myReport } from './me.ts';

export const reportsRouter = Router();

const schema = z.object({
  locationId: objectId, category: z.enum(REPORT_CATEGORY_KEYS, { error: 'Choose what kind of barrier this is.' }),
  description: text(20, 2000, 'Description'),
  observedAt: z.coerce.date({ error: 'Enter the date you saw this.' }).refine((d) => d.getTime() <= Date.now() + 86_400_000, 'The date cannot be in the future.').refine((d) => d.getTime() > Date.now() - 5 * 365 * 86_400_000, 'Choose a date within the last five years.'),
  severity: z.enum(SEVERITIES, { error: 'Choose how serious this is.' }),
  impact: jsonField(z.array(z.enum(IMPACTS)).min(1, 'Choose at least one group.').max(IMPACTS.length)),
  imageAlts: jsonField(z.array(z.string().max(200)).max(5)).optional(),
});

/** Lets the form warn about reports that already cover the same barrier. */
reportsRouter.get('/similar', requireUser, async (req, res) => {
  const q = parse(z.object({ locationId: objectId, category: z.enum(REPORT_CATEGORY_KEYS) }), req.query);
  const rows = await Report.find({ ...q, status: { $nin: ['resolved', 'rejected'] } }).sort({ createdAt: -1 }).limit(3).select('status createdAt');
  res.json({ items: rows.map((r) => ({ id: String(r._id), status: r.status, createdAt: r.get('createdAt') })) });
});

reportsRouter.post('/', requireVerified, writeLimiter, upload.array('images', 5), async (req, res) => {
  const body = parse(schema, req.body);
  const place = await Location.findOne({ _id: body.locationId, published: true });
  if (!place) throw notFound('This place');
  const images = await storeImages(req.files as Express.Multer.File[], body.imageAlts);
  const report = await Report.create({
    ...body, images, submittedBy: req.user!._id, status: 'submitted',
    statusHistory: [{ status: 'submitted', byRole: 'reporter', by: req.user!._id }],
  });
  await notify(req.user!._id, 'report', 'We received your report', `Your report about ${place.name} is waiting for a reviewer.`, `/dashboard/my-reports?report=${report._id}`);
  triageInBackground(report._id);
  res.status(201).json({ id: String(report._id), status: report.status });
});

reportsRouter.get('/:id', requireUser, async (req, res) => {
  const r = await Report.findOne({ _id: parse(objectId, req.params.id), submittedBy: req.user!._id }).populate('locationId', 'name');
  if (!r) throw notFound('This report');
  res.json(myReport(r));
});

reportsRouter.delete('/:id', requireUser, async (req, res) => {
  const r = await Report.findOne({ _id: parse(objectId, req.params.id), submittedBy: req.user!._id });
  if (!r) throw notFound('This report');
  if (r.status !== 'submitted') throw new HttpError(409, 'A reviewer has already started on this report, so it can no longer be withdrawn.');
  await r.deleteOne();
  res.json({ ok: true });
});
