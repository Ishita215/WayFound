import { Accessibility, ArrowUpRight, AudioLines, BookOpen, Building2, Flag, HeartHandshake, Map as MapIcon, Search, UserRound, Users, type LucideIcon } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { SearchBox, pickUrl } from '../../components/SearchBox.tsx';
import { useTitle } from '../../lib/format.ts';
import { useSession } from '../../lib/session.tsx';

export default function Start() {
  useTitle("Let's begin our search");
  const navigate = useNavigate(), { user } = useSession();
  const options: [string, string, string, LucideIcon][] = [
    ['/explore', 'Explore places', 'Search, filter and compare', Search], ['/needs', 'Find by need', 'Washrooms, lifts, parking and more', Accessibility],
    ['/accessibility-map?report=1', 'Report a barrier', 'Choose the place, then tell us', Flag], ['/community', 'Community', 'Stories, questions and tips', Users],
    user ? ['/dashboard/profile', 'My profile', 'Your details and preferences', UserRound] : ['/register', 'Create my profile', 'Get places that fit you', UserRound],
    ['/businesses', 'For businesses', 'Manage your listing', Building2], ['/accessibility-guide', 'Guide', 'What each facility means', BookOpen], ['/impact', 'Our impact', 'What members have done', HeartHandshake],
  ];
  const big = 'group relative flex min-h-64 flex-col justify-between overflow-hidden rounded-3xl border-2 border-black p-6 sm:p-8';
  return (
    <div className="wrap pt-12 pb-20 sm:pt-16">
      <h1 className="text-4xl font-extrabold sm:text-6xl">Where shall we begin?</h1>
      <div className="mt-8 max-w-2xl"><SearchBox large label="Search for a place" onPick={(p) => navigate(pickUrl(p))} /></div>
      <nav aria-label="Options" className="mt-12"><ul className="grid gap-4 lg:grid-cols-2">
        <li><Link to="/accessibility-map" className={`${big} start-map h-full bg-white text-black`}><MapIcon className="size-12" strokeWidth={1.5} aria-hidden /><span className="relative self-start bg-white pr-3"><span className="block text-3xl font-extrabold sm:text-4xl">Accessibility map</span><span className="mt-1 block text-lg">Real places near you, with walking directions</span></span><Arrow /></Link></li>
        <li><Link to="/ultron" className={`${big} h-full bg-black text-white`}><AudioLines className="size-12" strokeWidth={1.5} aria-hidden /><span><span className="block text-3xl font-extrabold tracking-[0.08em] sm:text-4xl">ULTRON</span><span className="mt-1 block text-lg">Ask out loud and hear the answer</span></span><Arrow /></Link></li>
      </ul><ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{options.map(([to, title, text, Icon]) => <li key={title}><Link to={to} className="group flex h-full min-h-40 flex-col justify-between gap-5 rounded-3xl border-2 border-black bg-white p-5 text-black transition-colors hover:bg-black hover:text-white"><Icon className="size-8" strokeWidth={1.6} aria-hidden /><span><span className="block text-xl font-extrabold">{title}</span><span className="block">{text}</span></span></Link></li>)}</ul></nav>
    </div>
  );
}
const Arrow = () => <ArrowUpRight className="absolute top-6 right-6 size-8 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1 sm:top-8 sm:right-8" aria-hidden />;
