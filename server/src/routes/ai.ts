import { Router } from 'express';
import { z } from 'zod';
import { ask } from '../ai/assistant.ts';
import { analyseImage } from '../ai/vision.ts';
import { HttpError, parse } from '../lib/http.ts';
import { lat, lng, objectId } from '../lib/zod.ts';
import { requireUser } from '../middleware/auth.ts';
import { aiLimiter } from '../middleware/security.ts';
import { upload } from '../services/media.ts';

export const aiRouter = Router();
aiRouter.use(aiLimiter);

aiRouter.post('/assistant', async (req, res) => {
  const body = parse(z.object({
    message: z.string({ error: 'Ask a question.' }).trim().min(1, 'Ask a question.').max(1000, 'Please ask a shorter question.'),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(4000) })).max(12).default([]),
    shown: z.array(objectId).max(6).default([]), near: z.object({ lat, lng }).optional(), locationId: objectId.optional(),
  }), req.body);
  // A conversation has to open with the person.
  const history = body.history.slice(body.history.findIndex((t) => t.role === 'user') === -1 ? body.history.length : body.history.findIndex((t) => t.role === 'user'));
  res.json(await ask(body.message, history, body.shown, { user: req.user, near: body.near, locationId: body.locationId, places: new Map(), actions: [] }));
});

aiRouter.post('/analyze-image', requireUser, upload.single('image'), async (req, res) => {
  if (!req.file) throw new HttpError(422, 'Choose a photo first.', { image: 'Choose a photo first.' });
  res.json(await analyseImage(req.file.buffer));
});
