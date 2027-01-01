import { Router } from 'express';
import { z } from 'zod';
import { POST_CATEGORY_KEYS } from '../../../shared/taxonomy.ts';
import { HttpError, escapeRegex, notFound, paged, paging, parse } from '../lib/http.ts';
import { jsonField, objectId, text } from '../lib/zod.ts';
import { requireUser, requireVerified } from '../middleware/auth.ts';
import { writeLimiter } from '../middleware/security.ts';
import { Comment, Flag, Location, Post, Review, User } from '../models/index.ts';
import { storeImages, upload } from '../services/media.ts';
import { notify, refreshReputation } from '../services/platform.ts';

export const communityRouter = Router();

const author = (u: any) => (u ? { name: u.name, image: u.profileImage ?? null, badges: u.profile?.showContributions === false ? [] : (u.badges ?? []).map((b: any) => b.key) } : { name: 'Former member', image: null, badges: [] });
const AUTHOR = 'name profileImage badges profile.showContributions';
const shape = (p: any, userId?: any) => ({
  id: String(p._id), title: p.title, content: p.content, category: p.category, images: p.images, author: author(p.userId),
  location: p.locationId ? { id: String(p.locationId._id), name: p.locationId.name } : null,
  likes: p.likes.length, liked: userId ? p.likes.some((x: any) => x.equals(userId)) : false, comments: p.commentCount,
  mine: userId ? userId.equals(p.userId?._id) : false, isDemo: p.isDemo, createdAt: p.createdAt,
});

communityRouter.get('/', async (req, res) => {
  const p = paging(req, 30, 10);
  const q = parse(z.object({
    category: z.enum(POST_CATEGORY_KEYS).optional().catch(undefined), q: z.string().trim().max(100).optional(),
    sort: z.enum(['recent', 'helpful']).default('recent').catch('recent'), locationId: objectId.optional(),
  }), req.query);
  const filter: any = { hidden: false };
  if (q.category) filter.category = q.category;
  if (q.locationId) filter.locationId = q.locationId;
  if (q.q) { const rx = new RegExp(escapeRegex(q.q), 'i'); filter.$or = [{ title: rx }, { content: rx }]; }
  const total = await Post.countDocuments(filter);
  let ids: any[];
  if (q.sort === 'helpful') {
    // aggregate() does not cast, so convert the one id filter by matching through find first.
    const found = await Post.find(filter).select('likes createdAt').lean();
    ids = found.sort((a: any, b: any) => b.likes.length - a.likes.length || b.createdAt - a.createdAt).slice(p.skip, p.skip + p.limit).map((x) => x._id);
  } else ids = (await Post.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).select('_id').lean()).map((x) => x._id);
  const rows = await Post.find({ _id: { $in: ids } }).populate('userId', AUTHOR).populate('locationId', 'name');
  const by = new Map(rows.map((r) => [String(r._id), r]));
  res.json(paged(ids.map((id) => shape(by.get(String(id)), req.user?._id)), total, p));
});

communityRouter.post('/', requireVerified, writeLimiter, upload.array('images', 5), async (req, res) => {
  const body = parse(z.object({
    title: text(5, 140, 'Title'), content: text(10, 5000, 'Your post'), category: z.enum(POST_CATEGORY_KEYS, { error: 'Choose a category.' }),
    locationId: z.preprocess((v) => v || undefined, objectId.optional()), imageAlts: jsonField(z.array(z.string().max(200)).max(5)).optional(),
  }), req.body);
  if (body.locationId && !(await Location.exists({ _id: body.locationId, published: true }))) throw notFound('That place');
  const post = await Post.create({ ...body, userId: req.user!._id, images: await storeImages(req.files as Express.Multer.File[], body.imageAlts) });
  res.status(201).json({ id: String(post._id) });
});

communityRouter.get('/:id', async (req, res) => {
  const post = await Post.findOne({ _id: parse(objectId, req.params.id), hidden: false }).populate('userId', AUTHOR).populate('locationId', 'name');
  if (!post) throw notFound('This post');
  const comments = await Comment.find({ postId: post._id, hidden: false }).sort({ createdAt: 1 }).limit(200).populate('userId', AUTHOR);
  res.json({
    ...shape(post, req.user?._id),
    thread: comments.map((c: any) => ({ id: String(c._id), author: author(c.userId), content: c.content, createdAt: c.createdAt, mine: req.user ? req.user._id.equals(c.userId?._id) : false })),
  });
});
communityRouter.delete('/:id', requireUser, async (req, res) => {
  const post = await Post.findOneAndDelete({ _id: parse(objectId, req.params.id), userId: req.user!._id });
  if (!post) throw notFound('Your post');
  await Promise.all([Comment.deleteMany({ postId: post._id }), User.updateMany({ savedPosts: post._id }, { $pull: { savedPosts: post._id } })]);
  res.json({ ok: true });
});
communityRouter.post('/:id/like', requireVerified, async (req, res) => {
  const post = await Post.findOne({ _id: parse(objectId, req.params.id), hidden: false });
  if (!post) throw notFound('This post');
  if (post.userId.equals(req.user!._id)) throw new HttpError(403, 'You cannot mark your own post as helpful.');
  const had = post.likes.some((x) => x.equals(req.user!._id));
  await Post.updateOne({ _id: post._id }, had ? { $pull: { likes: req.user!._id } } : { $addToSet: { likes: req.user!._id } });
  await refreshReputation(post.userId);
  res.json({ likes: post.likes.length + (had ? -1 : 1), liked: !had });
});
communityRouter.post('/:id/comments', requireVerified, writeLimiter, async (req, res) => {
  const { content } = parse(z.object({ content: text(2, 1000, 'Your comment') }), req.body);
  const post = await Post.findOne({ _id: parse(objectId, req.params.id), hidden: false });
  if (!post) throw notFound('This post');
  const c = await Comment.create({ postId: post._id, userId: req.user!._id, content });
  await Post.updateOne({ _id: post._id }, { $inc: { commentCount: 1 } });
  if (!post.userId.equals(req.user!._id)) await notify(post.userId, 'community', 'New comment on your post', `${req.user!.name} commented on "${post.title}".`, `/community/${post._id}`);
  res.status(201).json({ id: String(c._id) });
});
communityRouter.delete('/:id/comments/:commentId', requireUser, async (req, res) => {
  const c = await Comment.findOneAndDelete({ _id: parse(objectId, req.params.commentId), postId: parse(objectId, req.params.id), userId: req.user!._id });
  if (!c) throw notFound('Your comment');
  await Post.updateOne({ _id: c.postId }, { $inc: { commentCount: -1 } });
  res.json({ ok: true });
});

export const flagsRouter = Router();
flagsRouter.post('/', requireUser, writeLimiter, async (req, res) => {
  const body = parse(z.object({ targetType: z.enum(['post', 'comment', 'review']), targetId: objectId, reason: text(5, 500, 'Reason') }), req.body);
  const model: any = { post: Post, comment: Comment, review: Review }[body.targetType];
  if (!(await model.exists({ _id: body.targetId }))) throw notFound('That content');
  if (await Flag.exists({ reporterId: req.user!._id, targetId: body.targetId })) throw new HttpError(409, 'You have already reported this. A moderator will look at it.');
  await Flag.create({ ...body, reporterId: req.user!._id });
  res.status(201).json({ ok: true });
});
