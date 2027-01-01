import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { Suspense } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { useSession } from '../lib/session.tsx';
import type { User } from '../lib/types.ts';
import { Empty, Skeletons } from './ui.tsx';

/** Guards the interface only. The API checks the same rules again on every request. */
export function Protected({ roles }: { roles?: User['role'][] }) {
  const { user, loading } = useSession(), here = useLocation();
  if (loading) return <div className="wrap grid gap-4 py-12"><Skeletons /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: here.pathname + here.search }} />;
  if (roles && !roles.includes(user.role)) return <div className="wrap py-16"><Empty title="You do not have access to this area">This page is for {roles.includes('business') ? 'business accounts' : 'administrators'}.</Empty></div>;
  return <Outlet />;
}
export function AppShell({ label, links }: { label: string; links: [string, string, LucideIcon][] }) {
  const here = useLocation();
  return (
    <div className="wrap grid gap-8 py-8 lg:grid-cols-[15rem_1fr]">
      <nav aria-label={label} className="min-w-0"><p className="mb-2 hidden px-3 font-bold text-muted lg:block">{label}</p>
        <ul className="flex flex-wrap gap-1 lg:sticky lg:top-24 lg:flex-col">{links.map(([to, text, Icon]) => <li key={to}><NavLink end to={to} className={({ isActive }) => `relative flex min-h-11 items-center gap-2.5 rounded-xl px-3 font-bold transition-colors ${isActive ? 'text-white' : 'text-navy hover:bg-teal-soft'}`}>{({ isActive }) => <>{isActive && <motion.span layoutId={`shell-${label}`} className="absolute inset-0 rounded-xl bg-navy" />}<Icon className="relative size-5" aria-hidden /><span className="relative">{text}</span></>}</NavLink></li>)}</ul></nav>
      <motion.div key={here.pathname} className="min-w-0" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}><Suspense fallback={<div className="grid gap-4"><Skeletons /></div>}><Outlet /></Suspense></motion.div>
    </div>
  );
}
