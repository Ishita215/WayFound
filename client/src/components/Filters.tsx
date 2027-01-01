import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CATEGORIES, FEATURES, FEATURE_GROUPS, FEATURE_GROUP_LABELS, MARKER_LABELS, MARKER_STATUSES } from '../../../shared/taxonomy.ts';
import { Button, Choice } from './ui.tsx';

export interface FilterState { category: string[]; features: string[]; status: string[] }
export const filtersFrom = (p: URLSearchParams): FilterState => { const l = (k: string) => (p.get(k) ?? '').split(',').filter(Boolean); return { category: l('category'), features: l('features'), status: l('status') }; };
export const filterCount = (f: FilterState) => f.category.length + f.features.length + f.status.length;

export function Filters({ value: outer, onChange: tell, startOpen = false }: { value: FilterState; onChange: (f: FilterState) => void; startOpen?: boolean }) {
  // Kept here as well as in the address, so a box ticks at once while the page is still updating.
  const [value, setValue] = useState(outer), key = JSON.stringify(outer);
  useEffect(() => setValue(JSON.parse(key)), [key]);
  const onChange = (f: FilterState) => { setValue(f); tell(f); };
  const [open, setOpen] = useState(startOpen), n = filterCount(value);
  const toggle = (k: keyof FilterState, v: string) => onChange({ ...value, [k]: value[k].includes(v) ? value[k].filter((x) => x !== v) : [...value[k], v] });
  const group = (title: string, k: keyof FilterState, items: { key: string; label: string }[], openByDefault = false) => (
    <details key={title} open={openByDefault || items.some((i) => value[k].includes(i.key))} className="group/d border-t border-line py-1">
      <summary className="flex min-h-11 list-none items-center justify-between font-bold text-navy [&::-webkit-details-marker]:hidden">{title}<ChevronDown className="size-5 transition-transform group-open/d:rotate-180" aria-hidden /></summary>
      <fieldset className="grid gap-2 pb-3"><legend className="sr-only">{title}</legend>{items.map((i) => <Choice key={i.key} checked={value[k].includes(i.key)} onChange={() => toggle(k, i.key)}>{i.label}</Choice>)}</fieldset>
    </details>
  );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" small aria-expanded={open} aria-controls="filter-panel" onClick={() => setOpen(!open)}><SlidersHorizontal className="size-4" aria-hidden />Filters{n > 0 && ` (${n} on)`}</Button>
        {n > 0 && <Button variant="ghost" small onClick={() => onChange({ category: [], features: [], status: [] })}>Clear filters</Button>}
      </div>
      <div id="filter-panel" hidden={!open} className="mt-3">
        <p className="mb-2 text-sm text-muted">Facility filters show places where the facility is recorded as available. Places with unknown details are left out.</p>
        {FEATURE_GROUPS.map((g) => group(FEATURE_GROUP_LABELS[g], 'features', FEATURES.filter((f) => f.group === g), g === 'physical'))}
        {group('Type of place', 'category', CATEGORIES.map((c) => ({ key: c.key, label: c.plural })))}
        {group('Information status', 'status', MARKER_STATUSES.map((s) => ({ key: s, label: MARKER_LABELS[s].label })))}
      </div>
    </div>
  );
}
