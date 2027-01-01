import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { MARKER_LABELS, categoryLabel, type MarkerStatus } from '../../../shared/taxonomy.ts';
import { useSession } from '../lib/session.tsx';
import type { MapPlace } from '../lib/types.ts';

const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const GLYPH: Record<MarkerStatus, string> = {
  verified: svg('<path d="m5 13 4 4L19 7"/>'), partial: svg('<path d="M12 5v8M12 18v.5"/>'), reported: svg('<circle cx="12" cy="12" r="3.500" fill="currentColor"/>'),
  unknown: svg('<path d="M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 18v.5"/>'), barrier: svg('<path d="m7 7 10 10M17 7 7 17"/>'),
};
export type Bounds = [number, number, number, number];
export interface View { bounds: Bounds; zoom: number; center: { lat: number; lng: number } }
export interface Focus { lat: number; lng: number; zoom?: number; bbox?: Bounds; key: string | number }

interface Props {
  places?: MapPlace[]; selectedId?: string | null; onSelect?: (id: string) => void; onView?: (v: View) => void; center: { lat: number; lng: number }; zoom?: number; focus?: Focus | null;
  user?: { lat: number; lng: number } | null; route?: [number, number][] | null; pin?: { lat: number; lng: number } | null; onPick?: (p: { lat: number; lng: number }) => void; className?: string; label: string; scrollZoom?: boolean;
}

export function MapView({ places = [], selectedId, onSelect, onView, center, zoom = 14, focus, user, route, pin, onPick, className = '', label, scrollZoom = true }: Props) {
  const el = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null!), pins = useRef<L.LayerGroup>(null!), extra = useRef<L.LayerGroup>(null!);
  const latest = useRef({ places, selectedId, onSelect, onView, onPick });
  latest.current = { places, selectedId, onSelect, onView, onPick };
  const { display } = useSession();
  const animate = !display.reducedMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const drawn = useRef(new Map<string, L.Marker>());

  /** Groups markers on a 56px grid, then joins groups whose centres are still too close to tap apart. Redrawn on zoom; unchanged markers stay in place so focus is kept. */
  const draw = () => {
    const m = map.current, { places: ps, selectedId: sel } = latest.current;
    const cells = new Map<string, MapPlace[]>(), seen = m.getBounds().pad(0.3);
    for (const p of ps) {
      // A whole city can be thousands of places, so only draw the part being looked at.
      if (p.id !== sel && !seen.contains([p.lat, p.lng])) continue;
      const pt = m.project([p.lat, p.lng]);
      const key = p.id === sel || m.getZoom() >= 18 ? `one:${p.id}` : `${Math.floor(pt.x / 56)}:${Math.floor(pt.y / 56)}`;
      cells.get(key)?.push(p) ?? cells.set(key, [p]);
    }
    let groups = [...cells.values()].map((ps) => { const pts = ps.map((p) => m.project([p.lat, p.lng])); return { ps, fixed: ps[0].id === sel || m.getZoom() >= 18, x: pts.reduce((a, b) => a + b.x, 0) / ps.length, y: pts.reduce((a, b) => a + b.y, 0) / ps.length }; });
    for (let i = 0; i < groups.length; i++) for (let j = 0; j < groups.length; j++) {
      const a = groups[i], b = groups[j];
      if (i === j || a.fixed || b.fixed || Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= 45) continue;
      const n = a.ps.length + b.ps.length;
      groups[i] = { ps: [...a.ps, ...b.ps], fixed: false, x: (a.x * a.ps.length + b.x * b.ps.length) / n, y: (a.y * a.ps.length + b.y * b.ps.length) / n };
      groups = groups.filter((_, k) => k !== j);
      i = -1; break;
    }
    const next = new Map<string, () => L.Marker>();
    for (const { ps: group } of groups) {
      if (group.length === 1) {
        const [p] = group;
        next.set(`${p.id}:${p.markerStatus}:${p.id === sel}`, () => {
          const mk = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: `<div class="pin pin-${p.markerStatus} ${p.id === sel ? 'selected' : ''}">${GLYPH[p.markerStatus]}</div>`, iconSize: [36, 36] }), title: p.name, zIndexOffset: p.id === sel ? 1000 : p.markerStatus === 'barrier' ? 500 : 0 });
          mk.on('click', () => latest.current.onSelect?.(p.id));
          mk.on('add', () => mk.getElement()?.setAttribute('aria-label', `${p.name}, ${categoryLabel(p.category)}. ${MARKER_LABELS[p.markerStatus].label}`));
          return mk;
        });
      } else {
        const lat = group.reduce((s, p) => s + p.lat, 0) / group.length, lng = group.reduce((s, p) => s + p.lng, 0) / group.length;
        next.set(`c:${lat.toFixed(6)}:${lng.toFixed(6)}:${group.length}`, () => {
          const mk = L.marker([lat, lng], { icon: L.divIcon({ className: '', html: `<div class="pin pin-cluster">${group.length}</div>`, iconSize: [44, 44] }) });
          mk.on('click', () => m.setView([lat, lng], Math.min(18, m.getZoom() + 2), { animate }));
          mk.on('add', () => mk.getElement()?.setAttribute('aria-label', `${group.length} places here. Zoom in`));
          return mk;
        });
      }
    }
    for (const [k, mk] of drawn.current) if (!next.has(k)) { mk.remove(); drawn.current.delete(k); }
    for (const [k, make] of next) if (!drawn.current.has(k)) { const mk = make(); mk.addTo(pins.current); drawn.current.set(k, mk); }
  };

  useEffect(() => {
    const m = L.map(el.current!, { center: [center.lat, center.lng], zoom, minZoom: 3, maxZoom: 19, scrollWheelZoom: scrollZoom, zoomAnimation: animate, fadeAnimation: animate, markerZoomAnimation: animate, zoomControl: false });
    L.control.zoom({ position: 'bottomleft' }).addTo(m);
    m.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' }).addTo(m);
    map.current = m;
    pins.current = L.layerGroup().addTo(m);
    extra.current = L.layerGroup().addTo(m);
    const report = () => { const b = m.getBounds(), c = m.getCenter(); latest.current.onView?.({ bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], zoom: m.getZoom(), center: { lat: c.lat, lng: c.lng } }); };
    m.on('moveend', () => { draw(); report(); });
    m.on('click', (e) => latest.current.onPick?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    const size = new ResizeObserver(() => m.invalidateSize({ animate: false }));
    size.observe(el.current!);
    report();
    return () => { size.disconnect(); drawn.current.clear(); m.remove(); };
    // The map is created once. Later changes arrive through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(draw, [places, selectedId]);
  useEffect(() => {
    if (!focus) return;
    if (focus.bbox) map.current.fitBounds([[focus.bbox[1], focus.bbox[0]], [focus.bbox[3], focus.bbox[2]]], { animate, maxZoom: 16 });
    else map.current.setView([focus.lat, focus.lng], focus.zoom ?? Math.max(15, map.current.getZoom()), { animate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key]);
  useEffect(() => {
    extra.current.clearLayers();
    if (user) L.marker([user.lat, user.lng], { icon: L.divIcon({ className: '', html: '<div class="pin pin-user"></div>', iconSize: [22, 22] }), keyboard: false, title: 'Your location' }).addTo(extra.current);
    if (pin) L.marker([pin.lat, pin.lng], { icon: L.divIcon({ className: '', html: `<div class="pin pin-barrier" style="background:#000000">${svg('<circle cx="12" cy="12" r="4"/>')}</div>`, iconSize: [36, 36] }), keyboard: false, title: 'Chosen position' }).addTo(extra.current);
    if (route?.length) {
      L.polyline(route, { color: '#fff', weight: 10 }).addTo(extra.current);
      const line = L.polyline(route, { color: '#000000', weight: 5 }).addTo(extra.current);
      map.current.fitBounds(line.getBounds(), { padding: [40, 40], animate });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.lat, user?.lng, route, pin?.lat, pin?.lng]);

  return <div ref={el} role="region" aria-label={label} className={`h-full w-full ${className}`} />;
}

export const MapLegend = () => (
  <ul className="grid gap-2 text-sm">{(Object.keys(MARKER_LABELS) as MarkerStatus[]).map((k) => (
    <li key={k} className="flex items-start gap-3"><span aria-hidden className={`pin pin-${k} shrink-0`} style={{ animation: 'none' }} dangerouslySetInnerHTML={{ __html: GLYPH[k] }} /><span><strong className="text-navy">{MARKER_LABELS[k].label}.</strong> {MARKER_LABELS[k].description}</span></li>
  ))}</ul>
);
