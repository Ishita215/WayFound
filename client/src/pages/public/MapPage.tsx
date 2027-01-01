import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, DownloadCloud, Flag, Layers, List, LocateFixed, Map as MapIcon, Route as RouteIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { categoryLabel, reportCategoryLabel } from '../../../../shared/taxonomy.ts';
import { Directions } from '../../components/Directions.tsx';
import { Filters, filtersFrom } from '../../components/Filters.tsx';
import { MapLegend, MapView, type Focus, type View } from '../../components/MapView.tsx';
import { ReportDialog, ReviewDialog } from '../../components/ReportForm.tsx';
import { FeatureChecklist, Gallery, MarkerTag, Rating, ReportTag, SaveButton } from '../../components/place.tsx';
import { SearchBox } from '../../components/SearchBox.tsx';
import { Button, DemoTag, Empty, Load, Notice, Segmented, Skeletons, useToast } from '../../components/ui.tsx';
import { api, qs, refresh, useApi, useConfig } from '../../lib/api.ts';
import { formatDate, formatDistance, locate, plural, useDebounced, useTitle } from '../../lib/format.ts';
import type { GeoHit, Place, PlaceDetail, Route } from '../../lib/types.ts';

const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => { const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * 6371; };

export default function MapPage() {
  useTitle('Accessibility map');
  const config = useConfig();
  return config ? <MapApp start={config.defaultCenter} /> : <div className="grid h-[70dvh] p-6"><Skeletons n={1} className="h-full" /></div>;
}

function MapApp({ start }: { start: { city: string; lat: number; lng: number } }) {
  const [params, setParams] = useSearchParams(), toast = useToast(), filters = filtersFrom(params), placeId = params.get('place');
  const [view, setView] = useState<View>(), [focus, setFocus] = useState<Focus | null>(null), [me, setMe] = useState<{ lat: number; lng: number } | null>(null), [route, setRoute] = useState<Route | null>(null), [mobile, setMobile] = useState<'map' | 'list'>('map'), [legend, setLegend] = useState(false), [loading, setLoading] = useState(false), [note, setNote] = useState(params.has('report') ? 'Choose the place, then select Report an issue' : '');
  const n = useRef(0), panel = useRef<HTMLDivElement>(null);
  const fly = (f: Omit<Focus, 'key'>) => setFocus({ ...f, key: ++n.current });
  const patch = (next: Record<string, unknown>) => setParams((p) => qs({ ...Object.fromEntries(p), ...next }).slice(1), { replace: next.place === undefined });
  const bbox = useDebounced(view?.bounds.map((x) => x.toFixed(4)).join(','), 250);
  const markers = useApi<{ total: number; items: Place[] }>(bbox ? `/locations/markers${qs({ bbox, ...filters })}` : null, { keep: true });
  const detail = useApi<PlaceDetail>(placeId ? `/locations/${placeId}` : null);

  const goTo = async (q: string) => {
    setNote(`Looking for ${q}`);
    try { const { items } = await api<{ items: GeoHit[] }>(`/geo/search${qs({ q })}`); if (!items[0]) { setNote(''); return toast(`We could not find "${q}".`, 'error'); } fly({ ...items[0] }); setNote(`Showing ${items[0].name}`); } catch (e) { setNote(''); toast((e as Error).message, 'error'); }
  };
  useEffect(() => { const area = params.get('area'); if (area) { void goTo(area); patch({ area: undefined }); } }, [params.get('area')]); // eslint-disable-line
  useEffect(() => { if (detail.data && detail.data.id === placeId) { fly({ lat: detail.data.lat, lng: detail.data.lng, zoom: 17 }); panel.current?.scrollTo({ top: 0 }); } setRoute(null); }, [detail.data?.id, placeId]); // eslint-disable-line

  const select = (id: string | null) => { patch({ place: id ?? '', directions: undefined }); if (id) setMobile('list'); };
  const load = async () => {
    // One request covers about 10 km, so a wider view zooms in to its centre first.
    const { center: c, bounds: [w, s, e, n] } = view!, x = Math.min((e - w) / 2, 0.05), y = Math.min((n - s) / 2, 0.05);
    if (view!.zoom < 13) fly({ ...c, zoom: 14 });
    setLoading(true); setNote('Loading places from OpenStreetMap. This can take up to a minute.');
    try { const r = await api<{ imported: number; cached: boolean }>('/locations/import-area', { body: { bbox: [c.lng - x, c.lat - y, c.lng + x, c.lat + y] } }); setNote(r.cached ? 'This area is already up to date.' : `Loaded ${plural(r.imported, 'place')}.`); await refresh('/locations', '/stats'); } catch (e) { setNote((e as Error).message); }
    setLoading(false);
  };
  const near = async () => { try { const p = await locate(); setMe(p); fly({ ...p, zoom: 15 }); } catch (e) { toast((e as Error).message, 'error'); } };
  const from = me ?? view?.center ?? start;
  const items = [...(markers.data?.items ?? [])].sort((a, b) => km(from, a) - km(from, b));
  const shown = detail.data && placeId && !items.some((p) => p.id === placeId) ? [...items, detail.data] : items;

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-4.5rem)] lg:flex-row">
      <h1 className="sr-only">Accessibility map</h1>
      <div className="border-b border-line bg-surface p-3 lg:hidden"><Segmented label="Show" value={mobile} onChange={setMobile} options={[{ value: 'map', label: 'Map', icon: MapIcon }, { value: 'list', label: placeId ? 'Details' : 'List', icon: List }]} /></div>
      <div ref={panel} className={`${mobile === 'list' ? '' : 'hidden'} z-20 bg-surface lg:block lg:w-[27rem] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-line`}>
        <AnimatePresence mode="wait" initial={false}>
          {placeId ? (
            <motion.div key="detail" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="p-5"><Button variant="ghost" small className="mb-3 -ml-3" onClick={() => select(null)}><ArrowLeft className="size-4" aria-hidden />All places</Button><Load q={detail}>{(p) => <Detail p={p} startDirections={params.get('directions') === '1'} onRoute={(r, f) => { setRoute(r); if (f) setMe(f); if (r) setMobile('map'); }} />}</Load></motion.div>
          ) : (
            <motion.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }} className="grid gap-4 p-5">
              <SearchBox onPick={(p) => { if (p.type === 'place') select(p.id); else if (p.type === 'category') patch({ category: p.key }); else if (p.type === 'feature') patch({ features: [...new Set([...filters.features, p.key])] }); else if (p.q) void goTo(p.q); }} />
              <Filters value={filters} onChange={(f) => patch({ ...f })} />
              <div role="status"><h2 className="text-lg">{markers.data ? `${plural(markers.data.total, 'place')} on this map` : 'Loading places'}</h2></div>
              {markers.data && markers.data.total > items.length && <p className="text-sm text-muted">Showing the {items.length} with the most information. Zoom in for the rest.</p>}
              {markers.data && !items.length && <Empty title="No places here yet">Choose "Load this area" to bring in places from OpenStreetMap, or clear the filters.</Empty>}
              <ul className="grid gap-2">{items.slice(0, 60).map((p) => <li key={p.id}><button onClick={() => select(p.id)} className="card w-full p-4 text-left transition-colors hover:border-navy hover:bg-teal-soft"><span className="flex items-baseline justify-between gap-3"><span className="font-bold text-navy">{p.name}</span><span className="shrink-0 text-sm text-muted">{formatDistance(km(from, p) * 1000)}</span></span><span className="mb-2 block text-sm text-muted">{categoryLabel(p.category)}{p.address && `, ${p.address}`}</span><span className="flex flex-wrap gap-2"><MarkerTag status={p.markerStatus} />{p.isDemo && <DemoTag />}</span></button></li>)}</ul>
              {items.length > 60 && <p className="text-sm text-muted">The closest 60 are listed. Zoom in, or see <Link className="link" to={`/explore${qs({ ...filters })}`}>all places as a list</Link>.</p>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className={`${mobile === 'map' ? '' : 'hidden'} relative h-[calc(100dvh-8.5rem)] lg:block lg:h-full lg:flex-1`}>
        <MapView label="Accessibility map. Every place is also in the list beside it." center={start} places={shown} selectedId={placeId} onSelect={select} onView={setView} focus={focus} user={me} route={route?.geometry} />
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex flex-wrap items-start gap-2 *:pointer-events-auto">
          <Button variant="dark" small onClick={near}><LocateFixed className="size-4" aria-hidden />Near me</Button>
          <Button variant="outline" small aria-expanded={legend} onClick={() => setLegend(!legend)}><Layers className="size-4" aria-hidden />What the markers mean</Button>
          <Button small busy={loading} disabled={!view} onClick={load}><DownloadCloud className="size-4" aria-hidden />Load this area</Button>
          <p role="status" className={note ? 'rounded-full bg-navy px-4 py-2 text-sm font-bold text-white' : 'sr-only'}>{note}</p>
        </div>
        {legend && <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="card absolute top-28 left-3 z-[500] max-h-[60%] max-w-sm overflow-y-auto p-4 shadow-lg sm:top-16"><MapLegend /></motion.div>}
      </div>
    </div>
  );
}

function Detail({ p, onRoute, startDirections }: { p: PlaceDetail; startDirections: boolean; onRoute: (r: Route | null, from?: { lat: number; lng: number }) => void }) {
  const [report, setReport] = useState(false), [review, setReview] = useState(false), [directions, setDirections] = useState(startDirections);
  useEffect(() => { if (startDirections) setDirections(true); }, [startDirections]);
  return (
    <div className="grid gap-5">
      <div><div className="mb-2 flex flex-wrap gap-2"><MarkerTag status={p.markerStatus} />{p.isDemo && <DemoTag />}</div><h2 className="text-2xl">{p.name}</h2><p className="text-muted">{categoryLabel(p.category)}{(p.address || p.city) && `, ${p.address || p.city}`}</p>{p.openingHours && <p className="text-muted">Open {p.openingHours}</p>}<Rating value={p.ratingAverage} count={p.ratingCount} /></div>
      <Gallery images={p.photographs.slice(0, 3)} />
      <div className="flex flex-wrap gap-2"><Button small aria-expanded={directions} onClick={() => setDirections(!directions)}><RouteIcon className="size-4" aria-hidden />Directions</Button><SaveButton id={p.id} name={p.name} /><Button variant="outline" small onClick={() => setReport(true)}><Flag className="size-4" aria-hidden />Report an issue</Button><Button variant="outline" small onClick={() => setReview(true)}>Review</Button></div>
      {directions && <div className="card p-4"><Directions place={p} onRoute={onRoute} /></div>}
      {p.reports.filter((r) => ['verified', 'action_required'].includes(r.status)).map((r) => <div key={r.id} className="rounded-2xl bg-red-soft p-4"><ReportTag status={r.status} /><p className="mt-2 font-bold text-navy">{reportCategoryLabel(r.category)}</p><p>{r.description}</p><p className="text-sm">Seen {formatDate(r.observedAt)}</p></div>)}
      {p.limitations.length > 0 && <div><h3 className="mb-2 text-lg">Known limitations</h3><ul className="list-disc pl-5">{p.limitations.map((l) => <li key={l.text}>{l.text}</li>)}</ul></div>}
      <div><h3 className="mb-3 text-lg">Facilities</h3><FeatureChecklist compact features={p.features} /></div>
      {p.verificationStatus === 'verified' ? <Notice tone="ok">Checked by a reviewer on {formatDate(p.verifiedAt)}.</Notice> : <Notice tone="warn">Not checked by a reviewer. Last updated {formatDate(p.lastUpdated)}.</Notice>}
      <Link className="btn btn-dark" to={`/explore/${p.id}`}>See the full page</Link>
      <ReportDialog place={p} open={report} onClose={() => setReport(false)} /><ReviewDialog place={p} open={review} onClose={() => setReview(false)} />
    </div>
  );
}
