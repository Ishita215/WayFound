import type { Request } from 'express';
import type { ReportStatus } from '../../../shared/taxonomy.ts';
import { config } from '../config.ts';
import { logger } from '../lib/logger.ts';
import { AuditLog, Contribution, Notification, Post, Report, Review, User, type Id } from '../models/index.ts';
import { sendMail } from './mail.ts';

type NoticeType = 'report' | 'community' | 'business' | 'system';

export async function notify(userId: Id, type: NoticeType, title: string, message: string, link?: string) {
  const user = await User.findById(userId).select('email emailVerified notificationSettings status');
  if (!user || user.status !== 'active') return;
  const settings = user.notificationSettings;
  if (type === 'report' && settings?.reports === false) return;
  if (type === 'community' && settings?.community === false) return;
  if (type === 'business' && settings?.business === false) return;
  await Notification.create({ userId, type, title, message, link });
  if (settings?.email && user.emailVerified && type !== 'community') {
    void sendMail(user.email, title, `${message}\n\n${link ? config.CLIENT_URL + link : config.CLIENT_URL}`).catch((err) => logger.error({ err }, 'mail'));
  }
}

export async function audit(req: Request, action: string, targetType: string, targetId: Id, detail?: unknown) {
  await AuditLog.create({ actorId: req.user!._id, actorName: req.user!.name, actorRole: req.user!.role, action, targetType, targetId, detail });
}

/** Points come only from outcomes a reviewer or another person decided, never from volume. */
export const POINTS = { report_verified: 10, report_resolved: 5, report_rejected: -3 } as const;

export async function awardContribution(userId: Id, kind: keyof typeof POINTS, refId: Id, locationId: Id, note: string) {
  await Contribution.updateOne({ userId, kind, refId }, { $setOnInsert: { points: POINTS[kind], locationId, note } }, { upsert: true });
  await refreshReputation(userId);
}
export async function withdrawContribution(userId: Id, kind: keyof typeof POINTS, refId: Id) {
  await Contribution.deleteOne({ userId, kind, refId });
  await refreshReputation(userId);
}

export async function contributionStats(userId: Id) {
  const confirmed = { submittedBy: userId, status: { $in: ['verified', 'action_required', 'resolved'] as ReportStatus[] } };
  const [reports, verifiedReports, rejectedReports, reviews, posts, places, postLikes, reviewLikes] = await Promise.all([
    Report.countDocuments({ submittedBy: userId }),
    Report.countDocuments(confirmed),
    Report.countDocuments({ submittedBy: userId, status: 'rejected' }),
    Review.countDocuments({ userId, hidden: false }),
    Post.countDocuments({ userId, hidden: false }),
    Report.distinct('locationId', confirmed),
    Post.aggregate([{ $match: { userId, hidden: false } }, { $group: { _id: null, n: { $sum: { $size: '$likes' } } } }]),
    Review.aggregate([{ $match: { userId, hidden: false } }, { $group: { _id: null, n: { $sum: { $size: '$helpful' } } } }]),
  ]);
  return { reports, verifiedReports, rejectedReports, reviews, posts, places: places.length, helpful: (postLikes[0]?.n ?? 0) + (reviewLikes[0]?.n ?? 0) };
}

export async function refreshReputation(userId: Id) {
  const [stats, sum, user] = await Promise.all([
    contributionStats(userId),
    Contribution.aggregate([{ $match: { userId } }, { $group: { _id: null, points: { $sum: '$points' } } }]),
    User.findById(userId),
  ]);
  if (!user) return;
  const reviewed = stats.verifiedReports + stats.rejectedReports;
  const earned: Record<string, boolean> = {
    first_contributor: stats.verifiedReports >= 1,
    accessibility_advocate: stats.verifiedReports >= 5,
    verified_reporter: stats.verifiedReports >= 3 && stats.verifiedReports / reviewed >= 0.8,
    community_champion: stats.helpful >= 20,
    city_explorer: stats.places >= 5,
  };
  const before = new Map(user.badges.map((b) => [b.key, b.earnedAt]));
  user.set('badges', Object.keys(earned).filter((k) => earned[k]).map((key) => ({ key, earnedAt: before.get(key) ?? new Date() })));
  user.reputation = Math.max(0, (sum[0]?.points ?? 0) + stats.helpful);
  await user.save();
}
