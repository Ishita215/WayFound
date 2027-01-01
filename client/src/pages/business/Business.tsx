import { createContext, useContext, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { z } from 'zod';
import { CATEGORIES, REPORT_STATUS_LABELS, SEVERITY_LABELS, featureLabel, reportCategoryLabel, type ReportStatus } from '../../../../shared/taxonomy.ts';
import { BarList, LineChart, Stat } from '../../components/Charts.tsx';
import { FeatureEditor, changed, toDraft } from '../../components/FeatureEditor.tsx';
import { ImagePicker, appendImages, type Picked } from '../../components/ImagePicker.tsx';
import { PositionPicker } from '../../components/PlacePicker.tsx';
import { ContributeGate } from '../../components/ReportForm.tsx';
import { Gallery, MarkerTag, Rating, ReportTag, Timeline } from '../../components/place.tsx';
import { SearchBox } from '../../components/SearchBox.tsx';
import { Button, Choice, DemoTag, Empty, Input, Load, Notice, PageHeader, Pager, Segmented, Select, Textarea, useToast } from '../../components/ui.tsx';
import { ApiError, api, qs, refresh, useApi } from '../../lib/api.ts';
import { formatDate, timeAgo, useTitle } from '../../lib/format.ts';
import { useApiForm } from '../../lib/form.ts';
import type { HistoryItem, Paged, Photo, Place, PublicReport } from '../../lib/types.ts';

interface Mine { id: string; businessName: string; businessCategory: string; description?: string; contactInformation?: { email?: string; phone?: string; website?: string }; statement: string; verificationStatus: 'pending' | 'approved' | 'rejected'; decisionNote?: string; createdAt: string; place: Place | null }
const Ctx = createContext<Mine>(null!);
const KEY = 'everyone.business';
const useMine = () => useApi<{ items: Mine[] }>('/business/mine');

/** Chooses which approved business the page works on. */
function WithBusiness({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  useTitle(title);
  const q = useMine(), [id, setId] = useState(() => sessionStorage.getItem(KEY));
  return <><PageHeader title={title}>{lead}</PageHeader><Load q={q}>{(d) => {
    const ok = d.items.filter((b) => b.verificationStatus === 'approved' && b.place), b = ok.find((x) => x.id === id) ?? ok[0];
    if (!b) return <Empty title={d.items.some((x) => x.verificationStatus === 'pending') ? 'Your claim is waiting for approval' : 'You do not manage a place yet'} action={<Link className="btn btn-primary" to="/business/profile">{d.items.length ? 'See your claims' : 'Claim your listing'}</Link>}>An administrator checks each claim before giving access to a listing.</Empty>;
    return <Ctx.Provider value={b}>{ok.length > 1 && <Select label="Business" className="mb-6 max-w-sm" value={b.id} onChange={(e) => { setId(e.target.value); sessionStorage.setItem(KEY, e.target.value); }}>{ok.map((x) => <option key={x.id} value={x.id}>{x.businessName}</option>)}</Select>}<div key={b.id} className="grid gap-6">{children}</div></Ctx.Provider>;
  }}</Load></>;
}
const ACTIONS: Record<string, string> = { 'business.accessibility': 'Facilities updated', 'business.photo': 'Photos added', 'business.profile': 'Details updated', 'business.request_verification': 'Verification requested', 'business.claim': 'Claim sent', 'admin.claim': 'Claim decided', 'admin.location': 'Edited by a reviewer', 'admin.verify': 'Verification decided', 'admin.location_merge': 'Duplicate merged' };

interface Dash { place: Place; views: number; open: number; resolved: number; known: number; totalFeatures: number; completeness: number; verificationRequestedAt: string | null; reviews: { _id: string; rating: number; reviewText: string; accessibilityExperience?: string; createdAt: string }[]; activity: { _id: string; action: string; createdAt: string }[] }
export const Dashboard = () => <WithBusiness title="Business dashboard"><DashBody /></WithBusiness>;
function DashBody() {
  const b = useContext(Ctx), q = useApi<Dash>(`/business/${b.id}/dashboard`);
  return <Load q={q}>{(d) => <><section className="card flex flex-wrap items-center justify-between gap-4 p-5"><div><h2 className="text-2xl">{d.place.name}</h2><div className="mt-2 flex flex-wrap gap-2"><MarkerTag status={d.place.markerStatus} />{d.place.isDemo && <DemoTag />}</div></div><Link className="btn btn-outline" to={`/explore/${d.place.id}`}>See the public page</Link></section>
    {d.open > 0 && <Notice tone="warn" title={`${d.open} confirmed ${d.open === 1 ? 'barrier needs' : 'barriers need'} your attention`}><Link className="link" to="/business/reports">Open reports</Link></Notice>}{d.verificationRequestedAt && <Notice>Verification requested {formatDate(d.verificationRequestedAt)}. A reviewer will check your details.</Notice>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Profile views" value={d.views} /><Stat label="Information complete" value={`${d.completeness}%`} hint={`${d.known} of ${d.totalFeatures} facilities described`} /><Stat label="Open reports" value={d.open} /><Stat label="Resolved" value={d.resolved} /></div>
    <div className="grid gap-6 xl:grid-cols-2"><section className="card p-5"><h2 className="mb-4 text-xl">Recent feedback</h2>{d.reviews.length ? <ul className="grid gap-4">{d.reviews.map((r) => <li key={r._id}><Rating value={r.rating} /><p>{r.reviewText}</p>{r.accessibilityExperience && <p className="text-muted">{r.accessibilityExperience}</p>}<p className="text-sm text-muted">{timeAgo(r.createdAt)}</p></li>)}</ul> : <p className="text-muted">No reviews yet.</p>}</section><section className="card p-5"><h2 className="mb-4 text-xl">Recent activity</h2><ul className="grid gap-3">{d.activity.map((a) => <li key={a._id}><span className="font-bold text-navy">{ACTIONS[a.action] ?? 'Listing updated'}</span>, {timeAgo(a.createdAt)}</li>)}</ul>{!d.activity.length && <p className="text-muted">No activity yet.</p>}</section></div></>}</Load>;
}

/* ---------- Profile and claims ---------- */
const CLAIM = { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Not approved' };
export function BusinessProfile() {
  useTitle('Business profile');
  const q = useMine(), [adding, setAdding] = useState(false);
  return <><PageHeader title="Business profile" actions={q.data?.items.length ? <Button variant="outline" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Claim another place'}</Button> : undefined}>Your claims and public details.</PageHeader><Load q={q}>{(d) => <div className="grid gap-6">{(adding || !d.items.length) && <ContributeGate doing="claim a place"><Claim onDone={() => setAdding(false)} /></ContributeGate>}
    {d.items.map((b) => <section key={b.id} className="card p-5 sm:p-7"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl">{b.businessName}</h2><span className="tag bg-teal-soft text-navy">{CLAIM[b.verificationStatus]}</span></div>{b.decisionNote && b.verificationStatus !== 'pending' && <p className="mt-2">Note from the reviewer: {b.decisionNote}</p>}{b.verificationStatus === 'pending' && <p className="mt-2 text-muted">Sent {formatDate(b.createdAt)}. We will notify you when it has been checked.</p>}{b.verificationStatus === 'approved' && <Details b={b} />}</section>)}</div>}</Load></>;
}
const optionalEmail = z.union([z.literal(''), z.email('Enter an email address like name@example.com.')]);
function Details({ b }: { b: Mine }) {
  const toast = useToast(), place = useApi<{ openingHours?: string }>(b.place ? `/locations/${b.place.id}` : null);
  if (place.isPending) return null;
  return <DetailsForm b={b} hours={place.data?.openingHours ?? ''} done={() => toast('Business details saved.')} />;
}
function DetailsForm({ b, hours, done }: { b: Mine; hours: string; done: () => void }) {
  const f = useApiForm(z.object({ businessName: z.string().trim().min(2, 'Enter a name.').max(160), description: z.string().max(2000), statement: z.string().max(2000), openingHours: z.string().max(300), email: optionalEmail, phone: z.string().max(40), website: z.string().max(300) }), { businessName: b.businessName, description: b.description ?? '', statement: b.statement, openingHours: hours, email: b.contactInformation?.email ?? '', phone: b.contactInformation?.phone ?? '', website: b.contactInformation?.website ?? '' });
  return <form noValidate className="mt-6 grid gap-5" onSubmit={f.submit(async ({ email, phone, website, ...v }) => { try { await api(`/business/${b.id}/profile`, { method: 'PUT', body: { ...v, contactInformation: { email, phone, website } } }); } catch (e) { if (e instanceof ApiError) throw new ApiError(e.status, e.message, Object.fromEntries(Object.entries(e.fields).map(([k, x]) => [k.replace('contactInformation.', ''), x]))); throw e; } done(); void refresh('/business', '/locations'); })}>
    <Input label="Business name" error={f.error('businessName')} {...f.register('businessName')} /><Textarea label="Description" optional error={f.error('description')} {...f.register('description')} /><Textarea label="Accessibility statement" optional hint="In your own words: what works well, what does not, and how to ask for help." error={f.error('statement')} {...f.register('statement')} />
    <div className="grid gap-5 sm:grid-cols-2"><Input label="Opening hours" optional error={f.error('openingHours')} {...f.register('openingHours')} /><Input label="Public phone" optional type="tel" error={f.error('phone')} {...f.register('phone')} /><Input label="Public email" optional type="email" error={f.error('email')} {...f.register('email')} /><Input label="Website" optional error={f.error('website')} {...f.register('website')} /></div>{f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy} className="justify-self-start">Save details</Button></form>;
}
function Claim({ onDone }: { onDone: () => void }) {
  const toast = useToast(), [mode, setMode] = useState<'existing' | 'new'>('existing'), [place, setPlace] = useState<Place | null>(null), [images, setImages] = useState<Picked[]>([]), [pos, setPos] = useState<{ lat: number; lng: number } | null>(null), [placeError, setPlaceError] = useState<string>();
  const f = useApiForm(z.object({ businessName: z.string().trim().min(2, 'Enter a name.').max(160), businessCategory: z.string().min(1, 'Choose a category.'), address: z.string(), city: z.string(), contactEmail: optionalEmail, contactPhone: z.string().max(40), website: z.string().max(300), evidence: z.string().trim().min(20, 'Use at least 20 characters.').max(2000) }), { businessName: '', businessCategory: '', address: '', city: '', contactEmail: '', contactPhone: '', website: '', evidence: '' });
  const pick = (p: Place) => { setPlace(p); setPlaceError(undefined); f.setValue('businessName', p.name); f.setValue('businessCategory', p.category); };
  return <section className="card p-5 sm:p-7"><h2 className="mb-5 text-2xl">Claim a place</h2><Segmented label="Listing" value={mode} onChange={(m) => { setMode(m); setPlaceError(undefined); }} options={[{ value: 'existing', label: 'It is already listed' }, { value: 'new', label: 'Add a new place' }]} />
    {mode === 'existing' && <div className="mt-6">{place ? <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-teal-soft p-4"><p className="flex-1"><strong>{place.name}</strong><br />{place.address || place.city || 'Address not recorded'}</p><Button variant="outline" small onClick={() => setPlace(null)}>Choose another</Button></div> : <SearchBox placesOnly label="Find your place" placeholder="Search by name" onPick={(p) => p.type === 'place' && pick(p.place)} />}</div>}
    <form noValidate className="mt-6 grid gap-6" onSubmit={f.submit(async ({ address, city, ...v }) => {
      if (mode === 'existing' && !place) return setPlaceError('Find and choose your place first.');
      if (mode === 'new' && (address.trim().length < 3 || !city.trim() || !pos)) return setPlaceError('Enter the address and city, then set the position on the map.');
      setPlaceError(undefined);
      const form = appendImages(new FormData(), images); for (const [k, x] of Object.entries(v)) form.append(k, x);
      if (mode === 'existing') form.append('locationId', place!.id); else form.append('newPlace', JSON.stringify({ address, city, ...pos }));
      await api('/business/claims', { body: form }); await refresh('/business/mine', '/auth/me'); toast('Claim sent. We will notify you when it has been checked.'); onDone();
    })}>
      <div className="grid gap-5 sm:grid-cols-2"><Input label="Business name" error={f.error('businessName')} {...f.register('businessName')} /><Select label="Category" error={f.error('businessCategory')} {...f.register('businessCategory')}><option value="">Choose one</option>{CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select>{mode === 'new' && <><Input label="Address" autoComplete="street-address" {...f.register('address')} /><Input label="City" {...f.register('city')} /></>}</div>
      {mode === 'new' && <PositionPicker value={pos} onChange={setPos} search={[f.watch('address'), f.watch('city')].filter(Boolean).join(', ')} />}
      <div className="grid gap-5 sm:grid-cols-3"><Input label="Public email" optional type="email" error={f.error('contactEmail')} {...f.register('contactEmail')} /><Input label="Public phone" optional type="tel" error={f.error('contactPhone')} {...f.register('contactPhone')} /><Input label="Website" optional error={f.error('website')} {...f.register('website')} /></div>
      <Textarea label="How can we confirm this is yours?" hint="For example: your role, a registration number, or an email address at the business. Only administrators see this." error={f.error('evidence')} {...f.register('evidence')} /><ImagePicker images={images} onChange={setImages} hint="Photos of the place or documents. Only administrators are shown these. Cover personal details first." />
      {placeError && <Notice tone="error">{placeError}</Notice>}{f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy} className="justify-self-start">Send claim</Button></form></section>;
}

/* ---------- Accessibility ---------- */
interface Access { place: Place; photographs: Photo[]; history: { _id: string; action: string; actorName: string; createdAt: string; detail?: { changes?: { key: string; from: string; to: string }[] } }[] }
export const Accessibility = () => <WithBusiness title="Accessibility" lead="Describe each facility as it is today. Leave it at Unknown if you are not sure."><AccessBody /></WithBusiness>;
function AccessBody() { const b = useContext(Ctx), q = useApi<Access>(`/business/${b.id}/accessibility`); return <Load q={q}>{(d) => <AccessForm key={d.place.lastUpdated} d={d} />}</Load>; }
function AccessForm({ d }: { d: Access }) {
  const b = useContext(Ctx), toast = useToast(), start = toDraft(d.place.features), [draft, setDraft] = useState(start), [busy, setBusy] = useState(''), [images, setImages] = useState<Picked[]>([]), [imageError, setImageError] = useState<string>(), diff = changed(start, draft);
  const run = async (key: string, fn: () => Promise<unknown>, message: string) => { setBusy(key); try { await fn(); toast(message); await refresh('/business', '/locations'); return true; } catch (e) { if (e instanceof ApiError && e.fields.images) setImageError(e.fields.images); else toast((e as Error).message, 'error'); return false; } finally { setBusy(''); } };
  return <><section className="card flex flex-wrap items-center justify-between gap-4 p-5"><p><strong>{d.place.verificationStatus === 'verified' ? `Verified on ${formatDate(d.place.verifiedAt)}` : d.place.verificationStatus === 'pending' ? 'Waiting for a reviewer' : 'Not verified'}</strong><br />{d.place.verificationStatus === 'verified' ? 'Changing a facility sends the page back for checking.' : 'A reviewer can check your details.'}</p>{d.place.verificationStatus === 'unverified' && <Button busy={busy === 'verify'} onClick={() => run('verify', () => api(`/business/${b.id}/request-verification`, { method: 'POST' }), 'Verification requested.')}>Ask for verification</Button>}</section>
    <section className="card p-5 sm:p-7"><h2 className="mb-5 text-2xl">Facilities</h2><FeatureEditor value={draft} onChange={setDraft} /><div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-4 border-t border-line bg-surface py-4 pr-32"><Button busy={busy === 'features'} disabled={!diff.length} onClick={() => run('features', () => api(`/business/${b.id}/accessibility`, { method: 'PUT', body: { features: diff } }), 'Facilities saved.')}>Save changes</Button><span role="status">{diff.length ? `${diff.length} unsaved` : 'No unsaved changes'}</span></div></section>
    <section className="card grid gap-5 p-5 sm:p-7"><h2 className="text-2xl">Photos of your facilities</h2>{d.photographs.length ? <ul className="flex flex-wrap gap-4">{d.photographs.map((p) => <li key={p._id} className="w-40"><img src={p.url} alt={p.alt} className="h-28 w-40 rounded-xl object-cover" /><Button variant="ghost" small aria-label={`Remove photo: ${p.alt}`} onClick={() => run('photo', () => api(`/business/${b.id}/photos/${p._id}`, { method: 'DELETE' }), 'Photo removed.')}>Remove</Button></li>)}</ul> : <p className="text-muted">No photos yet. Entrances, washrooms and lifts help most.</p>}<ImagePicker images={images} onChange={(i) => { setImages(i); setImageError(undefined); }} error={imageError} />{images.length > 0 && <Button className="justify-self-start" busy={busy === 'photos'} onClick={async () => { if (images.some((i) => i.alt.trim().length < 3)) return setImageError('Describe each photo first.'); if (await run('photos', () => api(`/business/${b.id}/photos`, { body: appendImages(new FormData(), images) }), 'Photos added.')) setImages([]); }}>Upload photos</Button>}</section>
    <section className="card p-5 sm:p-7"><h2 className="mb-4 text-2xl">Change history</h2>{d.history.length ? <ol className="grid gap-4">{d.history.map((h) => <li key={h._id} className="border-t border-line pt-3"><p className="font-bold text-navy">{ACTIONS[h.action] ?? h.action}</p><p className="text-sm text-muted">{h.actorName}, {formatDate(h.createdAt)}</p>{h.detail?.changes?.map((c) => <p key={c.key}>{featureLabel(c.key)}: {c.from.replace('_', ' ')} to {c.to.replace('_', ' ')}</p>)}</li>)}</ol> : <p className="text-muted">No changes yet.</p>}</section></>;
}

/* ---------- Reports ---------- */
export const BusinessReports = () => <WithBusiness title="Reports" lead="Barriers a reviewer has confirmed. We never share who reported them."><ReportsBody /></WithBusiness>;
type BReport = PublicReport & { history: HistoryItem[] };
function ReportsBody() {
  const b = useContext(Ctx), [status, setStatus] = useState<'open' | 'resolved' | 'all'>('open'), [page, setPage] = useState(1), q = useApi<Paged<BReport>>(`/business/${b.id}/reports${qs({ status, page })}`, { keep: true });
  return <><div><Segmented label="Show" value={status} onChange={(s) => { setStatus(s); setPage(1); }} options={[{ value: 'open', label: 'Open' }, { value: 'resolved', label: 'Resolved' }, { value: 'all', label: 'All' }]} /></div><Load q={q}>{(d) => d.items.length ? <><ul className="grid gap-4">{d.items.map((r) => <li key={r.id} className="card grid gap-6 p-5 xl:grid-cols-[1fr_20rem]"><div className="grid content-start gap-3"><div><ReportTag status={r.status} /></div><h2 className="text-xl">{reportCategoryLabel(r.category)}</h2><p>{r.description}</p><Gallery images={r.images} /><p className="text-sm text-muted">Seen {formatDate(r.observedAt)}. {SEVERITY_LABELS[r.severity]}.</p>{r.businessResponse && <p className="rounded-xl bg-teal-soft p-3"><strong>Your reply:</strong> {r.businessResponse.message}</p>}{r.status !== 'resolved' && <Respond b={b.id} id={r.id} />}</div><div><h3 className="mb-3 text-lg">History</h3><Timeline items={r.history} reporterLabel="by a member" /></div></li>)}</ul><Pager page={d.page} pages={d.pages} onPage={setPage} /></> : <Empty title={status === 'open' ? 'No open barriers' : 'Nothing here'} />}</Load></>;
}
function Respond({ b, id }: { b: string; id: string }) {
  const toast = useToast(), f = useApiForm(z.object({ message: z.string().trim().min(10, 'Use at least 10 characters.').max(1000), resolved: z.boolean() }), { message: '', resolved: false });
  return <form noValidate className="mt-2 grid gap-4 border-t border-line pt-4" onSubmit={f.submit(async (v) => { await api(`/business/${b}/reports/${id}/respond`, { body: v }); toast(v.resolved ? 'Marked as fixed. We told the person who reported it.' : 'Reply sent.'); f.reset(); void refresh('/business', '/locations'); })}><Textarea label="Reply" hint="Public. Say what you did, or what happens next and when." rows={3} error={f.error('message')} {...f.register('message')} /><Choice {...f.register('resolved')}>This barrier has been fixed</Choice>{f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy} className="justify-self-start">Send reply</Button></form>;
}

/* ---------- Analytics ---------- */
interface Ana { views: { day: string; count: number }[]; reportsByStatus: { key: ReportStatus; count: number }[]; reportsByCategory: { key: string; count: number }[]; ratings: { rating: number; count: number }[] }
export const Analytics = () => <WithBusiness title="Analytics" lead="The last 30 days of views, and all confirmed reports and reviews."><AnaBody /></WithBusiness>;
function AnaBody() {
  const b = useContext(Ctx), q = useApi<Ana>(`/business/${b.id}/analytics`);
  return <Load q={q}>{(d) => <><LineChart title="Profile views each day" unit="views" data={d.views} /><div className="grid gap-6 xl:grid-cols-3"><BarList title="Reports by status" data={d.reportsByStatus.map((r) => ({ label: REPORT_STATUS_LABELS[r.key], count: r.count }))} empty="No confirmed reports." /><BarList title="Reports by type" data={d.reportsByCategory.map((r) => ({ label: reportCategoryLabel(r.key), count: r.count }))} empty="No confirmed reports." /><BarList title="Ratings" data={d.ratings.map((r) => ({ label: `${r.rating} out of 5`, count: r.count }))} empty="No reviews yet." /></div></>}</Load>;
}
