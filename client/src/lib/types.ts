import type { FeatureValue, MarkerStatus, ReportStatus, Severity } from '../../../shared/taxonomy.ts';

export interface Photo { url: string; alt: string; createdAt?: string; _id?: string }
export interface Limitation { text: string; source: string; date: string }
export interface Place {
  id: string; name: string; category: string; address: string; city: string; lat: number; lng: number; photo: Photo | null;
  features: FeatureValue[]; limitations: Limitation[]; verificationStatus: 'unverified' | 'pending' | 'verified'; verifiedAt: string | null;
  markerStatus: MarkerStatus; score: number | null; ratingAverage: number | null; ratingCount: number; openBarriers: number; source: string; isDemo: boolean; lastUpdated: string; distanceKm: number | null;
}
export interface Recommended extends Place { matched: string[]; missing: string[]; unknown: string[] }
export interface HistoryItem { status: ReportStatus; note?: string; byRole?: string; at: string }
export interface PublicReport {
  id: string; category: string; description: string; severity: Severity; impact: string[]; status: ReportStatus; images: Photo[]; observedAt: string; isDemo: boolean; businessResponse: { message: string; at: string } | null;
}
export interface PlaceDetail extends Place {
  description?: string; openingHours?: string; phone?: string; website?: string; osmId?: string; osmTimestamp?: string; photographs: Photo[]; nextReviewAt: string | null;
  verificationHistory: { date: string; reviewer: string; evidence: string; outcome: string; nextReviewAt?: string }[];
  business: { id: string; name: string; statement?: string } | null; reports: PublicReport[]; pendingReports: number;
}
export interface MyReport extends Omit<PublicReport, 'isDemo'> { location: { id: string; name: string } | null; createdAt: string; history: HistoryItem[] }
export interface Display { textSize: 'default' | 'large' | 'larger'; highContrast: boolean; reducedMotion: boolean; underlineLinks: boolean; strongFocus: boolean }
export interface User {
  id: string; name: string; email: string; role: 'user' | 'business' | 'admin'; emailVerified: boolean; profileImage: string | null;
  profile?: { dateOfBirth?: string; gender?: string; pronouns?: string; bio?: string; phone?: string; city?: string; country?: string; languages: string[]; preferredContact: 'email' | 'phone' | 'text'; mobilityAids: string[]; emergencyContact?: { name?: string; relationship?: string; phone?: string }; showContributions: boolean };
  accessibilityPreferences?: { requirements: string[]; disabilities?: string[]; ownWords?: string; helpNotes?: string; shareWithAssistant: boolean; display?: Display };
  locationPreferences?: { city?: string; lat?: number; lng?: number; radiusKm?: number };
  notificationSettings: { email: boolean; reports: boolean; community: boolean; business: boolean };
  onboardingCompleted: boolean; savedLocations: string[]; savedPosts: string[]; reputation: number; badges: { key: string; earnedAt: string }[]; createdAt: string;
}
export interface Paged<T> { items: T[]; total: number; page: number; pages: number }
export interface Author { name: string; image: string | null; badges: string[] }
export interface Post {
  id: string; title: string; content: string; category: string; images: Photo[]; author: Author; location: { id: string; name: string } | null; likes: number; liked: boolean; comments: number; mine: boolean; isDemo: boolean; createdAt: string;
}
export interface PostDetail extends Post { thread: { id: string; author: Author; content: string; createdAt: string; mine: boolean }[] }
export interface AppConfig {
  google: boolean; email: boolean; wheelchairRouting: boolean; ai: { provider: string; model: string | null; assistant: 'model' | 'rules'; imageAnalysis: boolean }; defaultCenter: { city: string; lat: number; lng: number };
}
export interface Route { distance: number; duration: number; geometry: [number, number][]; steps: { text: string; distance: number }[]; profile: 'wheelchair' | 'foot'; provider: string; notice: string }
export type MapPlace = Pick<Place, 'id' | 'name' | 'category' | 'address' | 'city' | 'lat' | 'lng' | 'markerStatus' | 'isDemo'>;
export interface Understood { text: string; category: string | null; area: GeoHit | null }
export interface GeoHit { name: string; label: string; lat: number; lng: number; bbox: [number, number, number, number] }
