import { Loader2 } from 'lucide-react';
import type { AreaProgress } from '../lib/area.ts';
import { Button } from './ui.tsx';

/** Says how much of an area has been loaded. Only the start and the end are announced to screen readers. */
export function AreaStatus({ name, progress: { state, done, total, message, more } }: { name: string; progress: AreaProgress }) {
  if (state === 'idle') return null;
  const said = state === 'loading' ? `Looking for more places in ${name}. They appear as they arrive.` : state === 'done' ? `Showing every place OpenStreetMap has for ${name}.` : state === 'paused' ? `Showing the places loaded so far. ${done} of ${total} parts of ${name} are complete.` : `Some places may be missing. ${message ?? ''}`;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-3 text-muted">
        {state === 'loading' && <Loader2 className="size-5 shrink-0 animate-spin text-navy" aria-hidden />}
        <p role="status">{said}</p>
        {state === 'paused' && <Button small variant="outline" onClick={more}>Load more places</Button>}
        {state === 'failed' && <Button small variant="outline" onClick={more}>Try again</Button>}
      </div>
      {state === 'loading' && total > 1 && <div role="progressbar" aria-label={`Loading ${name}`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="h-1.5 max-w-sm overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-navy transition-[width]" style={{ width: `${(done / total) * 100}%` }} /></div>}
    </div>
  );
}
