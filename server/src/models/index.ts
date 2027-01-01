import mongoose, { Schema, type HydratedDocument, type InferSchemaType, type Types } from 'mongoose';
import {
  CATEGORY_KEYS, FEATURE_KEYS, FEATURE_SOURCES, FEATURE_STATUSES, IMPACTS, MARKER_STATUSES, POST_CATEGORY_KEYS,
  REPORT_CATEGORY_KEYS, REPORT_STATUSES, SEVERITIES,
} from '../../../shared/taxonomy.ts';

import { open, seal } from '../lib/vault.ts';
import { wordsOf } from '../lib/words.ts';

const ref = (name: string, required = false) => ({ type: Schema.Types.ObjectId, ref: name, required });
const image = new Schema({ url: { type: String, required: true }, alt: { type: String, default: '' } }, { _id: false });

/** Every private detail is encrypted in the database and readable only through the model. Checked by zod, never queried. */
export const SEALED_PATHS: string[] = [];
const sealed = <T>(path: string, type: T) => {
  SEALED_PATHS.push(path);
  return {
    type: String, set: (v: unknown) => (v == null ? undefined : seal(v, path)),
    get: (v: string | null | undefined) => (v == null ? (Array.isArray(type) ? [] : undefined) : open(v, path)),
  } as unknown as { type: T };
};

/* ---------- Users and sessions ---------- */
const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, lowercase: true, trim: true, unique: true },
  passwordHash: { type: String, select: false },
  googleId: { type: String, select: false },
  role: { type: String, enum: ['user', 'business', 'admin'], default: 'user', index: true },
  status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
  statusReason: String,
  emailVerified: { type: Boolean, default: false },
  profileImage: String,
  profile: {
    dateOfBirth: sealed('profile.dateOfBirth', String), gender: sealed('profile.gender', String), pronouns: sealed('profile.pronouns', String), bio: sealed('profile.bio', String),
    phone: sealed('profile.phone', String), city: sealed('profile.city', String), country: sealed('profile.country', String), languages: sealed('profile.languages', [String]),
    preferredContact: { type: String, enum: ['email', 'phone', 'text'], default: 'email' },
    mobilityAids: sealed('profile.mobilityAids', [String]),
    emergencyContact: { name: sealed('profile.emergencyContact.name', String), relationship: sealed('profile.emergencyContact.relationship', String), phone: sealed('profile.emergencyContact.phone', String) },
    showContributions: { type: Boolean, default: true },
  },
  // Private. Never returned for anyone but the owner.
  accessibilityPreferences: {
    requirements: sealed('accessibilityPreferences.requirements', [String]), disabilities: sealed('accessibilityPreferences.disabilities', [String]),
    ownWords: sealed('accessibilityPreferences.ownWords', String), helpNotes: sealed('accessibilityPreferences.helpNotes', String),
    shareWithAssistant: { type: Boolean, default: false },
    display: {
      textSize: { type: String, enum: ['default', 'large', 'larger'], default: 'default' },
      highContrast: { type: Boolean, default: false },
      reducedMotion: { type: Boolean, default: false },
      underlineLinks: { type: Boolean, default: false },
      strongFocus: { type: Boolean, default: false },
    },
  },
  locationPreferences: { city: sealed('locationPreferences.city', String), lat: sealed('locationPreferences.lat', Number), lng: sealed('locationPreferences.lng', Number), radiusKm: { type: Number, default: 10 } },
  notificationSettings: {
    email: { type: Boolean, default: true },
    reports: { type: Boolean, default: true },
    community: { type: Boolean, default: true },
    business: { type: Boolean, default: true },
  },
  savedLocations: [ref('Location')],
  savedPosts: [ref('CommunityPost')],
  onboardingCompleted: { type: Boolean, default: false },
  reputation: { type: Number, default: 0 },
  badges: [{ _id: false, key: String, earnedAt: Date }],
  isDemo: { type: Boolean, default: false },
  lastSeenAt: Date,
}, { timestamps: true });
userSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });

const sessionSchema = new Schema({
  userId: ref('User', true), tokenHash: { type: String, required: true, unique: true },
  userAgent: String, lastUsedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: true });
sessionSchema.index({ userId: 1 });

const tokenSchema = new Schema({
  userId: ref('User', true), kind: { type: String, enum: ['verify_email', 'reset_password'], required: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: true });

const loginAttemptSchema = new Schema({
  key: { type: String, required: true, unique: true }, count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
});

/* ---------- Places ---------- */
const featureSchema = new Schema({
  key: { type: String, enum: FEATURE_KEYS, required: true },
  status: { type: String, enum: FEATURE_STATUSES, required: true },
  source: { type: String, enum: FEATURE_SOURCES, required: true },
  note: { type: String, maxlength: 300 },
  updatedAt: { type: Date, default: Date.now },
}, { _id: false });

export const BOX_INDEX = 'box';
const locationSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, maxlength: 2000 },
  category: { type: String, enum: CATEGORY_KEYS, required: true, index: true },
  address: { type: String, default: '' },
  city: { type: String, default: '', index: true },
  coordinates: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: {
      type: [Number], required: true,
      validate: (v: number[]) => v.length === 2 && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90,
    },
  },
  openingHours: String, phone: String, website: String,
  photographs: [{ url: String, alt: String, uploadedBy: ref('User'), createdAt: { type: Date, default: Date.now } }],
  accessibilityFeatures: [featureSchema],
  accessibilityLimitations: [{ text: { type: String, maxlength: 300 }, source: { type: String, enum: FEATURE_SOURCES }, date: { type: Date, default: Date.now } }],
  verificationStatus: { type: String, enum: ['unverified', 'pending', 'verified'], default: 'unverified', index: true },
  verificationRequestedAt: Date,
  verifiedAt: Date,
  nextReviewAt: Date,
  verificationHistory: [{
    reviewer: ref('User'), reviewerName: String, date: { type: Date, default: Date.now },
    evidence: String, outcome: { type: String, enum: ['verified', 'needs_information', 'rejected'] }, nextReviewAt: Date,
  }],
  markerStatus: { type: String, enum: MARKER_STATUSES, default: 'unknown', index: true },
  score: { type: Number, default: null },
  /** How many facilities have a known answer. Kept here so lists can be sorted by it quickly. */
  known: { type: Number, default: 0 },
  /** Simplified words from the name, address, city and type. Search looks these up by how they start. */
  words: { type: [String], select: false },
  ratingAverage: { type: Number, default: null },
  ratingCount: { type: Number, default: 0 },
  openBarriers: { type: Number, default: 0 },
  source: { type: String, enum: ['osm', 'admin', 'business', 'sample'], required: true },
  osmId: String,
  osmTimestamp: Date,
  submittedBy: ref('User'),
  published: { type: Boolean, default: true, index: true },
  isDemo: { type: Boolean, default: false },
  lastUpdated: { type: Date, default: Date.now },
}, { timestamps: true });
locationSchema.index({ coordinates: '2dsphere' });
locationSchema.index({ osmId: 1 }, { unique: true, partialFilterExpression: { osmId: { $type: 'string' } } });
locationSchema.index({ 'accessibilityFeatures.key': 1, 'accessibilityFeatures.status': 1 });
locationSchema.index({ words: 1 });
locationSchema.index({ 'coordinates.coordinates.0': 1, 'coordinates.coordinates.1': 1 }, { name: BOX_INDEX });
locationSchema.index({ isDemo: 1, known: -1, lastUpdated: -1, _id: 1 });
locationSchema.index({ isDemo: 1, published: 1 });
locationSchema.index({ name: 1, _id: 1 });
locationSchema.index({ lastUpdated: -1, _id: 1 });
locationSchema.index({ updatedAt: -1 });
locationSchema.index({ ratingAverage: -1, ratingCount: -1, _id: 1 });
locationSchema.pre('save', function () {
  this.set('words', wordsOf(this));
  this.known = this.accessibilityFeatures.filter((f) => f.status !== 'unknown').length;
});

const areaImportSchema = new Schema({ cell: { type: String, unique: true }, count: Number, expiresAt: { type: Date, index: { expireAfterSeconds: 0 } } }, { timestamps: true });
const viewSchema = new Schema({ locationId: ref('Location', true), day: { type: String, required: true }, count: { type: Number, default: 0 } });
viewSchema.index({ locationId: 1, day: 1 }, { unique: true });

/* ---------- Reports and reviews ---------- */
const reportSchema = new Schema({
  submittedBy: { ...ref('User', true), index: true },
  locationId: { ...ref('Location', true), index: true },
  category: { type: String, enum: REPORT_CATEGORY_KEYS, required: true },
  description: { type: String, required: true, maxlength: 2000 },
  images: [image],
  observedAt: { type: Date, required: true },
  severity: { type: String, enum: SEVERITIES, required: true },
  impact: [{ type: String, enum: IMPACTS }],
  status: { type: String, enum: REPORT_STATUSES, default: 'submitted', index: true },
  statusHistory: [{ _id: false, status: String, note: String, byRole: String, by: ref('User'), at: { type: Date, default: Date.now } }],
  AIClassification: {
    provider: String, category: String, tags: [String], summary: String, confidence: Number,
    possibleDuplicates: [ref('AccessibilityReport')], reviewed: { type: Boolean, default: false }, createdAt: Date,
  },
  duplicateOf: ref('AccessibilityReport'),
  businessResponse: { message: String, at: Date, by: ref('User') },
  adminNotes: [{ _id: false, note: String, by: ref('User'), byName: String, at: { type: Date, default: Date.now } }],
  isDemo: { type: Boolean, default: false },
}, { timestamps: true });
reportSchema.index({ status: 1, createdAt: -1 });

const reviewSchema = new Schema({
  userId: ref('User', true), locationId: ref('Location', true),
  rating: { type: Number, required: true, min: 1, max: 5 },
  reviewText: { type: String, required: true, maxlength: 2000 },
  accessibilityExperience: { type: String, maxlength: 1000 },
  images: [image], helpful: [ref('User')], hidden: { type: Boolean, default: false },
  isDemo: { type: Boolean, default: false },
}, { timestamps: true });
reviewSchema.index({ locationId: 1, createdAt: -1 });
reviewSchema.index({ userId: 1, locationId: 1 }, { unique: true });

/* ---------- Community ---------- */
const postSchema = new Schema({
  userId: ref('User', true), title: { type: String, required: true, maxlength: 140 },
  content: { type: String, required: true, maxlength: 5000 }, images: [image],
  locationId: ref('Location'), category: { type: String, enum: POST_CATEGORY_KEYS, required: true, index: true },
  likes: [ref('User')], commentCount: { type: Number, default: 0 },
  hidden: { type: Boolean, default: false }, isDemo: { type: Boolean, default: false },
}, { timestamps: true });
postSchema.index({ createdAt: -1 });
const commentSchema = new Schema({
  postId: { ...ref('CommunityPost', true), index: true }, userId: ref('User', true),
  content: { type: String, required: true, maxlength: 1000 }, hidden: { type: Boolean, default: false },
}, { timestamps: true });

/* ---------- Business ---------- */
const businessSchema = new Schema({
  ownerId: { ...ref('User', true), index: true }, locationId: { ...ref('Location', true), index: true },
  businessName: { type: String, required: true, maxlength: 160 },
  businessCategory: { type: String, enum: CATEGORY_KEYS, required: true },
  description: { type: String, maxlength: 2000 },
  contactInformation: { email: String, phone: String, website: String },
  accessibilityInformation: { statement: { type: String, maxlength: 2000 } },
  evidence: { type: String, maxlength: 2000 }, evidenceImages: [image],
  verificationStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
  decisionNote: String, decidedBy: ref('User'), decidedAt: Date,
}, { timestamps: true });
businessSchema.index({ locationId: 1 }, { unique: true, partialFilterExpression: { verificationStatus: 'approved' }, name: 'one_owner_per_place' });

/* ---------- Platform ---------- */
const notificationSchema = new Schema({
  userId: ref('User', true), title: { type: String, required: true }, message: { type: String, required: true },
  type: { type: String, enum: ['report', 'community', 'business', 'system'], default: 'system' },
  link: String, readStatus: { type: Boolean, default: false },
}, { timestamps: true });
notificationSchema.index({ userId: 1, createdAt: -1 });

const contributionSchema = new Schema({
  userId: ref('User', true), kind: { type: String, required: true }, points: { type: Number, required: true },
  refId: Schema.Types.ObjectId, locationId: ref('Location'), note: String,
}, { timestamps: true });
contributionSchema.index({ userId: 1, createdAt: -1 });
contributionSchema.index({ userId: 1, kind: 1, refId: 1 }, { unique: true });

const flagSchema = new Schema({
  reporterId: ref('User', true), targetType: { type: String, enum: ['post', 'comment', 'review'], required: true },
  targetId: { type: Schema.Types.ObjectId, required: true }, reason: { type: String, required: true, maxlength: 500 },
  status: { type: String, enum: ['open', 'removed', 'dismissed'], default: 'open', index: true },
  decidedBy: ref('User'), decidedAt: Date,
}, { timestamps: true });
flagSchema.index({ reporterId: 1, targetId: 1 }, { unique: true });

const contactSchema = new Schema({
  name: { type: String, required: true }, email: { type: String, required: true }, topic: { type: String, required: true },
  message: { type: String, required: true, maxlength: 4000 }, handled: { type: Boolean, default: false },
}, { timestamps: true });

const auditSchema = new Schema({
  actorId: ref('User', true), actorName: String, actorRole: String, action: { type: String, required: true, index: true },
  targetType: String, targetId: { type: Schema.Types.ObjectId, index: true }, detail: Schema.Types.Mixed,
}, { timestamps: { createdAt: true, updatedAt: false } });
auditSchema.index({ createdAt: -1 });

export const User = mongoose.model('User', userSchema);
export const Session = mongoose.model('Session', sessionSchema);
export const Token = mongoose.model('Token', tokenSchema);
export const LoginAttempt = mongoose.model('LoginAttempt', loginAttemptSchema);
export const Location = mongoose.model('Location', locationSchema);
export const AreaImport = mongoose.model('AreaImport', areaImportSchema);
export const LocationView = mongoose.model('LocationView', viewSchema);
export const Report = mongoose.model('AccessibilityReport', reportSchema);
export const Review = mongoose.model('Review', reviewSchema);
export const Post = mongoose.model('CommunityPost', postSchema);
export const Comment = mongoose.model('Comment', commentSchema);
export const Business = mongoose.model('Business', businessSchema);
export const Notification = mongoose.model('Notification', notificationSchema);
export const Contribution = mongoose.model('Contribution', contributionSchema);
export const Flag = mongoose.model('Flag', flagSchema);
export const ContactMessage = mongoose.model('ContactMessage', contactSchema);
export const AuditLog = mongoose.model('AuditLog', auditSchema);

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>>;
export type LocationDoc = HydratedDocument<InferSchemaType<typeof locationSchema>>;
export type ReportDoc = HydratedDocument<InferSchemaType<typeof reportSchema>>;
export type Id = Types.ObjectId;
