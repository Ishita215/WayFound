import { Accessibility, Bus, Ear, Eye, HandHelping, SquareParking, Toilet, Volume1, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { PageHeader } from '../../components/ui.tsx';
import { useTitle } from '../../lib/format.ts';

const TOPICS: [string, string, LucideIcon, string][] = [
  ['Wheelchair accessibility', 'features=wheelchair_entrance', Accessibility, 'Entrances recorded as usable with a wheelchair'], ['Visual accessibility', 'features=tactile_paths', Eye, 'Tactile pathways, braille and high-contrast signs'], ['Hearing accessibility', 'features=hearing_loop', Ear, 'Hearing loops, visual alerts and sign language'], ['Mobility assistance', 'features=staff_assistance', HandHelping, 'Staff who can help when you arrive'],
  ['Accessible washrooms', 'features=accessible_washroom', Toilet, 'Washrooms recorded as accessible'], ['Public transportation', 'category=transport', Bus, 'Stations and stops'], ['Parking', 'features=accessible_parking', SquareParking, 'Marked accessible parking spaces'], ['Sensory-friendly spaces', 'features=sensory_friendly', Volume1, 'Calmer places with less noise'],
];

export default function Topics() {
  useTitle('Find by need');
  return <div className="wrap py-12"><PageHeader title="Find by need">Choose what matters to you, and see the places where it is recorded.</PageHeader><ul className="grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">{TOPICS.map(([title, query, Icon, text]) => <li key={title} className="group relative bg-surface p-6 transition-colors hover:bg-navy"><Icon className="size-9 text-teal-ink transition-colors group-hover:text-teal" strokeWidth={1.6} aria-hidden /><h2 className="mt-8 text-xl group-hover:text-white"><Link to={`/explore?${query}`} className="after:absolute after:inset-0">{title}</Link></h2><p className="mt-1 text-muted group-hover:text-white">{text}</p></li>)}</ul></div>;
}
