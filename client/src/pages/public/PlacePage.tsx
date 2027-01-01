import { BadgeCheck, CalendarClock, Clock, ExternalLink, Flag, Globe, MapPin, MessageSquarePlus, Phone, ShieldQuestion, ThumbsUp, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { FEATURES, FEATURE_SOURCE_LABELS, IMPACT_LABELS, MARKER_LABELS, MIN_FEATURES_FOR_SCORE, SEVERITY_LABELS, categoryLabel, reportCategoryLabel, type FeatureSource, type Impact } from '../../../../shared/taxonomy.ts';
import { Directions } from '../../components/Directions.tsx';
import { FlagButton } from '../../components/FlagButton.tsx';
import { MapView } from '../../components/MapView.tsx';
import { ReportDialog, ReviewDialog } from '../../components/ReportForm.tsx';
import { FeatureChecklist, Gallery, MarkerTag, PlaceImage, Rating, ReportTag, SaveButton } from '../../components/place.tsx';
import { Avatar, Button, DemoTag, Empty, Load, Notice, Pager, useToast } from '../../components/ui.tsx';
import { api, refresh, useApi } from '../../lib/api.ts';
import { formatDate, plural, timeAgo, useTitle } from '../../lib/format.ts';
import { useSession } from '../../lib/session.tsx';
import type { Paged, Photo, PlaceDetail, Route } from '../../lib/types.ts';

interface Review { id: string; author: { name: string; image: string | null }; rating: number; reviewText: string; accessibilityExperience?: string; images: Photo[]; helpful: number; markedHelpful: boolean; mine: boolean; isDemo: boolean; createdAt: string }
const SECTIONS = [['overview', 'Overview'], ['features', 'Facilities'], ['limitations', 'Limitations'], ['photos', 'Photos'], ['reviews', 'Reviews'], ['reports', 'Reports'], ['verification', 'Verification'], ['directions', 'Directions']];
const Section = ({ id, title, children, action }: { id: string; title: string; children: React.ReactNode; action?: React.ReactNode }) => <section id={id} tabIndex={-1} aria-labelledby={`${id}-t`} className="scroll-mt-36 border-t border-line py-10"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 id={`${id}-t`} className="text-2xl">{title}</h2>{action}</div>{children}</section>;

export default function PlacePage() {
  const { locationId } = useParams(), q = useApi<PlaceDetail>(`/locations/${locationId}`);
  useTitle(q.data?.name ?? 'Place');
  return <div className="wrap py-8"><Load q={q}>{(p) => <Body key={p.id} p={p} />}</Load></div>;
}

function Body({ p }: { p: PlaceDetail }) {
  const [params, setParams] = useSearchParams(), here = useLocation(), navigate = useNavigate(), [report, setReport] = useState(false), [review, setReview] = useState(false), [route, setRoute] = useState<Route | null>(null), [from, setFrom] = useState<{ lat: number; lng: number }>();
  const [initial, setInitial] = useState<{ category?: string; description?: string }>();
  useEffect(() => { if (params.get('report')) { setInitial((here.state as any)?.report); setReport(true); setParams({}, { replace: true, state: null }); } }, [params]); // eslint-disable-line
  const known = p.features.filter((f) => f.status !== 'unknown').length;
  return (
    <article>
      <nav aria-label="Breadcrumb" className="mb-4"><Link className="link" to="/explore">Explore</Link><span aria-hidden> / </span><span aria-current="page">{p.name}</span></nav>
      {p.isDemo && <div className="mb-5"><Notice tone="warn" title="This is a made-up sample listing">Nothing on this page describes a real place.</Notice></div>}
      <header className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <div><div className="mb-3 flex flex-wrap gap-2"><MarkerTag status={p.markerStatus} />{p.isDemo && <DemoTag />}</div><h1 className="text-4xl font-extrabold sm:text-5xl">{p.name}</h1><p className="mt-3 text-lg text-muted">{categoryLabel(p.category)}{(p.address || p.city) && `, ${p.address || p.city}`}</p><p className="mt-2"><Rating value={p.ratingAverage} count={p.ratingCount} /></p>
          <div className="mt-6 flex flex-wrap gap-3"><SaveButton id={p.id} name={p.name} /><a href="#directions" className="btn btn-primary" onClick={(e) => { e.preventDefault(); const el = document.getElementById('directions'); el?.scrollIntoView(); el?.focus({ preventScroll: true }); }}><MapPin className="size-5" aria-hidden />Directions</a><Button variant="outline" onClick={() => setReview(true)}><MessageSquarePlus className="size-5" aria-hidden />Write a review</Button><Button variant="outline" onClick={() => { setInitial(undefined); setReport(true); }}><Flag className="size-5" aria-hidden />Report an issue</Button></div></div>
        <PlaceImage place={p} className="h-56 w-full rounded-3xl" />
      </header>
      <nav aria-label="On this page" className="sticky top-18 z-10 mt-8 border-y border-line bg-paper"><ul className="flex flex-wrap gap-x-1">{SECTIONS.map(([id, t]) => <li key={id}><a href={`#${id}`} className="flex min-h-11 items-center rounded-lg px-3 font-bold text-navy hover:bg-teal-soft" onClick={(e) => { e.preventDefault(); const el = document.getElementById(id); el?.scrollIntoView(); el?.focus({ preventScroll: true }); }}>{t}</a></li>)}</ul></nav>

      <Section id="overview" title="Overview">
        <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
          <div className="grid content-start gap-4">{p.openBarriers > 0 && <Notice fixed tone="error" title={`${plural(p.openBarriers, 'confirmed barrier')} here`}><a className="link" href="#reports">Read the reports</a> before you travel.</Notice>}<p className="text-lg">{MARKER_LABELS[p.markerStatus].description}</p>{p.description && <p>{p.description}</p>}
            {p.score !== null ? <div className="card p-5"><p className="text-4xl font-extrabold text-navy">{p.score}%</p><p>of the {known} known facilities are available. {FEATURES.length - known} more are unknown. This is not a rating of overall accessibility.</p></div> : <p className="text-muted">No score is shown. We need a reviewer's check and at least {MIN_FEATURES_FOR_SCORE} known facilities first.</p>}
            {p.business && <div className="card p-5"><p><strong>Managed by <Link className="link" to={`/businesses/${p.business.id}`}>{p.business.name}</Link></strong></p>{p.business.statement && <p className="mt-2">{p.business.statement}</p>}</div>}</div>
          <dl className="card grid content-start gap-4 p-5">{([[Clock, 'Opening hours', p.openingHours ?? 'Not recorded'], [Phone, 'Phone', p.phone ? <a className="link" href={`tel:${p.phone.replace(/[^+\d]/g, '')}`}>{p.phone}</a> : 'Not recorded'], [Globe, 'Website', p.website ? <a className="link break-all" href={p.website} rel="noreferrer nofollow">{new URL(p.website).hostname}</a> : 'Not recorded'], [CalendarClock, 'Last updated', formatDate(p.lastUpdated)]] as const).map(([Icon, t, v]) => <div key={t} className="relative pl-8"><dt className="text-sm font-bold text-muted"><Icon className="absolute top-0.5 left-0 size-5 text-teal-ink" aria-hidden />{t}</dt><dd>{v}</dd></div>)}</dl>
        </div>
      </Section>
      <Section id="features" title="Accessibility checklist"><p className="mb-6 max-w-2xl text-muted">"Unknown" means nobody has told us. It does not mean the facility is missing.</p><div className="lg:columns-2 lg:gap-12 [&>div]:block [&_table]:mb-8 [&_table]:break-inside-avoid"><FeatureChecklist features={p.features} /></div></Section>
      <Section id="limitations" title="Known limitations">{p.limitations.length || p.features.some((f) => f.status === 'not_available') ? <ul className="grid gap-3">{p.features.filter((f) => f.status === 'not_available').map((f) => <li key={f.key} className="rounded-2xl bg-amber-soft p-4"><strong>{FEATURES.find((x) => x.key === f.key)!.label} is not available.</strong> {f.note}<br /><span className="text-sm">{FEATURE_SOURCE_LABELS[f.source]}, {formatDate(f.updatedAt)}</span></li>)}{p.limitations.map((l) => <li key={l.text} className="rounded-2xl bg-amber-soft p-4">{l.text}<br /><span className="text-sm">{FEATURE_SOURCE_LABELS[l.source as FeatureSource]}, {formatDate(l.date)}</span></li>)}</ul> : <p className="text-muted">No limitations have been recorded. There may be some we do not know about.</p>}</Section>
      <Section id="photos" title="Photographs">{p.photographs.length ? <Gallery images={p.photographs} /> : <p className="text-muted">No photos yet. You can add photos to a review or a report.</p>}</Section>
      <Section id="reviews" title="Community reviews" action={<Button variant="outline" small onClick={() => setReview(true)}>Write a review</Button>}><Reviews p={p} /></Section>
      <Section id="reports" title="Recent reports" action={<Button variant="outline" small onClick={() => setReport(true)}>Report an issue</Button>}>
        {p.pendingReports > 0 && <div className="mb-4"><Notice>{plural(p.pendingReports, 'new report')} {p.pendingReports === 1 ? 'is' : 'are'} waiting for a reviewer. We show details once they are confirmed.</Notice></div>}
        {p.reports.length ? <ul className="grid gap-4">{p.reports.map((r) => <li key={r.id} className="card grid gap-3 p-5"><div className="flex flex-wrap gap-2"><ReportTag status={r.status} />{r.isDemo && <DemoTag />}</div><h3 className="text-lg">{reportCategoryLabel(r.category)}</h3><p>{r.description}</p><Gallery images={r.images} /><p className="text-sm text-muted">Seen on {formatDate(r.observedAt)}. {SEVERITY_LABELS[r.severity]}. Affects {r.impact.map((i) => IMPACT_LABELS[i as Impact].toLowerCase()).join(', ')}.</p>{r.businessResponse && <p className="rounded-xl bg-teal-soft p-3"><strong>Reply from the business, {formatDate(r.businessResponse.at)}:</strong> {r.businessResponse.message}</p>}</li>)}</ul> : <p className="text-muted">No confirmed reports.</p>}
      </Section>
      <Section id="verification" title="Verification">
        {p.verificationStatus === 'verified' ? <Notice tone="ok" title={`Checked by a reviewer on ${formatDate(p.verifiedAt)}`}>{p.nextReviewAt ? `Next check due ${formatDate(p.nextReviewAt)}.` : 'No date is set for the next check.'}</Notice> : <Notice tone="warn" title="Not verified">{p.verificationStatus === 'pending' ? 'A check has been requested and is waiting for a reviewer.' : 'No reviewer has checked this information.'}</Notice>}
        <p className="mt-4">{p.osmId ? <>Listing from <a className="link" href={`https://www.openstreetmap.org/${p.osmId}`}>OpenStreetMap<ExternalLink className="ml-1 inline size-4" aria-hidden /></a>, last edited or surveyed {formatDate(p.osmTimestamp)}.</> : p.source === 'business' ? 'Listing added by the business.' : p.source === 'sample' ? 'Sample listing.' : 'Listing added by EVERYONE.'}</p>
        {p.verificationHistory.length > 0 && <ol className="mt-5 grid gap-3">{p.verificationHistory.map((v, i) => <li key={i} className="card flex gap-3 p-4">{v.outcome === 'verified' ? <BadgeCheck className="size-6 shrink-0 text-teal-ink" aria-hidden /> : <ShieldQuestion className="size-6 shrink-0 text-amber-ink" aria-hidden />}<div><p className="font-bold text-navy">{{ verified: 'Verified', needs_information: 'More information needed', rejected: 'Not verified' }[v.outcome]}</p><p>{v.evidence}</p><p className="text-sm text-muted">{v.reviewer}, {formatDate(v.date)}</p></div></li>)}</ol>}
      </Section>
      <Section id="directions" title="Location and directions"><div className="grid gap-6 lg:grid-cols-[1fr_24rem]"><div className="h-[26rem] overflow-hidden rounded-3xl border border-line"><MapView label={`Map showing ${p.name}`} center={p} zoom={16} places={[p]} selectedId={p.id} onSelect={() => navigate(`/accessibility-map?place=${p.id}`)} route={route?.geometry} user={from} scrollZoom={false} /></div><Directions place={p} onRoute={(r, f) => { setRoute(r); setFrom(f); }} /></div></Section>
      <ReportDialog place={p} open={report} onClose={() => setReport(false)} initial={initial} /><ReviewDialog place={p} open={review} onClose={() => setReview(false)} />
    </article>
  );
}

function Reviews({ p }: { p: PlaceDetail }) {
  const [page, setPage] = useState(1), q = useApi<Paged<Review>>(`/locations/${p.id}/reviews?page=${page}`, { keep: true }), toast = useToast(), { user } = useSession();
  const act = async (path: string, method: string, done?: string) => { try { await api(`/locations/${p.id}/reviews/${path}`, { method }); if (done) toast(done); void refresh(`/locations/${p.id}`); } catch (e) { toast((e as Error).message, 'error'); } };
  return <Load q={q}>{(d) => d.items.length ? <><ul className="grid gap-4">{d.items.map((r) => (
    <li key={r.id} className="card grid gap-3 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><Avatar name={r.author.name} image={r.author.image} /><div><p className="font-bold text-navy">{r.author.name}</p><p className="text-sm text-muted">{timeAgo(r.createdAt)}</p></div></div><div className="flex gap-2">{r.isDemo && <DemoTag />}<Rating value={r.rating} /></div></div><p>{r.reviewText}</p>{r.accessibilityExperience && <p className="rounded-xl bg-teal-soft p-3"><strong>Accessibility:</strong> {r.accessibilityExperience}</p>}<Gallery images={r.images} />
      <div className="flex flex-wrap gap-2">{r.mine ? <Button variant="ghost" small onClick={() => act(r.id, 'DELETE', 'Your review was deleted.')}><Trash2 className="size-4" aria-hidden />Delete my review</Button> : <>{user ? <Button variant="outline" small aria-pressed={r.markedHelpful} onClick={() => act(`${r.id}/helpful`, 'POST')}><ThumbsUp className={`size-4 ${r.markedHelpful ? 'fill-teal' : ''}`} aria-hidden />Helpful ({r.helpful})</Button> : <span className="self-center text-sm text-muted">{r.helpful} found this helpful</span>}<FlagButton targetType="review" targetId={r.id} /></>}</div></li>
  ))}</ul><Pager page={d.page} pages={d.pages} onPage={setPage} /></> : <Empty title="No reviews yet">If you have been here, your experience can help someone decide.</Empty>}</Load>;
}
