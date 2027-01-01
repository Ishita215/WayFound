import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { categoryLabel, featureLabel } from '../../../../shared/taxonomy.ts';
import { Stat } from '../../components/Charts.tsx';
import { FeatureChecklist, MarkerTag, PlaceImage } from '../../components/place.tsx';
import { DemoTag, Empty, Load, PageHeader, Pager, Reveal } from '../../components/ui.tsx';
import { useApi } from '../../lib/api.ts';
import { formatDate, useTitle } from '../../lib/format.ts';
import type { Paged, Place } from '../../lib/types.ts';

const STEPS = [['Claim your listing', 'Find your place and tell us how you are connected to it. An administrator checks every claim before giving access.'], ['Describe your facilities', 'Set each facility to available, not available or unknown. Every change is dated and kept in a history.'], ['Answer reports', 'See barriers a reviewer has confirmed, reply to the person who found them, and mark them fixed.'], ['Ask for verification', 'A reviewer checks your information. Your place then shows who checked it and when.']];
export default function Businesses() {
  useTitle('For businesses');
  const [page, setPage] = useState(1), q = useApi<Paged<{ id: string; name: string; category: string; place: Place }>>(`/businesses?page=${page}`, { keep: true });
  return (
    <div>
      <section className="bg-teal"><div className="wrap grid gap-8 py-16 sm:py-24 lg:grid-cols-[1.4fr_1fr] lg:items-end"><div><h1 className="text-4xl font-extrabold text-[#000000] sm:text-6xl">Make your business accessible to everyone.</h1><p className="mt-5 max-w-xl text-lg text-[#000000]">People check before they visit. Tell them what you have, what you do not have yet, and what you are fixing.</p></div><div className="flex flex-wrap gap-3 lg:justify-end"><Link to="/business/profile" className="btn btn-dark">Claim your listing</Link><Link to="/register?type=business" className="btn border-2 border-[#000000] text-[#000000] hover:bg-white/30">Create a business account</Link></div></div></section>
      <section className="wrap py-16"><h2 className="mb-8 text-3xl">How it works</h2><ol className="grid gap-x-10 gap-y-8 md:grid-cols-2">{STEPS.map(([t, d], i) => <li key={t}><Reveal className="flex gap-5 border-t-2 border-navy pt-5"><span aria-hidden className="outlined text-5xl leading-none font-extrabold">{i + 1}</span><div><h3 className="text-xl">{t}</h3><p className="mt-2">{d}</p></div></Reveal></li>)}</ol></section>
      <section className="wrap pb-10"><h2 className="mb-2 text-3xl">Businesses taking part</h2><p className="mb-8 text-muted">Taking part means an owner manages the listing. It is not a sign that the place is accessible.</p>
        <Load q={q}>{(d) => d.items.length ? <><ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{d.items.map((b) => <li key={b.id} className="card relative overflow-hidden hover:border-navy"><PlaceImage place={b.place} className="h-32 w-full" /><div className="grid gap-2 p-5"><div className="flex flex-wrap gap-2"><MarkerTag status={b.place.markerStatus} />{b.place.isDemo && <DemoTag />}</div><h3 className="text-xl"><Link className="after:absolute after:inset-0 hover:underline" to={`/businesses/${b.id}`}>{b.name}</Link></h3><p className="text-muted">{categoryLabel(b.category)}</p></div></li>)}</ul><Pager page={d.page} pages={d.pages} onPage={setPage} /></> : <Empty title="No businesses yet">Yours could be the first.</Empty>}</Load></section>
    </div>
  );
}
interface Detail { id: string; name: string; category: string; description?: string; contact?: { email?: string; phone?: string; website?: string }; statement?: string; approvedAt: string; place: Place; resolved: number; open: number; updates: { at: string; changes: { key: string; from: string; to: string }[] }[] }
export function BusinessPage() {
  const { businessId } = useParams(), q = useApi<Detail>(`/businesses/${businessId}`);
  useTitle(q.data?.name ?? 'Business');
  const word = (s: string) => s.replace('_', ' ');
  return <div className="wrap py-10"><nav aria-label="Breadcrumb" className="mb-5"><Link className="link" to="/businesses">For businesses</Link></nav><Load q={q}>{(b) => <>
    <PageHeader title={b.name} actions={<Link className="btn btn-primary" to={`/explore/${b.place.id}`}>Reviews, reports and directions</Link>}>{categoryLabel(b.category)}{b.place.address && `, ${b.place.address}`}</PageHeader>
    <div className="mb-8 flex flex-wrap gap-2"><MarkerTag status={b.place.markerStatus} />{b.place.isDemo && <DemoTag />}</div>
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem]"><div className="grid content-start gap-8">{b.description && <p className="text-lg">{b.description}</p>}{b.statement && <section><h2 className="mb-2 text-2xl">What the business says about access</h2><p>{b.statement}</p></section>}<section><h2 className="mb-4 text-2xl">Facilities</h2><FeatureChecklist compact features={b.place.features} /></section>
      <section><h2 className="mb-4 text-2xl">Recent changes by the business</h2>{b.updates.length ? <ul className="grid gap-3">{b.updates.map((u, i) => <li key={i} className="card p-4"><p className="font-bold text-navy">{formatDate(u.at)}</p><ul>{u.changes.map((c) => <li key={c.key}>{featureLabel(c.key)}: {word(c.from)} to {word(c.to)}</li>)}</ul></li>)}</ul> : <p className="text-muted">No changes yet.</p>}</section></div>
      <aside className="grid content-start gap-4"><Stat label="Barriers fixed" value={b.resolved} /><Stat label="Confirmed barriers still open" value={b.open} />{(b.contact?.phone || b.contact?.email || b.contact?.website) && <div className="card grid gap-2 p-5"><h2 className="text-lg">Contact</h2>{b.contact.phone && <a className="link" href={`tel:${b.contact.phone}`}>{b.contact.phone}</a>}{b.contact.email && <a className="link break-all" href={`mailto:${b.contact.email}`}>{b.contact.email}</a>}{b.contact.website && <a className="link break-all" rel="noreferrer nofollow" href={b.contact.website}>{b.contact.website}</a>}</div>}</aside></div></>}</Load></div>;
}
