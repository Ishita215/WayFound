import { AnimatePresence, motion } from 'framer-motion';
import { Bell, ChevronDown, Menu, X } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useApi } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { Assistant, AssistantProvider } from './Assistant.tsx';
import { Avatar, Skeletons } from './ui.tsx';

export const Logo = ({ light }: { light?: boolean }) => (
  <Link to="/" className={`flex min-h-11 items-center gap-2.5 text-xl font-extrabold tracking-tight ${light ? 'text-white' : 'text-navy'}`}>
    <svg viewBox="0 0 32 32" className="size-9 shrink-0" aria-hidden><rect width="32" height="32" rx="8" fill={light ? '#fff' : '#000000'} /><circle cx="16" cy="7.5" r="3" fill="#ffffff" /><path d="M7 13h18M16 13v6M16 19l-5.500 7M16 19l5.500 7" stroke={light ? '#000000' : '#fff'} strokeWidth="3" strokeLinecap="round" fill="none" /></svg>EVERYONE
  </Link>
);
const MAIN = [['/start', 'All options'], ['/explore', 'Explore'], ['/accessibility-map', 'Accessibility Map'], ['/community', 'Community'], ['/businesses', 'For Businesses']];
const ABOUT = [['/about', 'About us'], ['/how-it-works', 'How it works'], ['/impact', 'Our impact'], ['/ultron', 'ULTRON'], ['/accessibility-guide', 'Accessibility guide'], ['/contact', 'Contact']];

function Menu_({ label, children, button, align = 'left' }: { label: string; children: ReactNode; button: ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null), here = useLocation();
  useEffect(() => setOpen(false), [here]);
  return (
    <div ref={ref} className="relative" onKeyDown={(e) => { if (e.key === 'Escape' && open) { setOpen(false); ref.current?.querySelector('button')?.focus(); } }} onBlur={(e) => { if (!ref.current?.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)} className="flex min-h-11 items-center gap-1.5 rounded-full px-3 font-bold text-navy hover:bg-teal-soft">{button}<ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden /></button>
      <AnimatePresence>{open && <motion.ul initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }} className={`card absolute top-full mt-2 w-60 p-2 shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}>{children}</motion.ul>}</AnimatePresence>
    </div>
  );
}
const item = 'flex min-h-11 w-full items-center rounded-xl px-3 text-left font-semibold text-navy hover:bg-teal-soft aria-[current=page]:bg-teal-soft';

export function useAccountLinks() {
  const { user } = useSession();
  return user ? [['/dashboard', 'Dashboard'], ['/dashboard/profile', 'Profile'], ['/dashboard/preferences', 'Accessibility preferences'], ['/dashboard/saved-places', 'Saved places'], ...(user.role === 'business' || user.role === 'admin' ? [['/business/dashboard', 'Business portal']] : []), ...(user.role === 'admin' ? [['/admin', 'Administration']] : [])] : [];
}

function Nav() {
  const { user, loading, logout } = useSession(), navigate = useNavigate(), here = useLocation(), [open, setOpen] = useState(false), account = useAccountLinks();
  const unread = useApi<{ unread: number }>(user ? '/me/notifications?limit=1' : null).data?.unread ?? 0;
  useEffect(() => setOpen(false), [here]);
  const leave = async () => { await logout(); navigate('/'); };
  const inAbout = ABOUT.some(([to]) => here.pathname === to);
  return (
    <header className="sticky top-0 z-[1000] border-b border-line bg-surface">
      <nav aria-label="Main" className="wrap flex h-18 items-center gap-2">
        <Logo />
        <ul className="mx-auto hidden items-center lg:flex">
          {MAIN.map(([to, label]) => <li key={to}><NavLink to={to} className="relative flex min-h-11 items-center px-3 font-bold text-navy hover:text-teal-ink">{({ isActive }) => <>{label}{isActive && <motion.span layoutId="nav-line" className="absolute inset-x-3 bottom-1 h-[3px] rounded-full bg-teal-ink" />}</>}</NavLink></li>)}
          <li className="relative"><Menu_ label="About, menu" button="About">{ABOUT.map(([to, label]) => <li key={to}><NavLink to={to} className={item}>{label}</NavLink></li>)}</Menu_>{inAbout && <motion.span layoutId="nav-line" className="absolute inset-x-3 bottom-1 h-[3px] rounded-full bg-teal-ink" />}</li>
        </ul>
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          {user ? <>
            <Link to="/dashboard/notifications" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} className="relative grid size-11 place-items-center rounded-full text-navy hover:bg-teal-soft"><Bell className="size-5" aria-hidden />{unread > 0 && <span aria-hidden className="absolute top-0.5 right-0 grid min-w-5 place-items-center rounded-full bg-red-ink px-1 text-xs font-bold text-white">{unread > 9 ? '9+' : unread}</span>}</Link>
            <div className="hidden lg:block"><Menu_ label={`Account menu for ${user.name}`} align="right" button={<Avatar name={user.name} image={user.profileImage} size="size-9" />}>{account.map(([to, label]) => <li key={to}><NavLink end to={to} className={item}>{label}</NavLink></li>)}<li className="mt-1 border-t border-line pt-1"><button className={item} onClick={leave}>Log out</button></li></Menu_></div>
          </> : !loading && <div className="hidden items-center gap-1 lg:flex"><Link to="/login" className="btn btn-ghost">Login</Link><Link to="/register" className="btn btn-outline">Sign Up</Link></div>}
          <Link to="/ultron" className="btn btn-primary ml-2 hidden tracking-[0.1em] xl:inline-flex">ULTRON</Link>
          <button className="grid size-12 place-items-center rounded-full text-navy hover:bg-teal-soft lg:hidden" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X aria-hidden /> : <Menu aria-hidden />}</button>
        </div>
      </nav>
      <div id="mobile-menu" hidden={!open} className="absolute inset-x-0 top-full max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-b border-line bg-surface p-4 shadow-lg lg:hidden">
        <nav aria-label="Mobile"><ul>{[...MAIN, ...ABOUT].map(([to, label]) => <li key={to}><NavLink to={to} className={`${item} text-lg`}>{label}</NavLink></li>)}</ul>
          <ul className="mt-3 border-t border-line pt-3">{user ? <>{account.map(([to, label]) => <li key={to}><NavLink end to={to} className={item}>{label}</NavLink></li>)}<li><button className={item} onClick={leave}>Log out</button></li></> : <><li><Link to="/login" className="btn btn-outline mb-2 w-full">Login</Link></li><li><Link to="/register" className="btn btn-dark w-full">Sign Up</Link></li></>}</ul></nav>
      </div>
    </header>
  );
}

const FOOTER: [string, string[][]][] = [
  ['Discover', [['/explore', 'Explore places'], ['/accessibility-map', 'Accessibility map'], ['/needs', 'Find by need'], ['/ultron', 'ULTRON'], ['/accessibility-guide', 'Accessibility guide'], ['/community', 'Community']]],
  ['For businesses', [['/businesses', 'Overview'], ['/business/profile', 'Claim your listing'], ['/business/dashboard', 'Business portal']]],
  ['Support', [['/how-it-works', 'How it works'], ['/contact', 'Contact us'], ['/about', 'About us'], ['/impact', 'Our impact']]],
  ['Policies', [['/privacy', 'Privacy policy'], ['/terms', 'Terms of use'], ['/accessibility-guide#statement', 'Accessibility statement']]],
];
const Footer = () => (
  <footer className="bg-navy pt-14 pb-28 text-white">
    <div className="wrap grid gap-10 md:grid-cols-[1.4fr_repeat(4,1fr)]">
      <div><Logo light /><p className="mt-3 max-w-xs text-lg">Accessibility isn't a privilege. It's a right.</p></div>
      {FOOTER.map(([title, links]) => <nav key={title} aria-label={title}><h2 className="mb-2 text-base text-white">{title}</h2><ul>{links.map(([to, label]) => <li key={label}><Link to={to} className="inline-flex min-h-9 items-center hover:underline">{label}</Link></li>)}</ul></nav>)}
    </div>
    <p className="wrap mt-12 text-[0.95rem] text-[#d0d0d0]">Place data © <a className="underline" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, available under the Open Database Licence. Information can be out of date, so please confirm with a place before you travel.</p>
  </footer>
);

export function Layout() {
  const here = useLocation(), main = useRef<HTMLElement>(null), shown = useRef(here.pathname), [title, setTitle] = useState('');
  const app = /^\/(dashboard|business\/|admin)/.test(here.pathname), alone = here.pathname === '/' || here.pathname === '/ultron', full = alone || here.pathname === '/accessibility-map';
  useEffect(() => {
    if (here.hash) { const t = setTimeout(() => { const el = document.getElementById(here.hash.slice(1)); el?.scrollIntoView(); el?.focus({ preventScroll: true }); }, 350); return () => clearTimeout(t); }
    if (shown.current === here.pathname) return;
    shown.current = here.pathname;
    scrollTo({ top: 0, behavior: 'instant' });
    // Moves focus to the new page and announces its name, as a full page load would.
    if (!document.activeElement?.closest('[role=dialog]')) main.current?.focus({ preventScroll: true });
    const t = setTimeout(() => setTitle(document.title), 400);
    return () => clearTimeout(t);
  }, [here.pathname, here.hash]);
  return (
    <AssistantProvider>
      <a href="#main" className="btn btn-dark fixed top-3 left-3 z-[2000] -translate-y-24 focus:translate-y-0" onClick={(e) => { e.preventDefault(); main.current?.focus(); main.current?.scrollIntoView(); }}>Skip to main content</a>
      <p aria-live="polite" className="sr-only">{title}</p>
      {!alone && <Nav />}
      <main id="main" ref={main} tabIndex={-1} className={full ? '' : 'min-h-[70vh] pb-20'}>
        <motion.div key={app ? 'app' : here.pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
          <Suspense fallback={<div className="wrap grid gap-4 py-12"><Skeletons /></div>}><Outlet /></Suspense>
        </motion.div>
      </main>
      {!full && <Footer />}
      {!alone && <Assistant />}
    </AssistantProvider>
  );
}
