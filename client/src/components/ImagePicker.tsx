import { ImagePlus, ScanSearch, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { featureLabel } from '../../../shared/taxonomy.ts';
import { api, useConfig } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { Button, Dialog, FieldError, Notice } from './ui.tsx';

export interface Picked { file: File; alt: string; url: string }
export function appendImages(form: FormData, images: Picked[]) { images.forEach((i) => form.append('images', i.file)); form.append('imageAlts', JSON.stringify(images.map((i) => i.alt))); return form; }

interface Analysis { relevant: boolean; summary: string; features: { label: string; feature: string | null; confidence: string; evidence: string }[]; barriers: { label: string; confidence: string; evidence: string }[]; limitations: string[]; notice: string; model: string }

export function ImagePicker({ images, onChange, max = 5, error, hint = 'JPEG, PNG or WebP, up to 8 MB each. We remove location data from photos.' }: { images: Picked[]; onChange: (i: Picked[]) => void; max?: number; error?: string; hint?: string }) {
  const id = useId(), input = useRef<HTMLInputElement>(null), [local, setLocal] = useState<string>();
  const { user } = useSession(), canAnalyse = useConfig()?.ai.imageAnalysis && user;
  const [result, setResult] = useState<{ image: Picked; data?: Analysis; error?: string } | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach(URL.revokeObjectURL), []);
  const add = (files: FileList | null) => {
    const list = [...(files ?? [])], good = list.filter((f) => f.type.startsWith('image/') && f.size <= 8 * 1024 * 1024);
    setLocal(good.length < list.length ? 'Some files were skipped. Photos must be images smaller than 8 MB.' : images.length + good.length > max ? `You can add up to ${max} photos.` : undefined);
    onChange([...images, ...good.slice(0, max - images.length).map((file) => { const url = URL.createObjectURL(file); urls.current.push(url); return { file, alt: '', url }; })]);
    if (input.current) input.current.value = '';
  };
  const analyse = async (image: Picked) => {
    setResult({ image });
    const form = new FormData(); form.append('image', image.file);
    try { setResult({ image, data: await api<Analysis>('/ai/analyze-image', { body: form }) }); } catch (e) { setResult({ image, error: (e as Error).message }); }
  };
  return (
    <div>
      <p id={`${id}-l`} className="font-bold text-navy">Photos <span className="font-medium text-muted">(optional)</span></p><p id={`${id}-h`} className="mb-2 text-sm text-muted">{hint}</p>
      <ul className="grid gap-3">{images.map((im, i) => (
        <li key={im.url} className="card flex flex-wrap items-end gap-3 p-3"><img src={im.url} alt={im.alt || `Photo ${i + 1}, not described yet`} className="size-20 rounded-xl object-cover" />
          <div className="min-w-40 flex-1"><label htmlFor={`${id}-${i}`} className="mb-1 block text-sm font-bold">Describe photo {i + 1} for people who cannot see it</label><input id={`${id}-${i}`} className="input" maxLength={200} value={im.alt} onChange={(e) => onChange(images.map((x) => (x === im ? { ...x, alt: e.target.value } : x)))} /></div>
          {canAnalyse && <Button variant="outline" small onClick={() => analyse(im)}><ScanSearch className="size-4" aria-hidden />Describe with AI</Button>}
          <Button variant="ghost" small aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(images.filter((x) => x !== im))}><Trash2 className="size-5" aria-hidden /></Button></li>
      ))}</ul>
      {images.length < max && <label className="mt-3 flex min-h-16 cursor-pointer items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-control font-bold text-navy transition-colors hover:border-navy hover:bg-teal-soft has-focus-visible:outline-3"><ImagePlus className="size-5" aria-hidden />Add photos<input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple className="sr-only" aria-describedby={`${id}-h`} onChange={(e) => add(e.target.files)} /></label>}
      <FieldError text={error ?? local} />
      <Dialog open={result !== null} onClose={() => setResult(null)} title="What AI sees in this photo">
        {result && <div className="grid gap-5"><img src={result.image.url} alt={result.image.alt || 'The photo being described'} className="max-h-56 w-full rounded-2xl object-contain" />
          {result.error ? <Notice tone="error">{result.error}</Notice> : !result.data ? <p role="status">Looking at the photo. This can take a moment.</p> : <AnalysisView a={result.data} onUse={() => { onChange(images.map((x) => (x.url === result.image.url ? { ...x, alt: result.data!.summary.slice(0, 200) } : x))); setResult(null); }} />}</div>}
      </Dialog>
    </div>
  );
}
const Found = ({ title, items }: { title: string; items: { label: string; confidence: string; evidence: string; feature?: string | null }[] }) => (
  <div><h3 className="mb-2 text-lg">{title}</h3>{items.length ? <ul className="grid gap-2">{items.map((f, i) => <li key={i} className="card p-3"><strong>{f.feature ? featureLabel(f.feature) : f.label}</strong>, {f.confidence} confidence<br /><span className="text-muted">{f.evidence}</span></li>)}</ul> : <p className="text-muted">None seen.</p>}</div>
);
function AnalysisView({ a, onUse }: { a: Analysis; onUse: () => void }) {
  return <><Notice tone="warn">{a.notice}</Notice><p>{a.relevant ? a.summary : `This does not look like a photo of a place. ${a.summary}`}</p>{a.relevant && <><Found title="Visible features" items={a.features} /><Found title="Possible barriers" items={a.barriers} /></>}
    <div><h3 className="mb-2 text-lg">What this photo cannot show</h3><ul className="list-disc pl-5">{a.limitations.map((l) => <li key={l}>{l}</li>)}</ul></div><p className="text-sm text-muted">Model: {a.model}</p><Button onClick={onUse}>Use as photo description</Button></>;
}
