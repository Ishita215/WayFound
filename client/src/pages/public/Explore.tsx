import { List, Map as MapIcon } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { Filters, filtersFrom } from '../../components/Filters.tsx';
import { MapView } from '../../components/MapView.tsx';
import { PlaceCard } from '../../components/place.tsx';
import { SearchBox, pickUrl } from '../../components/SearchBox.tsx';
import { Button, Empty, Load, PageHeader, Pager, Segmented, Select, Skeletons, useToast } from '../../components/ui.tsx';
import { qs, useApi, useConfig } from '../../lib/api.ts';
import { locate, plural, useTitle } from '../../lib/format.ts';
import type { Paged, Place } from '../../lib/types.ts';

export default function Explore() {
  useTitle('Explore places');
  const [params, setParams] = useSearchParams(), navigate = useNavigate(), toast = useToast(), config = useConfig();
  const filters = filtersFrom(params), view = params.get('view') === 'map' ? 'map' : 'list', page = Number(params.get('page')) || 1, near = params.get('lat') !== null;
  const get = (k: string) => params.get(k) ?? undefined;
  const patch = (next: Record<string, unknown>) => { const merged = { ...Object.fromEntries(params), page: undefined, ...next }; setParams(qs(merged).slice(1)); };
  const common = { q: get('q'), city: get('city'), ...filters, lat: get('lat'), lng: get('lng'), sort: get('sort') };
  const list = useApi<Paged<Place>>(view === 'list' ? `/locations${qs({ ...common, page, limit: 18 })}` : null, { keep: true });
  const map = useApi<{ total: number; items: Place[] }>(view === 'map' ? `/locations/markers${qs(common)}` : null, { keep: true });
  const total = view === 'list' ? list.data?.total : map.data?.total;
  return (
    <div className="wrap py-10">
      <PageHeader title="Explore places">Search by name, area, type of place or the facilities you need.</PageHeader>
      <div className="grid items-end gap-4 md:grid-cols-[1fr_14rem_auto]">
        <SearchBox key={params.get('q') ?? ''} initial={params.get('q') ?? ''} label="Search" onPick={(p) => (p.type === 'text' ? patch({ q: p.q }) : p.type === 'category' ? patch({ category: p.key, q: undefined }) : p.type === 'feature' ? patch({ features: [...new Set([...filters.features, p.key])], q: undefined }) : navigate(pickUrl(p)))} />
        <Select label="Sort by" value={params.get('sort') ?? 'relevance'} onChange={(e) => patch({ sort: e.target.value })}><option value="relevance">{near ? 'Closest' : 'Most relevant'}</option><option value="information">Most information</option><option value="updated">Recently updated</option><option value="rating">Highest rated</option><option value="name">Name</option></Select>
        <Button variant="outline" aria-pressed={near} onClick={async () => { if (near) return patch({ lat: undefined, lng: undefined }); try { const p = await locate(); patch({ lat: p.lat.toFixed(4), lng: p.lng.toFixed(4), sort: undefined }); } catch (e) { toast((e as Error).message, 'error'); } }}>{near ? 'Stop using my location' : 'Near me'}</Button>
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-[1fr_auto]"><Filters value={filters} onChange={(f) => patch({ ...f })} /><div className="justify-self-start md:justify-self-end"><Segmented label="View" value={view} onChange={(v) => patch({ view: v === 'map' ? 'map' : undefined })} options={[{ value: 'list', label: 'List', icon: List }, { value: 'map', label: 'Map', icon: MapIcon }]} /></div></div>
      <div role="status"><h2 className="mt-8 mb-5 text-xl">{total === undefined ? 'Searching' : plural(total, 'place')}{params.get('q') && ` for "${params.get('q')}"`}</h2></div>
      {view === 'map' ? config && <div className="h-[70dvh] overflow-hidden rounded-3xl border border-line"><MapView label="Map of search results. Switch to the list view for the same places as text." center={near ? { lat: Number(params.get('lat')), lng: Number(params.get('lng')) } : map.data?.items[0] ?? config.defaultCenter} zoom={13} places={map.data?.items} onSelect={(id) => navigate(`/explore/${id}`)} /></div>
        : <Load q={list} skeleton={<div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"><Skeletons n={6} className="h-96" /></div>}>{(d) => d.items.length ? <><div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{d.items.map((p) => <PlaceCard key={p.id} place={p} />)}</div><Pager page={d.page} pages={d.pages} onPage={(p) => { patch({ page: p }); scrollTo({ top: 0 }); }} /></>
          : <Empty title="Nothing recorded matches this search" action={<><Button onClick={() => setParams('')}>Clear the search</Button><Button variant="outline" onClick={() => navigate(params.get('q') ? `/accessibility-map${qs({ area: params.get('q') })}` : '/accessibility-map')}>Look on the map</Button></>}>This does not mean such places do not exist. Nobody has recorded them yet. You can load more places from OpenStreetMap on the map.</Empty>}</Load>}
    </div>
  );
}
