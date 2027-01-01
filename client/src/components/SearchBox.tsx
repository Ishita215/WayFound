import { Building, Loader2, MapPin, Search, Tag } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { CATEGORIES, FEATURES, categoryLabel } from '../../../shared/taxonomy.ts';
import { qs, useApi } from '../lib/api.ts';
import { useDebounced } from '../lib/format.ts';
import type { Paged, Place } from '../lib/types.ts';

export type Pick = { type: 'place'; id: string; name: string; place: Place } | { type: 'category'; key: string; label: string } | { type: 'feature'; key: string; label: string } | { type: 'text'; q: string } | { type: 'area'; q: string };

/** Combobox following the ARIA pattern: arrow keys move, Enter chooses, Escape closes. */
export function SearchBox({ onPick, label = 'Where do you want to go?', placeholder = 'A place, city, category or facility', large, placesOnly, initial = '' }: { onPick: (p: Pick) => void; label?: string; placeholder?: string; large?: boolean; placesOnly?: boolean; initial?: string }) {
  const id = useId(), [text, setText] = useState(initial), [open, setOpen] = useState(false), [active, setActive] = useState(-1);
  const q = useDebounced(text.trim(), 220);
  const found = useApi<Paged<Place>>(q.length >= 2 && open ? `/locations${qs({ q, limit: 5 })}` : null, { keep: true });
  const options = useMemo(() => {
    const t = text.trim().toLowerCase();
    if (t.length < 2) return [];
    const list: { pick: Pick; label: string; detail: string; icon: typeof MapPin }[] = [];
    if (!placesOnly) {
      for (const c of CATEGORIES) if (c.plural.toLowerCase().includes(t) || c.label.toLowerCase().includes(t)) list.push({ pick: { type: 'category', key: c.key, label: c.plural }, label: c.plural, detail: 'Type of place', icon: Building });
      for (const f of FEATURES) if (f.label.toLowerCase().includes(t)) list.push({ pick: { type: 'feature', key: f.key, label: f.label }, label: f.label, detail: 'Facility', icon: Tag });
    }
    for (const p of found.data?.items ?? []) list.push({ pick: { type: 'place', id: p.id, name: p.name, place: p }, label: p.name, detail: [categoryLabel(p.category), p.address || p.city].filter(Boolean).join(', '), icon: MapPin });
    const all = list.slice(0, 8);
    if (!placesOnly) all.push({ pick: { type: 'area', q: text.trim() }, label: `Go to "${text.trim()}" on the map`, detail: 'City or area', icon: MapPin });
    return all;
  }, [text, found.data, placesOnly]);
  const choose = (p: Pick) => { setOpen(false); setActive(-1); if (p.type === 'place') setText(p.name); onPick(p); };
  const shown = open && text.trim().length >= 2;
  return (
    <form role="search" className="relative w-full" onSubmit={(e) => { e.preventDefault(); if (active >= 0 && options[active]) choose(options[active].pick); else if (placesOnly) { if (options[0]) choose(options[0].pick); } else choose({ type: 'text', q: text.trim() }); }}>
      <label htmlFor={id} className={large ? 'mb-2 block font-bold text-navy' : 'mb-1.5 block font-bold text-navy'}>{label}</label>
      <div className={`flex items-center gap-2 rounded-2xl border-2 border-navy bg-surface ${large ? 'p-1.5 pl-4' : 'p-1 pl-3'}`}>
        <Search className="size-5 shrink-0" aria-hidden />
        <input id={id} role="combobox" aria-expanded={shown} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined} autoComplete="off" value={text} placeholder={placeholder}
          onChange={(e) => { setText(e.target.value); setOpen(true); setActive(-1); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); setActive((a) => (options.length ? (a + (e.key === 'ArrowDown' ? 1 : -1) + options.length + (a < 0 && e.key === 'ArrowUp' ? 1 : 0)) % options.length : -1)); }
            if (e.key === 'Escape') { setOpen(false); setActive(-1); }
          }} className="min-h-11 w-full min-w-0 bg-transparent placeholder:text-muted" />
        {!placesOnly && <button className="btn btn-primary shrink-0">Search</button>}
      </div>
      <ul id={`${id}-list`} role="listbox" aria-label="Suggestions" hidden={!shown} className="card absolute inset-x-0 top-full z-[900] mt-2 max-h-96 overflow-y-auto p-2 shadow-lg">
        {options.map((o, i) => (
          <li key={`${o.label}-${i}`} id={`${id}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o.pick)} onMouseEnter={() => setActive(i)} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${i === active ? 'bg-teal-soft' : ''}`}>
            <o.icon className="size-5 shrink-0 text-teal-ink" aria-hidden /><span className="min-w-0"><span className="block truncate font-bold text-navy">{o.label}</span><span className="block truncate text-sm text-muted">{o.detail}</span></span>
          </li>
        ))}
        {found.isFetching && <li role="presentation" className="flex items-center gap-2 px-3 py-2 text-muted"><Loader2 className="size-4 animate-spin" aria-hidden />Searching</li>}
        {placesOnly && !found.isFetching && !options.length && <li role="presentation" className="px-3 py-2 text-muted">No places match. Load the area on the map first.</li>}
      </ul>
    </form>
  );
}
/** Where a chosen suggestion leads when the search is not on the map itself. */
export const pickUrl = (p: Pick) => p.type === 'place' ? `/explore/${p.id}` : p.type === 'category' ? `/explore?category=${p.key}` : p.type === 'feature' ? `/explore?features=${p.key}` : p.type === 'area' ? `/accessibility-map${qs({ area: p.q })}` : `/explore${qs({ q: p.q })}`;
