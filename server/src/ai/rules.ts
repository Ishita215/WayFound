import { FEATURES, categoryLabel, featureLabel, type CategoryKey, type FeatureKey } from '../../../shared/taxonomy.ts';
import type { Card } from '../services/places.ts';
import { PAGES, findPlaces, loadPlace, type Context } from './tools.ts';

/** Understands common requests without a language model. Every answer still comes from the database. */

const CATEGORY_WORDS: [CategoryKey, RegExp][] = [
  ['cafe', /\b(cafes?|cafés?|coffee( shops?)?|tea)\b/], ['restaurant', /\b(restaurants?|food|eat|dinner|lunch|dining|dhaba)\b/],
  ['hospital', /\b(hospitals?|clinics?|doctors?|medical)\b/], ['transport', /\b(stations?|metro|trains?|bus(es)?|transport|transit|railway)\b/],
  ['shopping', /\b(shops?|shopping|malls?|stores?|supermarkets?|markets?)\b/], ['park', /\b(parks?|gardens?)\b/],
  ['education', /\b(schools?|colleges?|universit(y|ies)|librar(y|ies))\b/], ['hotel', /\b(hotels?|place to stay|accommodation)\b/],
  ['culture', /\b(museums?|cinemas?|theat(re|er)s?|galler(y|ies)|monuments?|attractions?)\b/], ['public_service', /\b(banks?|post offices?|pharmac(y|ies)|chemists?)\b/],
];
const FEATURE_WORDS: [FeatureKey, RegExp][] = [
  ['accessible_washroom', /\b(wash ?rooms?|toilets?|rest ?rooms?|bath ?rooms?|loos?)\b/], ['step_free_entrance', /\b(step[- ]?free|no steps|without steps|no stairs)\b/],
  ['accessible_parking', /\bparking\b/], ['elevator', /\b(elevators?|lifts?)\b/], ['ramp', /\bramps?\b/], ['wide_doorways', /\bwide (doors?|doorways?)\b/],
  ['braille_signage', /\bbraille\b/], ['tactile_paths', /\btactile\b/], ['audio_assistance', /\baudio\b/], ['hearing_loop', /\b(hearing|induction) loops?\b/],
  ['sign_language', /\bsign[- ]language\b/], ['service_animals', /\b(guide|service|assistance)[- ](dogs?|animals?)\b/], ['sensory_friendly', /\b(quiet|sensory|autism)\b/],
  ['wheelchair_entrance', /\bwheel ?chairs?\b/],
];
const PAGE_WORDS: [keyof typeof PAGES, RegExp][] = [
  ['map', /\bmap\b/], ['start', /\b(all|my|the) options\b/], ['my_reports', /\bmy reports\b/], ['saved_places', /\bsaved( places)?\b/], ['notifications', /\bnotifications?\b/], ['preferences', /\b(preferences|settings)\b/], ['profile', /\bprofile\b/],
  ['dashboard', /\bdashboard\b/], ['community', /\bcommunity\b/], ['businesses', /\bbusiness(es)?\b/], ['guide', /\bguide\b/], ['how_it_works', /\bhow it works\b/], ['about', /\babout\b/], ['contact', /\bcontact\b/],
  ['login', /\blog ?in\b/], ['register', /\b(sign ?up|register)\b/], ['explore', /\bexplore\b/], ['home', /\bhome( ?page)?\b/],
];
const NUMBER = ['first', 'second', 'third', 'fourth', 'fifth'];
const join = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function describe(c: Card, detail = false) {
  const has = c.features.filter((f: any) => f.status === 'available').map((f: any) => lower(featureLabel(f.key)));
  const lacks = c.features.filter((f: any) => f.status === 'not_available').map((f: any) => lower(featureLabel(f.key)));
  const bits: string[] = [];
  bits.push(has.length ? `Recorded as available: ${join(has)}.` : 'No facilities are recorded as available.');
  if (lacks.length) bits.push(`Not available: ${join(lacks)}.`);
  if (c.limitations.length) bits.push(`Limitations: ${c.limitations.map((l: any) => l.text.replace(/\.$/, '')).join('. ')}.`);
  if (c.openBarriers) bits.push(`${c.openBarriers} confirmed barrier${c.openBarriers > 1 ? 's are' : ' is'} still open.`);
  if (detail) {
    bits.push(c.verificationStatus === 'verified' && c.verifiedAt ? `A reviewer checked this on ${new Date(c.verifiedAt).toDateString()}.` : 'No reviewer has checked this yet, so please confirm before you travel.');
    bits.push(`${FEATURES.length - has.length - lacks.length} other facilities are unknown.`);
  }
  return bits.join(' ');
}

const mentioned = (words: [any, RegExp][], t: string) => words.filter(([, rx]) => rx.test(t)).map(([k]) => k);

async function findByName(ctx: Context, name: string) {
  const { searchPlaces } = await import('../services/places.ts');
  const r = await searchPlaces({ q: name.replace(/[?.!"]/g, '').trim(), limit: 1 });
  return r.items[0]?.id;
}

export async function answerWithRules(message: string, ctx: Context, shown: string[]): Promise<string> {
  const t = message.toLowerCase().replace(/[’']/g, "'").trim();
  const ordinal = NUMBER.findIndex((n) => new RegExp(`\\b(the )?${n}( one)?\\b`).test(t));
  const referred = ordinal >= 0 ? shown[ordinal] : /\b(this|that|it|here|there|location|place)\b/.test(t) ? ctx.locationId ?? shown[0] : undefined;

  /* Display settings */
  const off = /\b(off|disable|normal|default|reset|stop)\b/.test(t);
  if (/\bcontrast\b/.test(t)) { ctx.actions.push({ type: 'display', settings: { highContrast: !off } }); return `High contrast is ${off ? 'off' : 'on'}.`; }
  if (/\b(text|font|letters?)\b/.test(t) && /\b(big|bigger|large|larger|increase|small|smaller|decrease|size|normal|reset)\b/.test(t)) {
    const size = /\b(small|smaller|decrease|normal|default|reset)\b/.test(t) ? 'default' : /\b(largest|biggest|much|very)\b/.test(t) ? 'larger' : 'large';
    ctx.actions.push({ type: 'display', settings: { textSize: size } });
    return size === 'default' ? 'Text is back to its normal size.' : 'I made the text larger.';
  }
  if (/\b(motion|animations?)\b/.test(t)) { const reduce = /\b(reduce|stop|off|disable|less|no)\b/.test(t); ctx.actions.push({ type: 'display', settings: { reducedMotion: reduce } }); return reduce ? 'Animations are reduced.' : 'Animations are on.'; }

  /* Compare */
  if (/\bcompare\b/.test(t)) {
    let ids = shown.slice(0, 2);
    const names = message.match(/compare\s+(.+?)\s+(?:and|with|to|versus|vs\.?)\s+(.+)$/i);
    if (names && !/\b(first|second|two|these|them|locations|places)\b/i.test(names[0])) ids = (await Promise.all([findByName(ctx, names[1]), findByName(ctx, names[2])])).filter(Boolean) as string[];
    const places = (await Promise.all(ids.map((id) => loadPlace(ctx, id)))).filter(Boolean);
    if (places.length < 2) return 'Tell me the names of two places, for example: compare City Museum and Central Library.';
    return places.map((p) => `${p!.card.name}. ${describe(p!.card, true)}`).join('\n\n');
  }

  /* Reports, saving, directions */
  if (/\b(report|broken|blocked|not working|out of (order|service))\b/.test(t) && !/\bmy reports\b/.test(t)) {
    const category = /\b(lift|elevator)/.test(t) ? 'broken_elevator' : /\bramp/.test(t) ? 'missing_ramp' : /\b(toilet|washroom|restroom|bathroom)/.test(t) ? 'inaccessible_washroom' : /\bcrossing/.test(t) ? 'unsafe_crossing' : /\bsign/.test(t) ? 'missing_signage' : /\b(block|obstruct)/.test(t) ? 'blocked_pathway' : undefined;
    const named = message.match(/\b(?:at|in|near)\s+([A-Z].+)$/);
    const id = named ? await findByName(ctx, named[1]) : referred ?? ctx.locationId;
    if (!id || !(await loadPlace(ctx, id))) { ctx.actions.push({ type: 'navigate', to: PAGES.map }); return 'Choose the place on the map, then select Report an issue.'; }
    ctx.actions.push({ type: 'start_report', locationId: id, category, description: message });
    return 'I opened the report form and filled in what you said. Please check it, then submit it yourself.';
  }
  if (/\b(directions?|route|navigate|take me|how do i get)\b/.test(t)) {
    const named = message.match(/\bto\s+(.+)$/i)?.[1];
    const page = named && PAGE_WORDS.find(([, rx]) => rx.test(named.toLowerCase()));
    if (page) { ctx.actions.push({ type: 'navigate', to: PAGES[page[0]] }); return `Opening ${page[0].replace(/_/g, ' ')}.`; }
    const id = ordinal >= 0 || !named || /^(it|this|that|there|the)\b/i.test(named) ? referred ?? ctx.locationId ?? shown[0] : await findByName(ctx, named);
    const p = id ? await loadPlace(ctx, id) : null;
    if (!p) return 'Which place would you like directions to?';
    ctx.actions.push({ type: 'directions', id: p.card.id });
    return `Getting directions to ${p.card.name}.`;
  }
  if (/\b(save|bookmark|remember)\b/.test(t) && !/\bsaved\b/.test(t)) {
    const id = referred ?? ctx.locationId ?? shown[0];
    if (!id) return 'Tell me which place to save. Try searching first.';
    if (!ctx.user) { ctx.actions.push({ type: 'navigate', to: PAGES.login }); return 'Please log in to save places.'; }
    const p = await loadPlace(ctx, id);
    if (!p) return 'I could not find that place.';
    ctx.actions.push({ type: 'save_place', id });
    return `Saving ${p.card.name}.`;
  }

  const categories = mentioned(CATEGORY_WORDS, t) as CategoryKey[];
  const features = mentioned(FEATURE_WORDS, t) as FeatureKey[];
  const searching = /\b(find|show|search|look(ing)?|where|any|nearest|near|nearby|recommend|suggest|list|need|want)\b/.test(t);

  /* Page navigation */
  if (/\b(open|go to|go|show|take me|switch to)\b/.test(t) && !categories.length && !features.length) {
    if (ordinal >= 0 && referred) { ctx.actions.push({ type: 'open_place', id: referred }); return `Opening the ${NUMBER[ordinal]} result.`; }
    const page = PAGE_WORDS.find(([, rx]) => rx.test(t));
    if (page) { ctx.actions.push({ type: 'navigate', to: PAGES[page[0]] }); return `Opening ${page[0].replace(/_/g, ' ')}.`; }
  }

  /* Questions about one place */
  if (referred && !categories.length && !(searching && features.length)) {
    const p = await loadPlace(ctx, referred);
    if (p) {
      if (features.length) {
        return features.map((k) => {
          const f = p.card.features.find((x: any) => x.key === k);
          const label = featureLabel(k);
          return !f || f.status === 'unknown' ? `${label} at ${p.card.name}: nobody has recorded this, so I cannot say either way.` : `${label} at ${p.card.name}: recorded as ${f.status === 'available' ? 'available' : 'not available'}${f.note ? ` (${f.note})` : ''}.`;
        }).join(' ');
      }
      return `${p.card.name}. ${describe(p.card, true)}`;
    }
  }

  /* Search */
  if (categories.length || features.length || searching) {
    const wantsNear = /\b(near me|nearby|nearest|around me|close by|closest)\b/.test(t);
    if (wantsNear && !ctx.near) return 'I need your location to search nearby. Allow location access, or tell me a city, for example: cafés in New Delhi.';
    const area = message.match(/\b(?:in|near|around)\s+(?!me\b)([\p{L}][\p{L}\s,'-]+?)(?=\s+(?:with|that|which|having)\b|[?.!]|$)/iu)?.[1];
    if (/\b(accessible|limited mobility)\b/.test(t) && !features.length) features.push('wheelchair_entrance');
    const named = !categories.length && !features.length ? message.replace(/\b(please|find|show|me|search|for|where|is|the|a|look|looking|can|you)\b/gi, ' ').replace(/[?.!]/g, '').replace(area ? new RegExp(`\\b(in|near|around)\\s+${area.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i') : /$^/, '').trim() : undefined;
    const r = await findPlaces(ctx, { categories, features, area, query: named || undefined, near_user: !area });
    if ('error' in r && r.error) return r.error;
    const what = categories.length ? join(categories.map((c) => categoryLabel(c).toLowerCase())) : 'places';
    const place = r.area ? ` in ${r.area}` : ctx.near && !area ? ' near you' : '';
    const having = features.length ? ` with ${join(features.map((k) => lower(featureLabel(k))))}` : '';
    if (!r.results.length) return `I found no ${what}${place}${having} on record. That means nobody has recorded it, not that none exist. Try fewer facilities, or load places for that area on the map.`;
    return `I found ${r.total} ${r.total === 1 ? 'match' : 'matches'} for ${what}${place}${having}.${r.total > r.results.length ? ` Here are the first ${r.results.length}.` : ''}\n\n` + r.results.map((c, i) => `${i + 1}. ${c.name}. ${describe(c)}`).join('\n');
  }

  if (/\b(suitable|limited mobility)\b/.test(t)) return 'Open a place first, then ask me again, and I will tell you what is recorded about it.';
  if (/\b(hi|hello|hey|namaste)\b/.test(t) || /\b(help|what can you do)\b/.test(t)) {
    return 'I am Ultron. I can find places by what they offer, explain what is recorded about a place, compare two places, get directions, start a barrier report, and change contrast or text size. Try: find a café with an accessible washroom in New Delhi.';
  }
  return 'I did not understand that. Try: find a hospital with step-free access, or: open the map.';
}
