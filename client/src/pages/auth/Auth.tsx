import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Button, Choice, Choices, Input, Notice } from '../../components/ui.tsx';
import { api, queryClient, refresh, useConfig } from '../../lib/api.ts';
import { useTitle } from '../../lib/format.ts';
import { useApiForm } from '../../lib/form.ts';
import { useSession } from '../../lib/session.tsx';
import type { User } from '../../lib/types.ts';

const passwordRule = z.string().min(10, 'Use at least 10 characters.').max(72, 'Use at most 72 characters.').regex(/[a-z]/i, 'Include at least one letter.').regex(/\d/, 'Include at least one number.');
const emailRule = z.string().trim().pipe(z.email('Enter an email address like name@example.com.'));

const Frame = ({ title, children, lead }: { title: string; lead?: ReactNode; children: ReactNode }) => {
  useTitle(title);
  return <div className="wrap grid gap-10 py-12 lg:grid-cols-2"><div className="w-full max-w-lg"><h1 className="text-4xl font-extrabold">{title}</h1>{lead && <div className="mt-2 text-lg text-muted">{lead}</div>}<div className="mt-8 grid gap-6">{children}</div></div>
    <div aria-hidden className="hidden overflow-hidden rounded-3xl bg-teal-soft lg:block"><img src="/frames/149.webp" alt="" className="h-full max-h-[40rem] w-full object-cover" /></div></div>;
};
const GoogleMark = () => <svg viewBox="0 0 48 48" className="size-5" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.700 1.200 9.200 3.600l6.900-6.900C35.900 2.400 30.500 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.400 13.700 17.700 9.500 24 9.500z" /><path fill="#4285F4" d="M47 24.600c0-1.600-.2-3.100-.4-4.600H24v9h12.900c-.6 3-2.200 5.500-4.800 7.200l7.700 6C44.400 38 47 32 47 24.600z" /><path fill="#FBBC05" d="M10.500 28.600A14.500 14.500 0 0 1 9.800 24c0-1.600.3-3.100.8-4.600l-8-6.200A24 24 0 0 0 0 24c0 3.900.9 7.500 2.600 10.800l7.900-6.200z" /><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-7.900 6.200C6.500 42.600 14.600 48 24 48z" /></svg>;
const Or = () => <div className="flex items-center gap-4 text-muted"><span className="h-px flex-1 bg-line" />or use your email<span className="h-px flex-1 bg-line" /></div>;
/** Shown only when Google login really works. While developing, a note explains why it is missing. */
const Google = () => {
  const config = useConfig();
  if (config?.google) return <><a href="/api/auth/google" className="btn btn-outline min-h-13 text-base"><GoogleMark />Continue with Google</a><Or /></>;
  return config && import.meta.env.DEV ? <Notice title="Google login needs its keys">Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to server/.env. The steps are in README.md. Visitors to the finished website never see this note.</Notice> : null;
};
const GOOGLE_ERRORS: Record<string, string> = { google_unavailable: 'Google login is not set up on this website.', google_cancelled: 'You closed the Google window before finishing. Try again, or use your email.', google_other: 'This email is already connected to a different Google account. Log in with your password, or choose the other account.', google_failed: 'Google login did not finish. Please try again.', google_unverified: 'Google has not verified that email address.', suspended: 'This account is suspended. Contact us if you think this is a mistake.' };

export function Login() {
  const { user, setUser } = useSession(), here = useLocation(), navigate = useNavigate(), [params] = useSearchParams(), state = here.state as { from?: string; notice?: string } | null;
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('verify')), [verify, setVerify] = useState<string | null>(token && 'busy'), asked = useRef(false);
  const f = useApiForm(z.object({ email: emailRule, password: z.string().min(1, 'Enter your password.') }), { email: '', password: '' });
  useEffect(() => {
    if (!token || asked.current) return;
    asked.current = true;
    history.replaceState(history.state, '', '/login');
    api('/auth/verify-email', { body: { token } }).then(() => { setVerify('ok'); void refresh('/auth/me'); }).catch((e) => setVerify(e.message));
  }, [token]);
  if (user && !verify) return <Navigate to={state?.from ?? '/dashboard'} replace />;
  return (
    <Frame title="Welcome back" lead={state?.notice ?? 'Log in to see your places.'}>
      {verify === 'busy' && <Notice>Confirming your email.</Notice>}{verify === 'ok' && <Notice tone="ok" title="Your email is confirmed">You can now report barriers, write reviews and post.</Notice>}{verify && !['busy', 'ok'].includes(verify) && <Notice tone="error">{verify}</Notice>}
      {params.get('error') && <Notice tone="error">{GOOGLE_ERRORS[params.get('error')!] ?? 'Login failed. Please try again.'}</Notice>}
      {user ? <Link className="btn btn-primary" to="/dashboard">Go to your dashboard</Link> : <>
        <Google /><form noValidate className="grid gap-5" onSubmit={f.submit(async (v) => { const r = await api<{ user: User }>('/auth/login', { body: v }); queryClient.removeQueries({ predicate: (q) => !['/config', '/auth/me'].includes(q.queryKey[0] as string) }); setUser(r.user); navigate(state?.from ?? (r.user.onboardingCompleted ? '/dashboard' : '/onboarding'), { replace: true }); })}>
          <Input label="Email" type="email" autoComplete="email" error={f.error('email')} {...f.register('email')} /><Input label="Password" type="password" autoComplete="current-password" error={f.error('password')} {...f.register('password')} />
          {f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy}>Log in</Button></form>
        <p><Link className="link" to="/forgot-password">Forgot your password?</Link></p><p>New here? <Link className="link" to="/register">Create an account</Link></p></>}
    </Frame>
  );
}
export function Register() {
  const { user, setUser } = useSession(), navigate = useNavigate(), [params] = useSearchParams(), [sent, setSent] = useState(false);
  const f = useApiForm(z.object({ accountType: z.enum(['personal', 'business']), name: z.string().trim().min(2, 'Enter your name.').max(80), email: emailRule, password: passwordRule }), { accountType: params.get('type') === 'business' ? 'business' : 'personal', name: '', email: '', password: '' });
  if (user && !sent) return <Navigate to="/dashboard" replace />;
  return (
    <Frame title="Let's get you started" lead="This takes a minute. After that we ask what helps you, and you decide how much to tell us.">
      <Google /><form noValidate className="grid gap-5" onSubmit={f.submit(async (v) => { setSent(true); try { const r = await api<{ user: User }>('/auth/register', { body: v }); setUser(r.user); navigate(v.accountType === 'business' ? '/business/profile' : '/onboarding', { replace: true }); } catch (e) { setSent(false); throw e; } })}>
        <Choices legend="What is this account for?"><Choice type="radio" value="personal" {...f.register('accountType')}>Myself</Choice><Choice type="radio" value="business" {...f.register('accountType')}>A business or institution</Choice></Choices>
        <Input label="Name" autoComplete="name" hint="Shown next to your posts and reviews." error={f.error('name')} {...f.register('name')} /><Input label="Email" type="email" autoComplete="email" error={f.error('email')} {...f.register('email')} />
        <Input label="Password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." error={f.error('password')} {...f.register('password')} />
        <p className="text-sm">By creating an account you accept the <Link className="link" to="/terms">terms of use</Link>. Our <Link className="link" to="/privacy">privacy policy</Link> says what we keep.</p>
        {f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy}>Create account</Button></form>
      <p>Already have an account? <Link className="link" to="/login">Log in</Link></p>
    </Frame>
  );
}
export function Forgot() {
  const [sent, setSent] = useState(''), f = useApiForm(z.object({ email: emailRule }), { email: '' }), config = useConfig();
  return <Frame title="Reset your password" lead="We will email you a link that works for one hour.">{sent ? <div role="status" className="grid gap-4"><Notice tone="ok" title="Check your email">If {sent} has an account, a link is on its way. Look in your spam folder too.</Notice>{config && !config.email && <Notice tone="warn">Email is not set up on this server, so nothing was sent. During development, find the message in server/var/outbox.</Notice>}</div>
    : <form noValidate className="grid gap-5" onSubmit={f.submit(async (v) => { await api('/auth/forgot-password', { body: v }); setSent(v.email); })}><Input label="Email" type="email" autoComplete="email" error={f.error('email')} {...f.register('email')} />{f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy}>Send the link</Button></form>}<p><Link className="link" to="/login">Back to login</Link></p></Frame>;
}
export function Reset() {
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') ?? ''), [done, setDone] = useState(false);
  const f = useApiForm(z.object({ password: passwordRule, again: z.string() }).refine((v) => v.password === v.again, { path: ['again'], message: 'The passwords do not match.' }), { password: '', again: '' });
  return <Frame title="Choose a new password">{done ? <div role="status" className="grid gap-4"><Notice tone="ok" title="Your password was changed">We logged you out everywhere else.</Notice><Link className="btn btn-primary" to="/login">Log in</Link></div> : !token ? <><Notice tone="warn">This link is not complete. Open it from the email again, or ask for a new one.</Notice><Link className="btn btn-primary" to="/forgot-password">Get a new link</Link></>
    : <form noValidate className="grid gap-5" onSubmit={f.submit(async (v) => { await api('/auth/reset-password', { body: { token, password: v.password } }); setDone(true); void refresh('/auth/me'); })}><Input label="New password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." error={f.error('password')} {...f.register('password')} /><Input label="New password again" type="password" autoComplete="new-password" error={f.error('again')} {...f.register('again')} />{f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy}>Change password</Button></form>}</Frame>;
}
