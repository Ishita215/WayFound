import { useEffect, useState } from 'react';
import { api, refresh } from './api.ts';
import type { GeoHit } from './types.ts';

type Area = Pick<GeoHit, 'name' | 'lat' | 'lng' | 'bbox'>;
interface Progress { state: 'idle' | 'loading' | 'paused' | 'done' | 'failed'; done: number; total: number; message?: string }
export type AreaProgress = Progress & { more: () => void };
/** Parts loaded before asking whether to go on, because the map service is shared. Each is about 5 km wide. */
const BATCH = 4;

/** Fills in an area from the centre outwards, updating every list and map on the page as places arrive. */
export function useAreaPlaces(area: Area | null): AreaProgress {
  const key = area?.bbox.join(',') ?? '', [p, setP] = useState<Progress>({ state: 'idle', done: 0, total: 0 }), [round, setRound] = useState(0);
  useEffect(() => {
    if (!area) return setP({ state: 'idle', done: 0, total: 0 });
    let gone = false;
    void (async () => {
      setP({ state: 'loading', done: 0, total: 0 });
      for (let n = 1; !gone; n++) {
        try {
          const r = await api<{ imported: number; done: number; total: number }>('/locations/load-area', { body: { bbox: area.bbox, lat: area.lat, lng: area.lng } });
          if (gone) return;
          if (r.imported) void refresh('/locations');
          const state = r.done >= r.total ? 'done' : n >= BATCH ? 'paused' : 'loading';
          setP({ state, done: r.done, total: r.total });
          if (state !== 'loading') return;
        } catch (e) { if (!gone) setP((x) => ({ ...x, state: 'failed', message: (e as Error).message })); return; }
      }
    })();
    return () => { gone = true; };
  }, [key, round]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...p, more: () => setRound((r) => r + 1) };
}
