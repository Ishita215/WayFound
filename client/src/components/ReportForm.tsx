import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { z } from 'zod';
import { IMPACTS, IMPACT_LABELS, REPORT_CATEGORIES, REPORT_STATUS_LABELS, SEVERITIES, SEVERITY_LABELS, type ReportStatus } from '../../../shared/taxonomy.ts';
import { api, qs, refresh, useApi } from '../lib/api.ts';
import { today } from '../lib/format.ts';
import { useApiForm } from '../lib/form.ts';
import { useSession } from '../lib/session.tsx';
import { ImagePicker, appendImages, type Picked } from './ImagePicker.tsx';
import { Button, Choice, Choices, Dialog, Input, Notice, Select, Textarea } from './ui.tsx';

/** Sends people to log in, or to confirm their email, before they fill in a form they could not send. */
export function ContributeGate({ children, doing }: { children: React.ReactNode; doing: string }) {
  const { user } = useSession(), here = useLocation();
  if (!user) return <Notice title={`Log in to ${doing}`}><p>An account lets us tell you what happens next.</p><div className="mt-3 flex flex-wrap gap-3"><Link className="btn btn-dark btn-sm" to="/login" state={{ from: here.pathname + here.search }}>Log in</Link><Link className="btn btn-outline btn-sm" to="/register">Create an account</Link></div></Notice>;
  if (!user.emailVerified) return <Notice tone="warn" title="Confirm your email first"><p>We sent a link to {user.email}. You need a confirmed address to {doing}.</p><Link className="btn btn-dark btn-sm mt-3" to="/dashboard/profile">Get a new link</Link></Notice>;
  return <>{children}</>;
}

const schema = z.object({
  category: z.string().min(1, 'Choose what kind of barrier this is.'), description: z.string().trim().min(20, 'Use at least 20 characters, so a reviewer can understand the problem.').max(2000),
  observedAt: z.string().min(1, 'Enter the date you saw this.'), severity: z.string().min(1, 'Choose how serious this is.'), impact: z.array(z.string()).min(1, 'Choose at least one group.'),
});

export function ReportDialog({ place, open, onClose, initial }: { place: { id: string; name: string }; open: boolean; onClose: () => void; initial?: { category?: string; description?: string } }) {
  return <Dialog open={open} onClose={onClose} title={`Report an issue at ${place.name}`} wide><ContributeGate doing="report a barrier"><Form place={place} initial={initial} onClose={onClose} /></ContributeGate></Dialog>;
}
function Form({ place, initial, onClose }: { place: { id: string; name: string }; initial?: { category?: string; description?: string }; onClose: () => void }) {
  const f = useApiForm(schema, { category: initial?.category ?? '', description: initial?.description ?? '', observedAt: today(), severity: '', impact: [] });
  const [images, setImages] = useState<Picked[]>([]), [done, setDone] = useState<string>(), [imageError, setImageError] = useState<string>();
  const category = f.watch('category');
  const similar = useApi<{ items: { id: string; status: ReportStatus }[] }>(category ? `/reports/similar${qs({ locationId: place.id, category })}` : null).data?.items ?? [];
  if (done) return (
    <div role="status" className="text-center"><CheckCircle2 className="mx-auto mb-3 size-12 text-teal-ink" aria-hidden /><p className="text-xl font-bold text-navy">Your report was submitted</p>
      <p className="mx-auto mt-2 max-w-md">A reviewer will check it before it appears on the map. We will notify you when its status changes.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3"><Link className="btn btn-primary" to={`/dashboard/my-reports?report=${done}`}>Track this report</Link><Button variant="outline" onClick={onClose}>Close</Button></div></div>
  );
  return (
    <form noValidate className="grid gap-6" onSubmit={f.submit(async (v) => {
      const form = appendImages(new FormData(), images);
      form.append('locationId', place.id);
      for (const [k, x] of Object.entries(v)) form.append(k, Array.isArray(x) ? JSON.stringify(x) : x);
      setImageError(undefined);
      try { const r = await api<{ id: string }>('/reports', { body: form }); setDone(r.id); void refresh('/me/', `/locations/${place.id}`, '/stats'); } catch (e: any) { if (e.fields?.images) setImageError(e.fields.images); throw e; }
    })}>
      <Notice>If someone is in danger, contact local emergency services. We do not monitor reports around the clock.</Notice>
      <Select label="What is the barrier?" error={f.error('category')} {...f.register('category')}><option value="">Choose one</option>{REPORT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select>
      {similar.length > 0 && <Notice tone="warn" title="Someone may have reported this already">There {similar.length === 1 ? 'is a similar report' : `are ${similar.length} similar reports`} for this place ({similar.map((s) => REPORT_STATUS_LABELS[s.status].toLowerCase()).join(', ')}). You can still send yours if it adds something.</Notice>}
      <Textarea label="What happened?" hint="Where exactly is it, and what did it stop you or someone else from doing?" maxLength={2000} error={f.error('description')} {...f.register('description')} />
      <div className="grid gap-6 sm:grid-cols-2"><Input label="When did you see it?" type="date" max={today()} error={f.error('observedAt')} {...f.register('observedAt')} />
        <Select label="How serious is it?" error={f.error('severity')} {...f.register('severity')}><option value="">Choose one</option>{SEVERITIES.map((s) => <option key={s} value={s}>{SEVERITY_LABELS[s]}</option>)}</Select></div>
      <Choices legend="Who does it affect?" hint="Choose all that apply." error={f.error('impact')}>{IMPACTS.map((i) => <Choice key={i} value={i} {...f.register('impact')}>{IMPACT_LABELS[i]}</Choice>)}</Choices>
      <ImagePicker images={images} onChange={setImages} error={imageError} />
      {f.formError && !imageError && <Notice tone="error">{f.formError}</Notice>}
      <div className="flex flex-wrap justify-end gap-3"><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" busy={f.busy}>Submit report</Button></div>
    </form>
  );
}

const reviewSchema = z.object({ rating: z.string().nullable().refine(Boolean, 'Choose a rating.'), reviewText: z.string().trim().min(10, 'Use at least 10 characters.').max(2000), accessibilityExperience: z.string().max(1000) });
export function ReviewDialog({ place, open, onClose }: { place: { id: string; name: string }; open: boolean; onClose: () => void }) {
  return <Dialog open={open} onClose={onClose} title={`Review ${place.name}`} wide><ContributeGate doing="write a review"><ReviewForm place={place} onClose={onClose} /></ContributeGate></Dialog>;
}
function ReviewForm({ place, onClose }: { place: { id: string; name: string }; onClose: () => void }) {
  const f = useApiForm(reviewSchema, { rating: null, reviewText: '', accessibilityExperience: '' }), [images, setImages] = useState<Picked[]>([]);
  return (
    <form noValidate className="grid gap-6" onSubmit={f.submit(async (v) => {
      const form = appendImages(new FormData(), images);
      for (const [k, x] of Object.entries(v)) form.append(k, String(x));
      await api(`/locations/${place.id}/reviews`, { body: form });
      await refresh(`/locations/${place.id}`, '/me/', '/stats');
      onClose();
    })}>
      <Choices legend="Your rating" error={f.error('rating')} columns="grid-cols-1 sm:grid-cols-5">{['1 Poor', '2 Fair', '3 Okay', '4 Good', '5 Great'].map((l) => <Choice key={l} type="radio" value={l[0]} {...f.register('rating')}>{l}</Choice>)}</Choices>
      <Textarea label="Your review" error={f.error('reviewText')} {...f.register('reviewText')} />
      <Textarea label="How accessible was it for you?" optional hint="For example: the door, the washroom, the noise, how staff helped." error={f.error('accessibilityExperience')} {...f.register('accessibilityExperience')} />
      <ImagePicker images={images} onChange={setImages} />
      {f.formError && <Notice tone="error">{f.formError}</Notice>}
      <div className="flex flex-wrap justify-end gap-3"><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" busy={f.busy}>Publish review</Button></div>
    </form>
  );
}
