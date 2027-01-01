import { List, Map as MapIcon } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { AreaStatus } from '../../components/AreaStatus.tsx';
import { Filters, filtersFrom } from '../../components/Filters.tsx';
import { MapView } from '../../components/MapView.tsx';
import { PlaceCard } from '../../components/place.tsx';
import { SearchBox, pickUrl } from '../../components/SearchBox.tsx';
import { Button, Empty, Load, PageHeader, Pager, Segmented, Select, Skeletons, useToast } from '../../components/ui.tsx';
import { CATEGORIES } from '../../../../shared/taxonomy.ts';
import { qs, useApi, useConfig } from '../../lib/api.ts';
import { useAreaPlaces } from '../../lib/area.ts';
import { locate, plural, useTitle } from '../../lib/format.ts';
import type { MapPlace, Paged, Place, Understood } from '../../lib/types.ts';

export default function Explore() {
  useTitle('Explore places');
  const [params, setParams] = useSearchParams(), navigate = useNavigate(), toast = useToast(), config = useConfig();
  const filters = filtersFrom(params), view = params.get('view') === 'map' ? 'map' : 'list', page = Number(params.get('page')) || 1, near = params.get('lat') !== null;
  const get = (k: string) => params.get(k) ?? undefined;
  const patch = (next: Record<string, unknown>) => { const merged = { ...Object.fromEntries(params), page: undefined, ...next }; setParams(qs(merged).slice(1)); };
  // "Pune" or "cafes in Jaipur" becomes an area on the map. With exact=1 the words are only matched against names.
  const q = get('q'), asked = useApi<Understood>(q && !get('exact') ? `/geo/understand${qs({ q })}` : null), ready = !asked.isLoading;
  const found = asked.data, area = found?.area ?? null, progress = useAreaPlaces(area);
  const common = { q: found ? found.text : q, bbox: area?.bbox.map((x) => x.toFixed(5)).join(','), city: get('city'), ...filters, category: filters.category.length ? filters.category : found?.category ?? undefined, lat: get('lat'), lng: get('lng'), sort: get('sort') };
  const list = useApi<Paged<Place>>(ready && view === 'list' ? `/locations${qs({ ...common, page, limit: area ? 48 : 18 })}` : null, { keep: true });
  const map = useApi<{ total: number; items: MapPlace[] }>(ready && (view === 'map' || area) ? `/locations/markers${qs(common)}` : null, { keep: true });
  const label = [CATEGORIES.find((c) => c.key === found?.category)?.plural.toLowerCase(), found?.text && `"${found.text}"`].filter(Boolean).join(' ');
  const total = !ready ? undefined : view === 'list' ? list.data?.total : map.data?.total;
  return (
    <div className="wrap py-10">
      <PageHeader title="Explore places">Search by name, area, type of place or the facilities you need.</PageHeader>
      <div className="grid items-end gap-4 md:grid-cols-[1fr_14rem_auto]">
        <SearchBox key={params.get('q') ?? ''} initial={params.get('q') ?? ''} label="Search" onPick={(p) => (p.type === 'text' ? patch({ q: p.q, exact: undefined }) : p.type === 'category' ? patch({ category: p.key, q: undefined }) : p.type === 'feature' ? patch({ features: [...new Set([...filters.features, p.key])], q: undefined }) : navigate(pickUrl(p)))} />
        <Select label="Sort by" value={params.get('sort') ?? 'relevance'} onChange={(e) => patch({ sort: e.target.value })}><option value="relevance">{near ? 'Closest' : 'Most relevant'}</option><option value="information">Most information</option><option value="updated">Recently updated</option><option value="rating">Highest rated</option><option value="name">Name</option></Select>
        <Button variant="outline" aria-pressed={near} onClick={async () => { if (near) return patch({ lat: undefined, lng: undefined }); try { const p = await locate(); patch({ lat: p.lat.toFixed(4), lng: p.lng.toFixed(4), sort: undefined }); } catch (e) { toast((e as Error).message, 'error'); } }}>{near ? 'Stop using my location' : 'Near me'}</Button>
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-[1fr_auto]"><Filters value={filters} onChange={(f) => patch({ ...f })} /><div className="justify-self-start md:justify-self-end"><Segmented label="View" value={view} onChange={(v) => patch({ view: v === 'map' ? 'map' : undefined })} options={[{ value: 'list', label: 'List', icon: List }, { value: 'map', label: 'Map', icon: MapIcon }]} /></div></div>
      <div role="status"><h2 className="mt-8 mb-5 text-xl">{total === undefined ? 'Searching' : plural(total, 'place')}{area ? `${label && ` for ${label}`} in ${area.name}` : q && ` for "${q}"`}</h2></div>
      {area && <div className="-mt-2 mb-6 grid gap-2"><p className="text-muted">{area.label}</p><p><button className="link text-left" onClick={() => patch({ exact: 1 })}>Search for places named "{q}" instead</button></p><AreaStatus name={area.name} progress={progress} /></div>}
      {(view === 'map' || area) && config && ready && <div className={`${view === 'map' ? 'h-[70dvh]' : 'mb-8 h-[50dvh]'} overflow-hidden rounded-3xl border border-line`}><MapView key={area?.bbox.join() ?? 'all'} label="Map of search results. The list has the same places as text." scrollZoom={view === 'map'} focus={area && { ...area, key: area.label }} center={area ?? (near ? { lat: Number(params.get('lat')), lng: Number(params.get('lng')) } : map.data?.items[0] ?? config.defaultCenter)} zoom={13} places={map.data?.items} onSelect={(id) => navigate(`/explore/${id}`)} /></div>}
      {view === 'list' && (!ready ? <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"><Skeletons n={6} className="h-96" /></div> : <Load q={list} skeleton={<div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"><Skeletons n={6} className="h-96" /></div>}>{(d) => d.items.length ? <><div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{d.items.map((p) => <PlaceCard key={p.id} place={p} />)}</div><Pager page={d.page} pages={d.pages} onPage={(p) => { patch({ page: p }); scrollTo({ top: 0 }); }} /></>
          : progress.state === 'loading' ? <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"><Skeletons n={6} className="h-96" /></div> : <Empty title="Nothing recorded matches this search" action={<><Button onClick={() => setParams('')}>Clear the search</Button><Button variant="outline" onClick={() => navigate(params.get('q') ? `/accessibility-map${qs({ area: params.get('q') })}` : '/accessibility-map')}>Look on the map</Button></>}>This does not mean such places do not exist. Nobody has recorded them yet. Try the name of a city or area.</Empty>}</Load>)}
    </div>
  );
}
