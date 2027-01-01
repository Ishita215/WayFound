import { LocateFixed } from 'lucide-react';
import { useState } from 'react';
import { REQUIREMENTS } from '../../../shared/taxonomy.ts';
import { api, qs } from '../lib/api.ts';
import { locate } from '../lib/format.ts';
import { useSession } from '../lib/session.tsx';
import type { GeoHit, User } from '../lib/types.ts';
import { Button, Choice, Choices, Input, Segmented, Select, Switch, useToast } from './ui.tsx';

export function useSavePreferences() {
  const { setUser } = useSession(), toast = useToast();
  return async (body: Record<string, unknown>, message?: string) => {
    try { const r = await api<{ user: User }>('/me/preferences', { method: 'PATCH', body }); setUser(r.user); if (message) toast(message); return true; } catch (e) { toast((e as Error).message, 'error'); return false; }
  };
}
/** Optional needs, used to put fitting places first. */
export const Requirements = ({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) => (
  <Choices legend="What do you look for in a place?" hint="Optional and private. We use these to order recommendations, and only you can see them.">{REQUIREMENTS.map((r) => <Choice key={r.key} checked={value.includes(r.key)} onChange={(e) => onChange(e.target.checked ? [...value, r.key] : value.filter((x) => x !== r.key))}>{r.label}</Choice>)}</Choices>
);
export function DisplaySettings() {
  const { display, setDisplay } = useSession();
  return <div><div className="flex flex-wrap items-center justify-between gap-3 py-3"><span className="font-bold text-navy">Text size</span><Segmented label="Text size" value={display.textSize} onChange={(textSize) => setDisplay({ textSize })} options={[{ value: 'default', label: 'Normal' }, { value: 'large', label: 'Large' }, { value: 'larger', label: 'Larger' }]} /></div>
    <Switch label="High contrast" hint="Black text, white backgrounds and strong borders." checked={display.highContrast} onChange={(highContrast) => setDisplay({ highContrast })} /><Switch label="Reduced motion" hint="Stops animations, including the character on the front page." checked={display.reducedMotion} onChange={(reducedMotion) => setDisplay({ reducedMotion })} />
    <Switch label="Underline all links" hint="Makes links easy to find without relying on colour." checked={display.underlineLinks} onChange={(underlineLinks) => setDisplay({ underlineLinks })} /><Switch label="Stronger focus outline" hint="Shows more clearly where you are when you use a keyboard." checked={display.strongFocus} onChange={(strongFocus) => setDisplay({ strongFocus })} /></div>;
}
type Loc = NonNullable<User['locationPreferences']>;
export function HomeArea({ value, onChange }: { value: Loc | undefined; onChange: (v: Loc | null) => void }) {
  const [city, setCity] = useState(value?.city ?? ''), [error, setError] = useState<string>(), [busy, setBusy] = useState(false);
  const find = async () => {
    setBusy(true); setError(undefined);
    try { const { items } = await api<{ items: GeoHit[] }>(`/geo/search${qs({ q: city })}`); if (!items[0]) throw new Error('We could not find that place.'); setCity(items[0].name); onChange({ city: items[0].name, lat: items[0].lat, lng: items[0].lng, radiusKm: value?.radiusKm ?? 10 }); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return <div className="grid gap-4"><form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void find(); }}><Input className="min-w-52 flex-1" label="City or area" value={city} onChange={(e) => setCity(e.target.value)} error={error} /><Button type="submit" variant="dark" busy={busy}>Set area</Button><Button variant="outline" onClick={async () => { try { const p = await locate(); setCity('My location'); onChange({ city: 'My location', lat: Number(p.lat.toFixed(2)), lng: Number(p.lng.toFixed(2)), radiusKm: value?.radiusKm ?? 10 }); } catch (e) { setError((e as Error).message); } }}><LocateFixed className="size-4" aria-hidden />Use my location</Button></form>
    {value?.lat !== undefined ? <div className="flex flex-wrap items-end gap-3"><p role="status" className="flex-1 font-semibold">Recommendations are for {value.city || 'your area'}.</p><Select label="Distance" className="w-36" value={value.radiusKm ?? 10} onChange={(e) => onChange({ ...value, radiusKm: Number(e.target.value) })}>{[2, 5, 10, 25, 50].map((n) => <option key={n} value={n}>{n} km</option>)}</Select><Button variant="ghost" onClick={() => { setCity(''); onChange(null); }}>Remove</Button></div> : <p className="text-muted">No area set. We round your location to about 1 km before we save it.</p>}</div>;
}
export function NotificationSettings({ value, onChange }: { value: User['notificationSettings']; onChange: (v: User['notificationSettings']) => void }) {
  const row = (k: keyof User['notificationSettings'], label: string, hint: string) => <Switch label={label} hint={hint} checked={value[k]} onChange={(v) => onChange({ ...value, [k]: v })} />;
  return <div>{row('reports', 'My reports', 'When the status of a report changes.')}{row('community', 'Community', 'When someone comments on your post.')}{row('business', 'Business', 'Claims, verification and confirmed barriers.')}{row('email', 'Also send by email', 'For reports and business updates.')}</div>;
}
