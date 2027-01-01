import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AboutDisability, HelpNotes, PrivateNote, suggestedNeeds, type Me } from '../../components/AboutMe.tsx';
import { DisplaySettings, HomeArea, NotificationSettings, Requirements, useSavePreferences } from '../../components/Settings.tsx';
import { Button, Input, Notice, Textarea } from '../../components/ui.tsx';
import { ApiError, api, refresh } from '../../lib/api.ts';
import { useTitle } from '../../lib/format.ts';
import { useSession } from '../../lib/session.tsx';
import type { User } from '../../lib/types.ts';

const split = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
export default function Onboarding() {
  useTitle('Set up your profile');
  const { user: u, setUser } = useSession(), user = u!, p = user.profile, a = user.accessibilityPreferences, save = useSavePreferences(), navigate = useNavigate();
  const [step, setStep] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState<string>(), heading = useRef<HTMLHeadingElement>(null), first = useRef(true);
  const [you, setYou] = useState({ name: user.name, pronouns: p?.pronouns ?? '', dateOfBirth: p?.dateOfBirth ?? '', gender: p?.gender ?? '', phone: p?.phone ?? '', city: p?.city ?? '', country: p?.country ?? '', languages: p?.languages.join(', ') ?? '', bio: p?.bio ?? '' });
  const [me, setMe] = useState<Me>({ disabilities: a?.disabilities ?? [], ownWords: a?.ownWords ?? '', aids: p?.mobilityAids ?? [], helpNotes: a?.helpNotes ?? '' });
  const [needs, setNeeds] = useState(a?.requirements ?? []), [touched, setTouched] = useState(needs.length > 0), [area, setArea] = useState(user.locationPreferences?.lat !== undefined ? user.locationPreferences : undefined), [notices, setNotices] = useState(user.notificationSettings);
  const [person, setPerson] = useState({ name: p?.emergencyContact?.name ?? '', relationship: p?.emergencyContact?.relationship ?? '', phone: p?.emergencyContact?.phone ?? '' });
  useEffect(() => { if (first.current) first.current = false; else heading.current?.focus(); }, [step]);

  const given = you.name.trim().split(' ')[0] || 'there';
  const steps = [
    { title: `Hello, ${given}. Nice to meet you.`, lead: 'We have a few questions so that we can show places that fit you. Answer the ones you like and skip the rest. You can change everything later.' },
    { title: 'Tell us about you', lead: 'Only your name is public. Everything else here is for your eyes.' },
    { title: 'Is there a disability you would like us to know about?', lead: 'You never have to answer this. If you do, we can suggest what to look for.' },
    { title: 'What makes a place work for you?', lead: 'We put places with these facilities first.' },
    { title: 'Where do you go most often?', lead: 'We start your recommendations there.' },
    { title: 'Last one: someone to call', lead: 'Keep a trusted person here so that their number is easy to find. We never contact them.' },
  ];
  const go = (n: number) => { if (n === 3 && !touched) setNeeds(suggestedNeeds(me.disabilities)); setError(undefined); setStep(n); };
  const leave = () => { void refresh('/me/', '/locations/recommended'); navigate('/dashboard'); };
  const skipAll = async () => { setBusy(true); if (await save({ onboardingCompleted: true })) leave(); setBusy(false); };
  const finish = async () => {
    setBusy(true); setError(undefined);
    try {
      const { name, languages, ...rest } = you;
      const r = await api<{ user: User }>('/me/profile', { method: 'PUT', body: { name, profile: { ...rest, languages: split(languages), mobilityAids: me.aids, preferredContact: p?.preferredContact ?? 'email', showContributions: p?.showContributions ?? true, emergencyContact: person } } });
      setUser(r.user);
      if (await save({ onboardingCompleted: true, accessibilityPreferences: { requirements: needs, disabilities: me.disabilities, ownWords: me.ownWords, helpNotes: me.helpNotes }, locationPreferences: area ?? null, notificationSettings: notices })) leave();
    } catch (e) { setError(e instanceof ApiError ? Object.values(e.fields)[0] ?? e.message : 'Something went wrong. Please try again.'); }
    setBusy(false);
  };
  const field = (k: keyof typeof you) => ({ value: you[k], onChange: (e: { target: { value: string } }) => setYou({ ...you, [k]: e.target.value }) });
  const who = (k: keyof typeof person) => ({ value: person[k], onChange: (e: { target: { value: string } }) => setPerson({ ...person, [k]: e.target.value }) });
  const body = [
    <div key="0" className="grid gap-4">{!user.emailVerified && <p>We also sent a link to {user.email}. Open it when you want to start contributing.</p>}<h2 className="mt-2 text-2xl">Is this easy to read?</h2><DisplaySettings /></div>,
    <div key="1" className="grid gap-5"><div className="grid gap-5 sm:grid-cols-2"><Input label="What should we call you?" autoComplete="name" maxLength={80} {...field('name')} error={you.name.trim().length < 2 ? 'Enter at least two letters.' : undefined} /><Input label="Pronouns" optional maxLength={40} {...field('pronouns')} /><Input label="Date of birth" optional type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} {...field('dateOfBirth')} /><Input label="Gender" optional maxLength={40} {...field('gender')} /><Input label="Phone" optional type="tel" autoComplete="tel" maxLength={30} {...field('phone')} /><Input label="Languages you speak" optional placeholder="Hindi, English" maxLength={300} {...field('languages')} /><Input label="City" optional autoComplete="address-level2" maxLength={80} {...field('city')} /><Input label="Country" optional autoComplete="country-name" maxLength={80} {...field('country')} /></div><Textarea label="Anything else you would like to share?" optional rows={3} maxLength={500} {...field('bio')} /></div>,
    <div key="2" className="grid gap-8"><PrivateNote>Private to you. Other members, businesses and our administrators cannot see your answers, and you can delete them at any time.</PrivateNote><AboutDisability value={me} onChange={(v) => setMe({ ...me, ...v })} /></div>,
    <div key="3" className="grid gap-6">{!touched && needs.length > 0 && <Notice>We ticked these from what you told us. Change anything that is not right.</Notice>}<Requirements value={needs} onChange={(v) => { setTouched(true); setNeeds(v); }} /><HelpNotes value={me.helpNotes} onChange={(helpNotes) => setMe({ ...me, helpNotes })} /></div>,
    <HomeArea key="4" value={area} onChange={(v) => setArea(v ?? undefined)} />,
    <div key="5" className="grid gap-8"><div className="grid gap-5 sm:grid-cols-3"><Input label="Contact name" optional autoComplete="off" maxLength={80} {...who('name')} /><Input label="Relationship" optional autoComplete="off" maxLength={60} {...who('relationship')} /><Input label="Contact phone" optional type="tel" autoComplete="off" maxLength={30} {...who('phone')} /></div><div><h2 className="mb-1 text-2xl">What may we tell you about?</h2><NotificationSettings value={notices} onChange={setNotices} /></div></div>,
  ];
  const last = step === steps.length - 1;
  return (
    <div className="wrap max-w-3xl py-12">
      <div className="mb-3 flex items-center justify-between"><p className="font-bold text-muted">Step {step + 1} of {steps.length}</p><Button variant="ghost" small busy={busy} onClick={skipAll}>Skip setup</Button></div>
      <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1} className="mb-10 h-2 overflow-hidden rounded-full bg-line"><motion.div className="h-full bg-navy" animate={{ width: `${((step + 1) / steps.length) * 100}%` }} /></div>
      <h1 ref={heading} tabIndex={-1} className="text-4xl font-extrabold sm:text-5xl">{steps[step].title}</h1><p className="mt-3 mb-8 text-lg">{steps[step].lead}</p>
      <AnimatePresence mode="wait"><motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.18 }}>{body[step]}</motion.div></AnimatePresence>
      {error && <div className="mt-6"><Notice tone="error">{error}</Notice></div>}
      <div className="mt-10 flex justify-between gap-3"><Button variant="outline" disabled={step === 0} onClick={() => go(step - 1)}>Back</Button><Button busy={busy} disabled={step > 0 && you.name.trim().length < 2} onClick={() => (last ? finish() : go(step + 1))}>{last ? 'Finish' : 'Continue'}</Button></div>
    </div>
  );
}
