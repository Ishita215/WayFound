import { CheckCircle2, Circle } from 'lucide-react';
import { Link } from 'react-router';
import { reportCategoryLabel } from '../../../../shared/taxonomy.ts';
import { Stat } from '../../components/Charts.tsx';
import { PlaceCard, ReportTag } from '../../components/place.tsx';
import { Empty, Load, PageHeader } from '../../components/ui.tsx';
import { useApi } from '../../lib/api.ts';
import { timeAgo, useTitle } from '../../lib/format.ts';
import { useSession } from '../../lib/session.tsx';
import type { MyReport, Place, Recommended } from '../../lib/types.ts';

export interface Stats { reports: number; verifiedReports: number; rejectedReports: number; reviews: number; posts: number; places: number; helpful: number }
export interface Notice_ { _id: string; title: string; message: string; type: string; link?: string; readStatus: boolean; createdAt: string }
interface Data { stats: Stats; unread: number; savedCount: number; saved: Place[]; recommended: Recommended[]; reports: MyReport[]; notifications: Notice_[]; activity: { _id: string; kind: string; points: number; note: string; createdAt: string }[]; completion: { percent: number; steps: { label: string; done: boolean }[] } }

const Panel = ({ title, to, children }: { title: string; to: string; children: React.ReactNode }) => <section className="card p-5"><div className="mb-4 flex items-baseline justify-between gap-3"><h2 className="text-xl">{title}</h2><Link className="link text-sm" to={to} aria-label={`See all: ${title}`}>See all</Link></div>{children}</section>;
export const Match = ({ p }: { p: Recommended }) => <div className="rounded-xl bg-teal-soft p-3 text-[0.95rem]"><p><strong>Matches you:</strong> {p.matched.join(', ')}</p>{p.missing.length > 0 && <p><strong>Not available:</strong> {p.missing.join(', ')}</p>}{p.unknown.length > 0 && <p><strong>Unknown:</strong> {p.unknown.join(', ')}</p>}</div>;

export default function Overview() {
  useTitle('Dashboard');
  const { user } = useSession(), q = useApi<Data>('/me/dashboard');
  return <><PageHeader title={`Welcome, ${user!.name.split(' ')[0]}`}>Your places, reports and contributions.</PageHeader><Load q={q}>{(d) => <div className="grid gap-6">
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Saved places" value={d.savedCount} /><Stat label="Reports sent" value={d.stats.reports} hint={`${d.stats.verifiedReports} confirmed`} /><Stat label="Reviews and posts" value={d.stats.reviews + d.stats.posts} /><Stat label="Reputation" value={user!.reputation} hint="From confirmed reports and helpful votes" /></div>
    {d.completion.percent < 100 && <section className="card p-5"><div className="flex items-baseline justify-between"><h2 className="text-xl">Your profile is {d.completion.percent}% complete</h2><Link className="link" to="/dashboard/profile">Edit profile</Link></div><div aria-hidden className="my-4 h-2 overflow-hidden rounded-full bg-line"><div className="h-full bg-teal-ink" style={{ width: `${d.completion.percent}%` }} /></div><ul className="flex flex-wrap gap-x-6 gap-y-2">{d.completion.steps.map((s) => <li key={s.label} className="flex items-center gap-2">{s.done ? <CheckCircle2 className="size-5 text-teal-ink" aria-hidden /> : <Circle className="size-5 text-control" aria-hidden />}{s.label}<span className="sr-only">{s.done ? ' (done)' : ' (not done)'}</span></li>)}</ul></section>}
    <section><h2 className="mb-4 text-2xl">Recommended for you</h2>{d.recommended.length ? <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{d.recommended.map((p) => <PlaceCard key={p.id} place={p}><Match p={p} /></PlaceCard>)}</div> : <Empty title={user!.accessibilityPreferences?.requirements.length ? 'No recorded matches near you yet' : 'Tell us what you look for'} action={<Link className="btn btn-primary" to="/dashboard/preferences">Open preferences</Link>}>We suggest places from the needs you choose, never from how you use the site.</Empty>}</section>
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title="My reports" to="/dashboard/my-reports">{d.reports.length ? <ul className="grid gap-3">{d.reports.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2"><Link className="font-bold text-navy hover:underline" to={`/dashboard/my-reports?report=${r.id}`}>{reportCategoryLabel(r.category)}{r.location && ` at ${r.location.name}`}</Link><ReportTag status={r.status} /></li>)}</ul> : <p className="text-muted">You have not reported a barrier yet.</p>}</Panel>
      <Panel title={`Notifications${d.unread ? ` (${d.unread} new)` : ''}`} to="/dashboard/notifications">{d.notifications.length ? <ul className="grid gap-3">{d.notifications.map((n) => <li key={n._id}><p className="font-bold text-navy">{n.title}</p><p>{n.message}</p><p className="text-sm text-muted">{timeAgo(n.createdAt)}</p></li>)}</ul> : <p className="text-muted">Nothing new.</p>}</Panel>
      <Panel title="Saved places" to="/dashboard/saved-places">{d.saved.length ? <ul className="grid gap-2">{d.saved.map((p) => <li key={p.id}><Link className="link" to={`/explore/${p.id}`}>{p.name}</Link></li>)}</ul> : <p className="text-muted">Save a place to find it quickly later.</p>}</Panel>
      <Panel title="Recent activity" to="/dashboard/contributions">{d.activity.length ? <ul className="grid gap-3">{d.activity.map((a) => <li key={a._id} className="flex justify-between gap-3"><span>{a.note}<span className="block text-sm text-muted">{timeAgo(a.createdAt)}</span></span><strong>{a.points > 0 ? '+' : ''}{a.points}</strong></li>)}</ul> : <p className="text-muted">Points appear here when a reviewer confirms a report.</p>}</Panel>
    </div></div>}</Load></>;
}
