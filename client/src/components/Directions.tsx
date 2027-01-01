import { LocateFixed, Route as RouteIcon } from 'lucide-react';
import { useState } from 'react';
import { api, qs } from '../lib/api.ts';
import { formatDistance, formatDuration, locate } from '../lib/format.ts';
import type { GeoHit, Place, Route } from '../lib/types.ts';
import { Button, Input, Notice } from './ui.tsx';

export function Directions({ place, onRoute }: { place: Pick<Place, 'lat' | 'lng' | 'name'>; onRoute: (r: Route | null, from?: { lat: number; lng: number }) => void }) {
  const [from, setFrom] = useState(''), [busy, setBusy] = useState<'here' | 'typed' | null>(null), [error, setError] = useState<string>(), [route, setRoute] = useState<Route | null>(null), [origin, setOrigin] = useState('');
  const go = async (kind: 'here' | 'typed') => {
    setBusy(kind); setError(undefined);
    try {
      let start: { lat: number; lng: number }, name = 'your location';
      if (kind === 'here') start = await locate();
      else {
        if (from.trim().length < 2) throw new Error('Type a starting address.');
        const { items } = await api<{ items: GeoHit[] }>(`/geo/search${qs({ q: from })}`);
        if (!items[0]) throw new Error('We could not find that address. Try adding the city.');
        start = items[0]; name = items[0].name;
      }
      const r = await api<Route>(`/geo/route${qs({ fromLat: start.lat, fromLng: start.lng, toLat: place.lat, toLng: place.lng })}`);
      setRoute(r); setOrigin(name); onRoute(r, start);
    } catch (e) { setError((e as Error).message); setRoute(null); onRoute(null); }
    setBusy(null);
  };
  return (
    <div className="grid gap-4">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void go('typed'); }}>
        <Input label="Start from" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Address or landmark, city" error={error} />
        <div className="flex flex-wrap gap-2"><Button type="submit" small busy={busy === 'typed'}><RouteIcon className="size-4" aria-hidden />Get directions</Button><Button variant="outline" small busy={busy === 'here'} onClick={() => go('here')}><LocateFixed className="size-4" aria-hidden />Use my location</Button></div>
      </form>
      <div aria-live="polite">{route && <div className="grid gap-4"><p className="text-lg font-bold text-navy">{formatDistance(route.distance)}, about {formatDuration(route.duration)} from {origin}</p><Notice tone={route.profile === 'foot' ? 'warn' : 'info'}>{route.notice}</Notice>
        <ol className="grid list-decimal gap-2 pl-6">{route.steps.map((s, i) => <li key={i}>{s.text}{s.distance > 0 && <span className="text-muted">, {formatDistance(s.distance)}</span>}</li>)}</ol></div>}</div>
    </div>
  );
}
