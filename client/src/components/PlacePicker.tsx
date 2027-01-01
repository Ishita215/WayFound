import { useState } from 'react';
import { api, qs, useConfig } from '../lib/api.ts';
import type { GeoHit } from '../lib/types.ts';
import { MapView, type Focus } from './MapView.tsx';
import { Button, FieldError, Input } from './ui.tsx';

/** Position by address search, by clicking the map, or by typing coordinates. */
export function PositionPicker({ value, onChange, search, error }: { value: { lat: number; lng: number } | null; onChange: (p: { lat: number; lng: number }) => void; search: string; error?: string }) {
  const config = useConfig(), [focus, setFocus] = useState<Focus | null>(null), [note, setNote] = useState<string>(), [busy, setBusy] = useState(false);
  const find = async () => { setBusy(true); setNote(undefined); try { const { items } = await api<{ items: GeoHit[] }>(`/geo/search${qs({ q: search })}`); if (!items[0]) setNote('We could not find that address. Choose the spot on the map.'); else { onChange({ lat: items[0].lat, lng: items[0].lng }); setFocus({ lat: items[0].lat, lng: items[0].lng, zoom: 17, key: Date.now() }); } } catch (e) { setNote((e as Error).message); } setBusy(false); };
  const type = (k: 'lat' | 'lng', v: string) => { const n = Number(v); if (v !== '' && Number.isFinite(n) && Math.abs(n) <= (k === 'lat' ? 90 : 180)) onChange({ lat: value?.lat ?? 0, lng: value?.lng ?? 0, [k]: n }); };
  return <fieldset className="grid gap-3"><legend className="mb-1 font-bold text-navy">Position</legend><p className="text-sm text-muted">Find it from the address, then choose the map to move it to the entrance.</p><Button variant="outline" small busy={busy} disabled={search.trim().length < 5} className="justify-self-start" onClick={find}>Find the address</Button><p role="status" className="text-sm">{note}</p>
    {config && <div className="h-72 overflow-hidden rounded-2xl border border-control"><MapView label="Choose a position. You can also type coordinates below." center={value ?? config.defaultCenter} zoom={value ? 16 : 12} pin={value} onPick={onChange} focus={focus} scrollZoom={false} /></div>}
    <div className="grid grid-cols-2 gap-4"><Input key={`a${value?.lat}`} label="Latitude" inputMode="decimal" defaultValue={value?.lat.toFixed(6) ?? ''} onBlur={(e) => type('lat', e.target.value)} /><Input key={`o${value?.lng}`} label="Longitude" inputMode="decimal" defaultValue={value?.lng.toFixed(6) ?? ''} onBlur={(e) => type('lng', e.target.value)} /></div><FieldError text={error} /></fieldset>;
}
