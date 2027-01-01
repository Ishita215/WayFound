import { Camera, Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { BADGES } from '../../../../shared/taxonomy.ts';
import { Avatar, Button, Dialog, Input, Load, Notice, PageHeader, Select, Switch, Textarea, useToast } from '../../components/ui.tsx';
import { AboutDisability, HelpNotes, PrivateNote, suggestedNeeds, type Me } from '../../components/AboutMe.tsx';
import { Requirements, useSavePreferences } from '../../components/Settings.tsx';
import { ApiError, api, queryClient, refresh, useApi, useConfig } from '../../lib/api.ts';
import { formatDate, timeAgo, useTitle } from '../../lib/format.ts';
import { useApiForm } from '../../lib/form.ts';
import { useSession } from '../../lib/session.tsx';
import type { User } from '../../lib/types.ts';

const split = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const phone = z.string().trim().max(30).regex(/^[+\d\s().-]*$/, 'Use digits, spaces and + ( ) - only.');
const schema = z.object({ name: z.string().trim().min(2, 'Enter your name.').max(80), pronouns: z.string().max(40), bio: z.string().max(500), phone, city: z.string().max(80), country: z.string().max(80), languages: z.string().max(300), dateOfBirth: z.string(), gender: z.string().max(40), preferredContact: z.enum(['email', 'phone', 'text']), ecName: z.string().max(80), ecRelationship: z.string().max(60), ecPhone: phone });
const Card = ({ title, children, hint }: { title: string; hint?: string; children: React.ReactNode }) => <section className="card p-5 sm:p-7"><h2 className="text-2xl">{title}</h2>{hint && <p className="mt-1 text-muted">{hint}</p>}<div className="mt-5 grid gap-5">{children}</div></section>;

export default function Profile() {
  useTitle('Profile');
  const { user: u, setUser } = useSession(), user = u!, p = user.profile, toast = useToast(), config = useConfig(), [showBadges, setShow] = useState(p?.showContributions ?? true), [photoBusy, setPhotoBusy] = useState(false), [mail, setMail] = useState<string>();
  const f = useApiForm(schema, { name: user.name, pronouns: p?.pronouns ?? '', bio: p?.bio ?? '', phone: p?.phone ?? '', city: p?.city ?? '', country: p?.country ?? '', languages: p?.languages.join(', ') ?? '', dateOfBirth: p?.dateOfBirth ?? '', gender: p?.gender ?? '', preferredContact: p?.preferredContact ?? 'email', ecName: p?.emergencyContact?.name ?? '', ecRelationship: p?.emergencyContact?.relationship ?? '', ecPhone: p?.emergencyContact?.phone ?? '' });
  const photo = async (file: File | null) => {
    setPhotoBusy(true);
    try { const form = new FormData(); if (file) form.append('image', file); const r = await api<{ user: User }>('/me/avatar', file ? { body: form } : { method: 'DELETE' }); setUser(r.user); toast(file ? 'Photo updated.' : 'Photo removed.'); void refresh('/me/'); } catch (e) { toast((e as Error).message, 'error'); }
    setPhotoBusy(false);
  };
  return <><PageHeader title="Profile">Member since {formatDate(user.createdAt)}. Only your name, photo and badges are public.</PageHeader><div className="grid gap-6">
    {!user.emailVerified && <Notice tone="warn" title="Confirm your email to contribute"><p>We sent a link to {user.email}.</p><Button variant="dark" small className="mt-3" onClick={async () => { try { const r = await api<{ emailSent: boolean }>('/auth/resend-verification', { method: 'POST' }); setMail(r.emailSent ? 'We sent a new link.' : 'Email is not set up on this server, so nothing was sent. During development, find the message in server/var/outbox.'); } catch (e) { setMail((e as Error).message); } }}>Send a new link</Button>{(mail || (config && !config.email)) && <p role="status" className="mt-3">{mail ?? 'Email is not set up on this server. During development, find the link in server/var/outbox.'}</p>}</Notice>}
    <section className="card flex flex-wrap items-center gap-6 p-5 sm:p-7"><Avatar name={user.name} image={user.profileImage} size="size-24 text-4xl" /><div className="min-w-52 flex-1"><p className="text-2xl font-extrabold text-navy">{user.name}</p><p className="text-muted">{user.email}{user.emailVerified && ', confirmed'}</p><p className="mt-1">{user.badges.length ? user.badges.map((b) => BADGES.find((x) => x.key === b.key)?.label).join(', ') : 'No badges yet'}</p></div>
      <div className="flex flex-wrap gap-2"><label className={`btn btn-outline btn-sm has-focus-visible:outline-3 ${photoBusy ? 'opacity-50' : ''}`}><Camera className="size-4" aria-hidden />{user.profileImage ? 'Change photo' : 'Add photo'}<input type="file" className="sr-only" disabled={photoBusy} accept="image/jpeg,image/png,image/webp,image/avif" onChange={(e) => { const x = e.target.files?.[0]; if (x) void photo(x); e.target.value = ''; }} /></label>{user.profileImage && <Button variant="ghost" small disabled={photoBusy} onClick={() => photo(null)}>Remove photo</Button>}</div></section>
    <form noValidate className="grid gap-6" onSubmit={f.submit(async (v) => {
      try { const r = await api<{ user: User }>('/me/profile', { method: 'PUT', body: { name: v.name, profile: { pronouns: v.pronouns, bio: v.bio, phone: v.phone, city: v.city, country: v.country, languages: split(v.languages), mobilityAids: user.profile?.mobilityAids ?? [], dateOfBirth: v.dateOfBirth, gender: v.gender, preferredContact: v.preferredContact, showContributions: showBadges, emergencyContact: { name: v.ecName, relationship: v.ecRelationship, phone: v.ecPhone } } } }); setUser(r.user); void refresh('/me/'); toast('Profile saved.'); }
      catch (e) { if (e instanceof ApiError && Object.keys(e.fields).length) throw new ApiError(e.status, Object.values(e.fields)[0]); throw e; }
    })}>
      <Card title="About you"><div className="grid gap-5 sm:grid-cols-2"><Input label="Name" autoComplete="name" error={f.error('name')} {...f.register('name')} /><Input label="Pronouns" optional error={f.error('pronouns')} {...f.register('pronouns')} /><Input label="Date of birth" optional type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} error={f.error('dateOfBirth')} {...f.register('dateOfBirth')} /><Input label="Gender" optional error={f.error('gender')} {...f.register('gender')} /><Input label="City" optional autoComplete="address-level2" error={f.error('city')} {...f.register('city')} /><Input label="Country" optional autoComplete="country-name" error={f.error('country')} {...f.register('country')} /></div><Textarea label="Bio" optional maxLength={500} error={f.error('bio')} {...f.register('bio')} /><Input label="Languages" optional hint="Separate them with commas." error={f.error('languages')} {...f.register('languages')} /></Card>
      <Card title="Contact" hint="Private. Shown only to you."><div className="grid gap-5 sm:grid-cols-2"><Input label="Phone" optional type="tel" autoComplete="tel" error={f.error('phone')} {...f.register('phone')} /><Select label="Preferred way to be contacted" {...f.register('preferredContact')}><option value="email">Email</option><option value="phone">Phone call</option><option value="text">Text message</option></Select></div></Card>
      <Card title="Emergency contact" hint="Private. Kept here for you to look up. We never contact this person."><div className="grid gap-5 sm:grid-cols-3"><Input label="Contact name" optional autoComplete="off" error={f.error('ecName')} {...f.register('ecName')} /><Input label="Relationship" optional autoComplete="off" error={f.error('ecRelationship')} {...f.register('ecRelationship')} /><Input label="Contact phone" optional type="tel" autoComplete="off" error={f.error('ecPhone')} {...f.register('ecPhone')} /></div></Card>
      <section className="card px-5 py-2 sm:px-7"><Switch label="Show my badges" hint="Next to your posts and comments." checked={showBadges} onChange={setShow} /></section>
      {f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy} className="justify-self-start">Save profile</Button></form>
    <MyAccess /><Security /><YourData /></div></>;
}
/** Saved apart from the form above, because these answers are kept with the private preferences. */
function MyAccess() {
  const { user: u, setUser } = useSession(), user = u!, a = user.accessibilityPreferences, p = user.profile, save = useSavePreferences(), toast = useToast(), [busy, setBusy] = useState(false);
  const [me, setMe] = useState<Me>({ disabilities: a?.disabilities ?? [], ownWords: a?.ownWords ?? '', aids: p?.mobilityAids ?? [], helpNotes: a?.helpNotes ?? '' }), [needs, setNeeds] = useState<string[]>(a?.requirements ?? []);
  const more = suggestedNeeds(me.disabilities).filter((k) => !needs.includes(k));
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api<{ user: User }>('/me/profile', { method: 'PUT', body: { name: user.name, profile: { ...p, mobilityAids: me.aids } } });
      setUser(r.user);
      if (await save({ accessibilityPreferences: { requirements: needs, disabilities: me.disabilities, ownWords: me.ownWords, helpNotes: me.helpNotes } }, 'Your access profile is saved.')) void refresh('/me/dashboard', '/locations/recommended');
    } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(false);
  };
  return <Card title="My disability and what helps me" hint="All optional. Share as much or as little as you like."><PrivateNote>Private to you. Other members, businesses and our administrators cannot see your answers.</PrivateNote><AboutDisability value={me} onChange={(v) => setMe({ ...me, ...v })} />
    <Requirements value={needs} onChange={setNeeds} />{more.length > 0 && <Button variant="outline" small className="justify-self-start" onClick={() => setNeeds([...needs, ...more])}>Add suggestions from my answers</Button>}<HelpNotes value={me.helpNotes} onChange={(helpNotes) => setMe({ ...me, helpNotes })} /><Button busy={busy} className="justify-self-start" onClick={submit}>Save my access profile</Button></Card>;
}
function Security() {
  const toast = useToast(), q = useApi<{ hasPassword: boolean; google: boolean; items: { id: string; userAgent: string; lastUsedAt: string; current: boolean }[] }>('/me/sessions');
  const f = useApiForm(z.object({ current: z.string(), password: z.string().min(10, 'Use at least 10 characters.').max(72).regex(/[a-z]/i, 'Include at least one letter.').regex(/\d/, 'Include at least one number.') }), { current: '', password: '' });
  const device = (s: string) => `${/Edg/.test(s) ? 'Edge' : /Chrome/.test(s) ? 'Chrome' : /Firefox/.test(s) ? 'Firefox' : /Safari/.test(s) ? 'Safari' : 'Browser'} on ${/iPhone|iPad/.test(s) ? 'iOS' : /Android/.test(s) ? 'Android' : /Mac/.test(s) ? 'macOS' : /Windows/.test(s) ? 'Windows' : 'another device'}`;
  const own = q.data?.hasPassword ?? true;
  return <Card title="Password and devices">{q.data && !own && <p>You log in with Google. Add a password if you also want to log in with your email.</p>}<form noValidate className="grid items-start gap-5 sm:grid-cols-2" onSubmit={f.submit(async (v) => { await api('/me/password', { body: v }); f.reset(); toast(own ? 'Password changed. Other devices were logged out.' : 'Password added.'); void refresh('/me/sessions'); })}>{own && <Input label="Current password" type="password" autoComplete="current-password" error={f.error('current')} {...f.register('current')} />}<Input label="New password" type="password" autoComplete="new-password" error={f.error('password')} {...f.register('password')} />{f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" variant="dark" busy={f.busy} className="justify-self-start">{own ? 'Change password' : 'Add password'}</Button></form>
    <Load q={q}>{(d) => <div>{d.google && own && <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><p className="font-bold text-navy">Google is connected</p><Button variant="outline" small onClick={async () => { try { await api('/me/google', { method: 'DELETE' }); toast('Google was disconnected.'); void refresh('/me/sessions'); } catch (e) { toast((e as Error).message, 'error'); } }}>Disconnect Google</Button></div>}<h3 className="mb-2 text-lg">Where you are logged in</h3><ul className="mb-4 grid gap-2">{d.items.map((s) => <li key={s.id}>{device(s.userAgent)}, {s.current ? 'this device' : `last used ${timeAgo(s.lastUsedAt)}`}</li>)}</ul>{d.items.length > 1 && <Button variant="outline" small onClick={async () => { await api('/me/sessions', { method: 'DELETE' }); toast('Other devices were logged out.'); void refresh('/me/sessions'); }}>Log out other devices</Button>}</div>}</Load></Card>;
}
function YourData() {
  const [open, setOpen] = useState(false), [text, setText] = useState(''), [error, setError] = useState<string>(), [busy, setBusy] = useState(false), navigate = useNavigate(), { setUser } = useSession(), toast = useToast();
  return <Card title="Your data"><div className="flex flex-wrap gap-3"><a className="btn btn-outline" href="/api/me/export" download><Download className="size-4" aria-hidden />Download my data</a><Button variant="outline" onClick={() => setOpen(true)}><Trash2 className="size-4" aria-hidden />Delete my account</Button></div>
    <Dialog open={open} onClose={() => setOpen(false)} title="Delete your account?"><form className="grid gap-5" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(undefined); try { await api('/me', { method: 'DELETE', body: { confirm: text } }); queryClient.clear(); setUser(null); navigate('/'); toast('Your account was deleted.'); } catch (x) { setError(x instanceof ApiError ? x.fields.confirm ?? x.message : 'Something went wrong.'); setBusy(false); } }}><p>This removes your profile, preferences, reviews, posts and comments for good. Barrier reports stay without your name, because other people rely on them.</p><Input label="Type DELETE to confirm" value={text} autoComplete="off" onChange={(e) => setText(e.target.value)} error={error} /><Button type="submit" variant="danger" busy={busy}>Delete my account</Button></form></Dialog></Card>;
}
