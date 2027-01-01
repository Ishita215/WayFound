import { useEffect, useRef, useState } from 'react';
import { api, refresh } from './api.ts';
import type { GeoHit } from './types.ts';

type Area = Pick<GeoHit, 'name' | 'lat' | 'lng' | 'bbox'>;
export interface AreaProgress { state: 'idle' | 'loading' | 'paused' | 'done' | 'failed'; done: number; total: number; more: () => void }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Parts loaded before asking whether to go on. Each is about 5 km wide. */
const BATCH = 60;

/** Fills in an area from the centre outwards, updating every list and map on the page as places arrive. */
export function useAreaPlaces(area: Area | null): AreaProgress {
  const key = area?.bbox.join(',') ?? '', [p, setP] = useState<Omit<AreaProgress, 'more'>>({ state: 'idle', done: 0, total: 0 }), [round, setRound] = useState(0), last = useRef(key);
  useEffect(() => {
    if (last.current !== key) { last.current = key; setRound(0); }
    if (!area) return setP({ state: 'idle', done: 0, total: 0 });
    let gone = false;
    void (async () => {
      let tries = 0;
      setP((x) => ({ ...x, state: 'loading' }));
      for (let n = 1; !gone; ) {
        try {
          const r = await api<{ imported: number; done: number; total: number }>('/locations/load-area', { body: { bbox: area.bbox, lat: area.lat, lng: area.lng } });
          if (gone) return;
          tries = 0;
          const end = r.done >= r.total, stop = end || n >= BATCH;
          // Show the first parts at once, then less often so the page stays calm.
          if (r.imported && (n <= 3 || n % 4 === 0 || stop) || stop && n > 1) void refresh('/locations');
          setP({ state: end ? 'done' : stop ? 'paused' : 'loading', done: r.done, total: r.total });
          if (stop) return;
          n++;
        } catch {
          if (gone) return;
          if (++tries > 2) { void refresh('/locations'); return setP((x) => ({ ...x, state: 'failed' })); }
          await wait(3000 * tries);
        }
      }
    })();
    return () => { gone = true; };
  }, [key, round]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...p, more: () => setRound((r) => r + 1) };
}
