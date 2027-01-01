import { useEffect, useState } from 'react';

const d = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
export const formatDate = (v?: string | Date | null) => (v ? d.format(new Date(v)) : 'Unknown date');
const rel = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
export function timeAgo(v: string) {
  const s = (new Date(v).getTime() - Date.now()) / 1000, a = Math.abs(s);
  if (a < 60) return 'just now';
  if (a < 3600) return rel.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rel.format(Math.round(s / 3600), 'hour');
  if (a < 2592000) return rel.format(Math.round(s / 86400), 'day');
  return formatDate(v);
}
export const formatDistance = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
export const formatDuration = (s: number) => (s < 3570 ? `${Math.max(1, Math.round(s / 60))} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const today = () => { const t = new Date(); return new Date(t.getTime() - t.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };

export function useDebounced<T>(value: T, ms = 300) {
  const [v, set] = useState(value);
  useEffect(() => { const t = setTimeout(() => set(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
export function useTitle(title: string) {
  useEffect(() => { document.title = title === 'EVERYONE' ? 'EVERYONE: know before you go' : `${title} | EVERYONE`; }, [title]);
}
export function locate(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser cannot share your location.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'Location access is blocked. You can search for a city instead.' : 'We could not find your location. You can search for a city instead.')),
      { timeout: 10_000, maximumAge: 300_000 },
    );
  });
}
