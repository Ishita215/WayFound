/** Vocabulary shared by the API and the web client. */

export const FEATURE_GROUPS = ['physical', 'visual', 'hearing', 'general'] as const;
export type FeatureGroup = (typeof FEATURE_GROUPS)[number];

export const FEATURE_GROUP_LABELS: Record<FeatureGroup, string> = {
  physical: 'Physical access',
  visual: 'Visual access',
  hearing: 'Hearing access',
  general: 'General access',
};

export const FEATURES = [
  { key: 'step_free_entrance', label: 'Step-free entrance', group: 'physical' },
  { key: 'wheelchair_entrance', label: 'Wheelchair-accessible entrance', group: 'physical' },
  { key: 'accessible_washroom', label: 'Accessible washroom', group: 'physical' },
  { key: 'wide_doorways', label: 'Wide doorways', group: 'physical' },
  { key: 'elevator', label: 'Elevator', group: 'physical' },
  { key: 'accessible_parking', label: 'Accessible parking', group: 'physical' },
  { key: 'ramp', label: 'Ramp', group: 'physical' },
  { key: 'braille_signage', label: 'Braille signage', group: 'visual' },
  { key: 'tactile_paths', label: 'Tactile pathways', group: 'visual' },
  { key: 'audio_assistance', label: 'Audio assistance', group: 'visual' },
  { key: 'high_contrast_signage', label: 'High-contrast signage', group: 'visual' },
  { key: 'sign_language', label: 'Sign-language support', group: 'hearing' },
  { key: 'visual_alerts', label: 'Visual alert systems', group: 'hearing' },
  { key: 'hearing_loop', label: 'Hearing loop', group: 'hearing' },
  { key: 'accessible_seating', label: 'Accessible seating', group: 'general' },
  { key: 'staff_assistance', label: 'Assistance available', group: 'general' },
  { key: 'service_animals', label: 'Service-animal friendly', group: 'general' },
  { key: 'sensory_friendly', label: 'Sensory-friendly environment', group: 'general' },
] as const satisfies readonly { key: string; label: string; group: FeatureGroup }[];

export type FeatureKey = (typeof FEATURES)[number]['key'];
export const FEATURE_KEYS = FEATURES.map((f) => f.key) as [FeatureKey, ...FeatureKey[]];
export const featureLabel = (key: string) => FEATURES.find((f) => f.key === key)?.label ?? key;

export const FEATURE_STATUSES = ['available', 'not_available', 'unknown'] as const;
export type FeatureStatus = (typeof FEATURE_STATUSES)[number];
export const FEATURE_STATUS_LABELS: Record<FeatureStatus, string> = {
  available: 'Available',
  not_available: 'Not available',
  unknown: 'Unknown',
};

export const FEATURE_SOURCES = ['osm', 'community', 'business', 'verified', 'sample'] as const;
export type FeatureSource = (typeof FEATURE_SOURCES)[number];
export const FEATURE_SOURCE_LABELS: Record<FeatureSource, string> = {
  osm: 'OpenStreetMap contributors',
  community: 'Verified community report',
  business: 'Provided by the business',
  verified: 'Checked by an EVERYONE reviewer',
  sample: 'Sample data',
};

export const CATEGORIES = [
  { key: 'restaurant', label: 'Restaurant', plural: 'Restaurants' },
  { key: 'cafe', label: 'Café', plural: 'Cafés' },
  { key: 'hospital', label: 'Hospital or clinic', plural: 'Hospitals' },
  { key: 'transport', label: 'Public transport', plural: 'Public transport' },
  { key: 'shopping', label: 'Shopping', plural: 'Shopping' },
  { key: 'park', label: 'Park', plural: 'Parks' },
  { key: 'education', label: 'Education', plural: 'Education' },
  { key: 'hotel', label: 'Hotel', plural: 'Hotels' },
  { key: 'culture', label: 'Culture and leisure', plural: 'Culture and leisure' },
  { key: 'public_service', label: 'Public service', plural: 'Public services' },
  { key: 'other', label: 'Other', plural: 'Other places' },
] as const;
export type CategoryKey = (typeof CATEGORIES)[number]['key'];
export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as [CategoryKey, ...CategoryKey[]];
export const categoryLabel = (key: string) => CATEGORIES.find((c) => c.key === key)?.label ?? key;

export const MARKER_STATUSES = ['verified', 'partial', 'reported', 'unknown', 'barrier'] as const;
export type MarkerStatus = (typeof MARKER_STATUSES)[number];
export const MARKER_LABELS: Record<MarkerStatus, { label: string; description: string }> = {
  verified: { label: 'Verified information', description: 'A reviewer has checked this information. It does not mean every facility is accessible.' },
  partial: { label: 'Limitations identified', description: 'At least one facility is missing or limited.' },
  reported: { label: 'Reported, not verified', description: 'Someone has supplied details, but no reviewer has checked them.' },
  unknown: { label: 'Not enough information', description: 'We do not know whether this place is accessible.' },
  barrier: { label: 'Barrier reported', description: 'A confirmed barrier here still needs attention.' },
};

export const REPORT_CATEGORIES = [
  { key: 'broken_elevator', label: 'Broken elevator', feature: 'elevator' },
  { key: 'missing_ramp', label: 'Missing ramp', feature: 'ramp' },
  { key: 'blocked_pathway', label: 'Blocked pathway', feature: null },
  { key: 'inaccessible_washroom', label: 'Inaccessible washroom', feature: 'accessible_washroom' },
  { key: 'missing_signage', label: 'Missing signage', feature: null },
  { key: 'unsafe_crossing', label: 'Unsafe pedestrian crossing', feature: null },
  { key: 'other', label: 'Other', feature: null },
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]['key'];
export const REPORT_CATEGORY_KEYS = REPORT_CATEGORIES.map((c) => c.key) as [ReportCategory, ...ReportCategory[]];
export const reportCategoryLabel = (key: string) => REPORT_CATEGORIES.find((c) => c.key === key)?.label ?? key;

export const SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
export type Severity = (typeof SEVERITIES)[number];
export const SEVERITY_LABELS: Record<Severity, string> = {
  low: 'Low: inconvenient',
  medium: 'Medium: makes access difficult',
  high: 'High: prevents access for some people',
  critical: 'Critical: a safety risk',
};

export const REPORT_STATUSES = ['submitted', 'under_review', 'verified', 'action_required', 'resolved', 'rejected'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under review',
  verified: 'Verified',
  action_required: 'Action required',
  resolved: 'Resolved',
  rejected: 'Rejected',
};
/** Reports a reviewer has confirmed and nobody has fixed yet. */
export const OPEN_CONFIRMED: ReportStatus[] = ['verified', 'action_required'];

export const IMPACTS = ['wheelchair', 'mobility', 'visual', 'hearing', 'sensory', 'stroller', 'older_people'] as const;
export type Impact = (typeof IMPACTS)[number];
export const IMPACT_LABELS: Record<Impact, string> = {
  wheelchair: 'Wheelchair users',
  mobility: 'People with limited mobility',
  visual: 'Blind or low-vision people',
  hearing: 'Deaf or hard-of-hearing people',
  sensory: 'People with sensory sensitivities',
  stroller: 'People with strollers',
  older_people: 'Older people',
};

export const REQUIREMENTS = [
  { key: 'wheelchair', label: 'Wheelchair access', features: ['wheelchair_entrance', 'step_free_entrance', 'accessible_washroom', 'wide_doorways', 'elevator'] },
  { key: 'step_free', label: 'Step-free routes', features: ['step_free_entrance', 'ramp', 'elevator'] },
  { key: 'washroom', label: 'Accessible washrooms', features: ['accessible_washroom'] },
  { key: 'visual', label: 'Visual assistance', features: ['braille_signage', 'tactile_paths', 'high_contrast_signage'] },
  { key: 'audio', label: 'Audio guidance', features: ['audio_assistance'] },
  { key: 'hearing', label: 'Hearing assistance', features: ['hearing_loop', 'sign_language', 'visual_alerts'] },
  { key: 'low_sensory', label: 'Low-sensory environments', features: ['sensory_friendly'] },
  { key: 'assistance', label: 'Assistance available', features: ['staff_assistance', 'service_animals'] },
] as const satisfies readonly { key: string; label: string; features: readonly FeatureKey[] }[];
/**
 * How people describe themselves. Always optional, private to the account, and only used to suggest what to look for
 * in a place. `suggests` lists requirement keys.
 */
export const DISABILITIES = [
  { key: 'wheelchair', label: 'I use a wheelchair or scooter', suggests: ['wheelchair', 'step_free', 'washroom'] },
  { key: 'walking', label: 'Walking or stairs are hard for me', suggests: ['step_free'] },
  { key: 'blind', label: 'I am blind', suggests: ['visual', 'audio'] },
  { key: 'low_vision', label: 'I have low vision', suggests: ['visual'] },
  { key: 'deaf', label: 'I am Deaf', suggests: ['hearing'] },
  { key: 'hard_of_hearing', label: 'I am hard of hearing', suggests: ['hearing'] },
  { key: 'speech', label: 'Speaking is hard for me', suggests: ['assistance'] },
  { key: 'neurodivergent', label: 'I am autistic or neurodivergent', suggests: ['low_sensory'] },
  { key: 'learning', label: 'I have a learning or memory disability', suggests: ['assistance'] },
  { key: 'pain_fatigue', label: 'I live with pain, fatigue or a long-term illness', suggests: ['step_free'] },
  { key: 'mental_health', label: 'I have a mental health condition', suggests: ['low_sensory'] },
  { key: 'temporary', label: 'I have an injury that will heal', suggests: ['step_free'] },
  { key: 'carer', label: 'I go out with someone who needs access', suggests: [] },
] as const satisfies readonly { key: string; label: string; suggests: readonly (typeof REQUIREMENTS)[number]['key'][] }[];
export const DISABILITY_KEYS = DISABILITIES.map((d) => d.key) as [string, ...string[]];
export const MOBILITY_AIDS = ['Manual wheelchair', 'Power wheelchair', 'Mobility scooter', 'Walker or rollator', 'Cane or crutches', 'White cane', 'Guide or assistance dog', 'Hearing aid or implant', 'Prosthetic limb'];

export type RequirementKey = (typeof REQUIREMENTS)[number]['key'];
export const REQUIREMENT_KEYS = REQUIREMENTS.map((r) => r.key) as [RequirementKey, ...RequirementKey[]];

export const POST_CATEGORIES = [
  { key: 'experience', label: 'Experience' },
  { key: 'question', label: 'Question' },
  { key: 'tip', label: 'Tip' },
  { key: 'barrier', label: 'Barrier' },
] as const;
export type PostCategory = (typeof POST_CATEGORIES)[number]['key'];
export const POST_CATEGORY_KEYS = POST_CATEGORIES.map((c) => c.key) as [PostCategory, ...PostCategory[]];

export const BADGES = [
  { key: 'first_contributor', label: 'First Contributor', rule: 'First report confirmed by a reviewer' },
  { key: 'accessibility_advocate', label: 'Accessibility Advocate', rule: 'Five confirmed reports' },
  { key: 'verified_reporter', label: 'Verified Reporter', rule: 'Three or more confirmed reports, with at least 80% of reviewed reports confirmed' },
  { key: 'community_champion', label: 'Community Champion', rule: 'Twenty people found your posts or reviews helpful' },
  { key: 'city_explorer', label: 'City Explorer', rule: 'Confirmed reports at five different places' },
] as const;

export const MIN_FEATURES_FOR_SCORE = 5;

export interface FeatureValue {
  key: FeatureKey;
  status: FeatureStatus;
  source: FeatureSource;
  note?: string;
  updatedAt: string | Date;
}

/** Share of known facilities that are available. Null unless the place is verified and enough is known. */
export function accessibilityScore(features: Pick<FeatureValue, 'status'>[], verified: boolean): number | null {
  const known = features.filter((f) => f.status !== 'unknown');
  if (!verified || known.length < MIN_FEATURES_FOR_SCORE) return null;
  return Math.round((known.filter((f) => f.status === 'available').length / known.length) * 100);
}

export function markerStatus(input: {
  features: Pick<FeatureValue, 'status'>[];
  limitations: unknown[];
  verified: boolean;
  openBarriers: number;
}): MarkerStatus {
  if (input.openBarriers > 0) return 'barrier';
  if (input.limitations.length > 0 || input.features.some((f) => f.status === 'not_available')) return 'partial';
  const hasInfo = input.features.some((f) => f.status === 'available');
  if (input.verified && hasInfo) return 'verified';
  return hasInfo ? 'reported' : 'unknown';
}
