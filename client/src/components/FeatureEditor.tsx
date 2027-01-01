import { FEATURES, FEATURE_GROUPS, FEATURE_GROUP_LABELS, FEATURE_STATUSES, FEATURE_STATUS_LABELS, type FeatureStatus, type FeatureValue } from '../../../shared/taxonomy.ts';

export type Draft = Record<string, { status: FeatureStatus; note: string }>;
export const toDraft = (fs: FeatureValue[]): Draft => Object.fromEntries(FEATURES.map((f) => { const x = fs.find((y) => y.key === f.key); return [f.key, { status: x?.status ?? 'unknown', note: x?.note ?? '' }]; }));
export const changed = (a: Draft, b: Draft) => Object.keys(b).filter((k) => a[k].status !== b[k].status || a[k].note !== b[k].note).map((key) => ({ key, ...b[key] }));
export function FeatureEditor({ value, onChange }: { value: Draft; onChange: (d: Draft) => void }) {
  return <div className="grid gap-8">{FEATURE_GROUPS.map((g) => <section key={g}><h3 className="mb-2 text-xl">{FEATURE_GROUP_LABELS[g]}</h3>{FEATURES.filter((f) => f.group === g).map((f) => { const v = value[f.key], set = (p: Partial<typeof v>) => onChange({ ...value, [f.key]: { ...v, ...p } }); return (
    <fieldset key={f.key} className="grid items-center gap-3 border-t border-line py-3 xl:grid-cols-[13rem_auto_1fr]"><legend className="float-left font-semibold xl:contents"><span>{f.label}</span></legend><div className="flex flex-wrap gap-1.5">{FEATURE_STATUSES.map((s) => <label key={s} className="choice min-h-10 px-3 py-1 text-sm"><input type="radio" name={`feature-${f.key}`} checked={v.status === s} onChange={() => set({ status: s })} />{FEATURE_STATUS_LABELS[s]}</label>)}</div><input className="input" aria-label={`Note about ${f.label.toLowerCase()}, optional`} placeholder="Note (optional)" maxLength={300} value={v.note} onChange={(e) => set({ note: e.target.value })} /></fieldset>
  ); })}</section>)}</div>;
}
