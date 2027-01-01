import { animate, useInView } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { PostCard } from '../../components/PostCard.tsx';
import { Empty, Load, PageHeader } from '../../components/ui.tsx';
import { useApi } from '../../lib/api.ts';
import { useTitle } from '../../lib/format.ts';
import type { Paged, Post } from '../../lib/types.ts';

function Counter({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null), seen = useInView(ref, { once: true }), [n, set] = useState(0);
  useEffect(() => { if (!seen) return; const still = document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches; if (still) { set(value); return; } const c = animate(0, value, { duration: 1.1, ease: 'easeOut', onUpdate: (v) => set(Math.round(v)) }); return () => c.stop(); }, [seen, value]);
  return <span ref={ref}><span aria-hidden>{n.toLocaleString()}</span><span className="sr-only">{value.toLocaleString()}</span></span>;
}

export default function Impact() {
  useTitle('Our impact');
  const stats = useApi<{ locations: number; contributions: number; reports: number; verified: number; confirmed: number }>('/stats'), posts = useApi<Paged<Post>>('/community?limit=3&sort=recent');
  return (
    <div className="wrap py-12">
      <PageHeader title="Our impact">Members report barriers, reviewers check them, and only confirmed reports change the map.</PageHeader>
      <section aria-label="Platform statistics"><Load q={stats} skeleton={<div className="skeleton h-28" />}>{(s) => (
        <><dl className="grid grid-cols-2 gap-x-6 gap-y-8 border-y-2 border-navy py-8 lg:grid-cols-4">{([['Locations mapped', s.locations], ['Community contributions', s.contributions], ['Accessibility reports', s.reports], ['Verified locations', s.verified]] as const).map(([label, v]) => <div key={label} className="flex flex-col-reverse justify-end"><dt className="font-semibold text-muted">{label}</dt><dd className="text-4xl font-extrabold text-navy tabular-nums sm:text-6xl"><Counter value={v} /></dd></div>)}</dl><p className="mt-3 text-sm text-muted">Counted live from our database. Demo records are left out.</p></>
      )}</Load></section>
      <section className="mt-16"><h2 className="mb-4 text-3xl">From the community</h2>
        {stats.data && <p className="mb-6 text-lg"><strong className="text-navy">{stats.data.confirmed.toLocaleString()}</strong> {stats.data.confirmed === 1 ? 'report has' : 'reports have'} been confirmed by a reviewer so far.</p>}
        <Load q={posts}>{(d) => d.items.length ? <div className="grid gap-5 lg:grid-cols-3">{d.items.map((p) => <PostCard key={p.id} post={p} />)}</div> : <Empty title="No discussions yet" action={<Link className="btn btn-primary" to="/community">Start one</Link>}>Be the first to share an experience or ask a question.</Empty>}</Load>
        <Link to="/community" className="btn btn-primary mt-8">Join the community</Link></section>
    </div>
  );
}
