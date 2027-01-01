import { motion } from 'framer-motion';
import { useId, useState } from 'react';

const short = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const day = (d: string) => short.format(new Date(`${d}T00:00:00Z`));

/** One measure over time. Arrow keys and the pointer move the crosshair, and the same numbers are in a table. */
export function LineChart({ data, title, unit }: { data: { day: string; count: number }[]; title: string; unit: string }) {
  const id = useId(), [at, setAt] = useState<number | null>(null);
  const W = 640, H = 200, L = 36, B = 26, T = 12, R = 10, top = Math.max(4, ...data.map((d) => d.count)), max = Math.ceil(top / 4) * 4;
  const x = (i: number) => L + (i / Math.max(1, data.length - 1)) * (W - L - R), y = (v: number) => T + (1 - v / max) * (H - T - B);
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.count)}`).join('');
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <figure className="card p-5">
      <figcaption id={id} className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><span className="font-bold text-navy">{title}</span><span className="text-muted" aria-live="off">{at === null ? `${total.toLocaleString()} ${unit} in ${data.length} days` : `${data[at].count.toLocaleString()} ${unit} on ${day(data[at].day)}`}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-labelledby={id} tabIndex={0} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.min(data.length - 1, Math.max(0, Math.round((((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * (data.length - 1))))); }}
        onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setAt((a) => Math.min(data.length - 1, Math.max(0, (a ?? data.length) + (e.key === 'ArrowRight' ? 1 : -1)))); } }}>
        {[0, max / 2, max].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="var(--color-muted)">{v}</text></g>)}
        <text x={L} y={H - 6} fontSize="12" fill="var(--color-muted)">{day(data[0].day)}</text><text x={W - R} y={H - 6} fontSize="12" textAnchor="end" fill="var(--color-muted)">{day(data.at(-1)!.day)}</text>
        <motion.path d={line} fill="none" stroke="var(--color-teal-ink)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 0.8 }} />
        {at !== null && <><line x1={x(at)} x2={x(at)} y1={T} y2={H - B} stroke="var(--color-control)" /><circle cx={x(at)} cy={y(data[at].count)} r="5" fill="var(--color-teal-ink)" stroke="var(--color-surface)" strokeWidth="2" /></>}
      </svg>
      <details className="mt-2"><summary className="link inline-flex min-h-10 items-center text-sm">Show as a table</summary><div className="max-h-56 overflow-y-auto" tabIndex={0} role="region" aria-label={`${title}, table`}><table className="table"><thead><tr><th scope="col">Date</th><th scope="col">{title}</th></tr></thead><tbody>{data.map((d) => <tr key={d.day}><td>{day(d.day)}</td><td>{d.count}</td></tr>)}</tbody></table></div></details>
    </figure>
  );
}
/** Labelled bars. Every value is printed, so nothing depends on hovering or colour. */
export function BarList({ title, data, empty = 'Nothing to show yet.' }: { title: string; data: { label: string; count: number }[]; empty?: string }) {
  const max = Math.max(1, ...data.map((d) => d.count)), all = data.every((d) => !d.count);
  return (
    <figure className="card p-5"><figcaption className="mb-4 font-bold text-navy">{title}</figcaption>
      {all ? <p className="text-muted">{empty}</p> : <ul className="grid gap-3">{data.map((d) => <li key={d.label} className="group"><div className="mb-1 flex justify-between gap-3"><span>{d.label}</span><span className="font-bold tabular-nums">{d.count.toLocaleString()}</span></div>
        <div aria-hidden className="h-2.5"><motion.div className="h-full rounded-r bg-teal-ink group-hover:bg-navy" initial={{ width: 0 }} whileInView={{ width: `${(d.count / max) * 100}%` }} viewport={{ once: true }} transition={{ duration: 0.6 }} /></div></li>)}</ul>}
    </figure>
  );
}
export const Stat = ({ label, value, hint, children }: { label: string; value: string | number; hint?: string; children?: React.ReactNode }) => (
  <div className="card p-5"><p className="font-semibold text-muted">{label}</p><p className="mt-1 text-3xl font-extrabold text-navy tabular-nums">{typeof value === 'number' ? value.toLocaleString() : value}</p>{hint && <p className="mt-1 text-sm text-muted">{hint}</p>}{children}</div>
);
