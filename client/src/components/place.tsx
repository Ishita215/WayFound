import { motion } from 'framer-motion';
import { AlertTriangle, Building2, Bus, Check, CircleHelp, Coffee, GraduationCap, Heart, Hospital, Hotel, Landmark, MapPin, Minus, OctagonAlert, Quote, ShoppingBag, Star, Trees, Utensils, X, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  FEATURES, FEATURE_GROUPS, FEATURE_GROUP_LABELS, FEATURE_SOURCE_LABELS, FEATURE_STATUS_LABELS, MARKER_LABELS, REPORT_STATUS_LABELS, categoryLabel, featureLabel,
  type FeatureSource, type FeatureStatus, type FeatureValue, type MarkerStatus, type ReportStatus,
} from '../../../shared/taxonomy.ts';
import { formatDate, formatDistance } from '../lib/format.ts';
import { useSession } from '../lib/session.tsx';
import type { HistoryItem, Place } from '../lib/types.ts';
import { DemoTag, useToast } from './ui.tsx';

export const CATEGORY_ICONS: Record<string, LucideIcon> = { restaurant: Utensils, cafe: Coffee, hospital: Hospital, transport: Bus, shopping: ShoppingBag, park: Trees, education: GraduationCap, hotel: Hotel, culture: Landmark, public_service: Building2, other: MapPin };

const MARKER_STYLE: Record<MarkerStatus, [LucideIcon, string]> = {
  verified: [Check, 'bg-[#000000] text-white'], partial: [AlertTriangle, 'bg-amber text-[#000000]'], reported: [Quote, 'border-2 border-teal-ink bg-white text-teal-ink'], unknown: [CircleHelp, 'bg-[#595959] text-white'], barrier: [OctagonAlert, 'bg-red-ink text-white'],
};
export function MarkerTag({ status }: { status: MarkerStatus }) {
  const [Icon, style] = MARKER_STYLE[status];
  return <span className={`tag ${style}`}><Icon className="size-4" aria-hidden />{MARKER_LABELS[status].label}</span>;
}

const FEATURE_ICON: Record<FeatureStatus, [LucideIcon, string]> = { available: [Check, 'bg-teal-ink text-white'], not_available: [X, 'bg-red-ink text-white'], unknown: [Minus, 'border-2 border-control bg-white text-muted'] };
export function FeatureStatusMark({ status }: { status: FeatureStatus }) {
  const [Icon, style] = FEATURE_ICON[status];
  return <span className="inline-flex items-center gap-2 font-semibold whitespace-nowrap"><span className={`grid size-6 place-items-center rounded-full ${style}`}><Icon className="size-3.5" strokeWidth={3} aria-hidden /></span>{FEATURE_STATUS_LABELS[status]}</span>;
}

/** Every facility in the taxonomy, so gaps are as visible as facts. */
export function FeatureChecklist({ features, compact }: { features: FeatureValue[]; compact?: boolean }) {
  const by = new Map(features.map((f) => [f.key, f]));
  const unknown = FEATURES.filter((f) => (by.get(f.key)?.status ?? 'unknown') === 'unknown');
  const groups = FEATURE_GROUPS.map((g) => ({ g, rows: FEATURES.filter((f) => f.group === g && (!compact || !unknown.includes(f))) })).filter((x) => x.rows.length);
  return (
    <div className="grid gap-6">
      {groups.map(({ g, rows }) => (
        <table key={g} className="w-full text-left">
          <caption className="mb-2 text-left font-bold text-navy">{FEATURE_GROUP_LABELS[g]}</caption>
          <thead className="sr-only"><tr><th scope="col">Facility</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const f = by.get(r.key), status = f?.status ?? 'unknown';
              return (
                <tr key={r.key} className="border-t border-line">
                  <th scope="row" className="py-2.5 pr-3 font-medium text-ink">{r.label}
                    {f && status !== 'unknown' && <span className="block text-sm font-normal text-muted">{f.note && <>{f.note}. </>}{FEATURE_SOURCE_LABELS[f.source as FeatureSource]}, {formatDate(f.updatedAt)}</span>}
                  </th>
                  <td className="w-px py-2.5 align-top"><FeatureStatusMark status={status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ))}
      {compact && <p className="text-muted">{groups.length ? `${unknown.length} other facilities are unknown.` : 'Nobody has recorded any facilities here yet.'}</p>}
    </div>
  );
}

export function SaveButton({ id, name, small }: { id: string; name: string; small?: boolean }) {
  const { user, isSaved, toggleSaved } = useSession();
  const toast = useToast(), navigate = useNavigate(), here = useLocation();
  const [busy, setBusy] = useState(false), saved = isSaved(id);
  const click = async () => {
    if (!user) return void navigate('/login', { state: { from: here.pathname + here.search, notice: 'Log in to save places.' } });
    setBusy(true);
    try { toast((await toggleSaved(id)) ? `${name} saved.` : `${name} removed from your saved places.`); } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(false);
  };
  return (
    <button type="button" disabled={busy} aria-pressed={saved} onClick={click} aria-label={`${saved ? 'Saved' : 'Save'} ${name}`} className={small ? 'grid size-11 place-items-center rounded-full bg-white text-navy shadow-sm hover:bg-teal-soft' : 'btn btn-outline'}>
      <motion.span animate={{ scale: saved ? [1, 1.35, 1] : 1 }} transition={{ duration: 0.3 }}><Heart className={`size-5 ${saved ? 'fill-red-ink text-red-ink' : ''}`} aria-hidden /></motion.span>{!small && (saved ? 'Saved' : 'Save')}
    </button>
  );
}

export const Rating = ({ value, count }: { value: number | null; count?: number }) => value === null ? <span className="text-muted">No reviews yet</span> : (
  <span className="inline-flex items-center gap-1.5 font-semibold"><Star className="size-4 fill-amber text-amber-ink" aria-hidden /><span className="sr-only">Rated </span>{value}<span className="sr-only"> out of 5</span>{count !== undefined && <span className="font-normal text-muted">({count} {count === 1 ? 'review' : 'reviews'})</span>}</span>
);

export function PlaceImage({ place, className = '' }: { place: Pick<Place, 'photo' | 'category' | 'name'>; className?: string }) {
  const Icon = CATEGORY_ICONS[place.category] ?? MapPin;
  return place.photo ? <img src={place.photo.url} alt={place.photo.alt || `Photo of ${place.name}`} loading="lazy" className={`object-cover ${className}`} />
    : <div className={`flex items-center justify-center gap-3 bg-teal-soft text-teal-ink ${className}`}><Icon className="size-9" strokeWidth={1.5} aria-hidden /><span className="text-sm font-bold">No photo yet</span></div>;
}

export function PlaceCard({ place, level = 3, children }: { place: Place; level?: 2 | 3; children?: React.ReactNode }) {
  const H = `h${level}` as 'h2' | 'h3';
  const known = place.features.filter((f) => f.status !== 'unknown').sort((a, b) => (a.status === 'not_available' ? -1 : 0) - (b.status === 'not_available' ? -1 : 0));
  return (
    <article className="card group relative flex flex-col overflow-hidden transition-colors hover:border-navy">
      <div className="relative"><PlaceImage place={place} className="h-40 w-full" /><div className="absolute top-3 right-3 z-10"><SaveButton id={place.id} name={place.name} small /></div></div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-2"><MarkerTag status={place.markerStatus} />{place.isDemo && <DemoTag />}</div>
        <div>
          <H className="text-xl"><Link to={`/explore/${place.id}`} className="after:absolute after:inset-0 group-hover:underline">{place.name}</Link></H>
          <p className="mt-1 text-muted">{categoryLabel(place.category)}{place.distanceKm !== null && `, ${formatDistance(place.distanceKm * 1000)} away`}</p>
          <p className="text-muted">{place.address || place.city || 'Address not recorded'}</p>
        </div>
        {known.length ? (
          <ul className="grid gap-1.5">{known.slice(0, 3).map((f) => { const [Icon, style] = FEATURE_ICON[f.status]; return <li key={f.key} className="flex items-center gap-2 text-[0.95rem]"><span className={`grid size-5 shrink-0 place-items-center rounded-full ${style}`}><Icon className="size-3" strokeWidth={3} aria-hidden /></span>{f.status === 'not_available' && <span>No </span>}{f.status === 'not_available' ? featureLabel(f.key).toLowerCase() : featureLabel(f.key)}</li>; })}
            {known.length > 3 && <li className="text-sm text-muted">and {known.length - 3} more recorded</li>}</ul>
        ) : <p className="text-muted">{place.limitations[0]?.text ?? 'No facilities recorded yet.'}</p>}
        {children}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm">
          <Rating value={place.ratingAverage} count={place.ratingCount} />{place.score !== null && <span className="font-bold text-navy">{place.score}% of known facilities</span>}
          <span className="text-muted">Updated {formatDate(place.lastUpdated)}</span>
        </div>
      </div>
    </article>
  );
}

const REPORT_STYLE: Record<ReportStatus, string> = { submitted: 'bg-[#ebebeb] text-navy', under_review: 'bg-teal-soft text-navy', verified: 'bg-teal-ink text-white', action_required: 'bg-red-ink text-white', resolved: 'bg-[#000000] text-white', rejected: 'border border-control bg-white text-ink' };
export const ReportTag = ({ status }: { status: ReportStatus }) => <span className={`tag ${REPORT_STYLE[status]}`}>{REPORT_STATUS_LABELS[status]}</span>;
const BY: Record<string, string> = { reporter: 'by you', reviewer: 'by a reviewer', business: 'by the business' };
export const Timeline = ({ items, reporterLabel = 'by you' }: { items: HistoryItem[]; reporterLabel?: string }) => (
  <ol className="grid gap-0">{items.map((h, i) => (
    <li key={i} className="relative flex gap-3 pb-4 last:pb-0"><span aria-hidden className={`relative z-10 mt-1.5 size-3 shrink-0 rounded-full ${i === items.length - 1 ? 'bg-teal-ink' : 'bg-control'}`} />{i < items.length - 1 && <span aria-hidden className="absolute top-3 left-[5px] h-full w-0.5 bg-line" />}
      <div><p className="font-bold text-navy">{REPORT_STATUS_LABELS[h.status]} <span className="font-normal text-muted">{h.byRole === 'reporter' ? reporterLabel : BY[h.byRole ?? ''] ?? ''}, {formatDate(h.at)}</span></p>{h.note && <p>{h.note}</p>}</div></li>
  ))}</ol>
);
export const Gallery = ({ images }: { images: { url: string; alt: string }[] }) => images.length ? <ul className="flex flex-wrap gap-3">{images.map((p) => <li key={p.url}><a href={p.url} target="_blank" rel="noreferrer" aria-label={`Open photo: ${p.alt || 'no description'} (new tab)`}><img src={p.url} alt={p.alt || 'No description was given'} loading="lazy" className="h-28 w-36 rounded-xl object-cover" /></a></li>)}</ul> : null;
