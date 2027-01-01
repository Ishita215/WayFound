import { CATEGORIES, type CategoryKey } from '../../../shared/taxonomy.ts';
import { findArea, type GeoHit } from './geo.ts';
import { searchPlaces } from './places.ts';

const WORDS: [CategoryKey, string][] = [
  ['restaurant', 'restaurants?|food|eat|places to eat|dining'], ['cafe', 'caf[eé]s?|coffee( shops?)?'], ['hospital', 'hospitals?|clinics?|doctors?|dentists?'],
  ['transport', 'stations?|metro( stations?)?|railway stations?|bus (stand|station)s?|public transport'], ['shopping', 'shops?|shopping|stores?|malls?|markets?|supermarkets?'],
  ['park', 'parks?|gardens?'], ['education', 'schools?|colleges?|universit(y|ies)|librar(y|ies)|education'], ['hotel', 'hotels?|places to stay'],
  ['culture', 'museums?|cinemas?|theat(re|er)s?|galler(y|ies)|attractions?|tourist places|places to visit|culture'], ['public_service', 'banks?|pharmac(y|ies)|chemists?|post offices?|police( stations?)?|public services?'],
];
const FILLER = /\b(all|the|any|some|best|good|show|find|me|places?|things to do|wheelchair|accessible|friendly|with|for)\b/gi;
const tidy = (s: string) => s.replace(/[,\s]+/g, ' ').trim();
const categoryOf = (s: string) => WORDS.find(([, rx]) => new RegExp(`^(${rx})$`, 'i').test(s))?.[0] ?? CATEGORIES.find((c) => [c.label, c.plural].some((l) => l.toLowerCase() === s.toLowerCase()))?.key ?? null;

export interface Understood { text: string; category: CategoryKey | null; area: GeoHit | null }

/** Works out what someone typed: "Pune", "cafes in Jaipur", "hospitals bandra" or just a name. */
export async function understand(q: string): Promise<Understood> {
  const what = (s: string): Pick<Understood, 'text' | 'category'> => {
    const bare = tidy(s.replace(FILLER, ' ')), category = categoryOf(tidy(s)) ?? categoryOf(bare);
    return category ? { text: '', category } : { text: bare && tidy(s), category: null };
  };
  const split = /^(.*?)\b(?:in|near|at|around|within|inside)\s+(.+)$/i.exec(q);
  if (split) {
    const area = /^me$/i.test(split[2].trim()) ? null : await findArea(split[2]);
    if (area) return { ...what(split[1]), area };
    if (/^me$/i.test(split[2].trim())) return { ...what(split[1]), area: null };
  }
  const plain = what(q);
  if (plain.category) return { ...plain, area: null };
  const whole = await findArea(q);
  if (whole) return { text: '', category: null, area: whole };

  const words = tidy(q).split(' ');
  for (let n = 1; n < words.length && n <= 3; n++) {
    const category = categoryOf(words.slice(0, n).join(' ')), area = category && await findArea(words.slice(n).join(' '));
    if (area) return { text: '', category, area };
  }
  // "McDonald's Jaipur": only guess that the end is a city when no place has a matching name.
  if (words.length > 1 && !(await searchPlaces({ q, limit: 1 })).total) {
    for (const n of words.length > 2 ? [2, 1] : [1]) {
      const end = words.slice(-n).join(' '), area = await findArea(end);
      if (area && area.importance >= 0.4 && area.name.toLowerCase() === end.toLowerCase()) return { ...what(words.slice(0, -n).join(' ')), area };
    }
  }
  return { text: q, category: null, area: null };
}
