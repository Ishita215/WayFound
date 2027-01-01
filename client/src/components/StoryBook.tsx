import { useReducedMotion, useScroll, useSpring } from 'framer-motion';
import { ArrowLeft, ArrowRight, ExternalLink } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useSession } from '../lib/session.tsx';

interface Story { year: string; date: string; place: string; who: string; title: string; text: string; after: string; sources: [string, string][]; art: string[] }

/** Reported events only. Every date and outcome was checked against the linked source in January 2027. Please do the same before adding one. */
const REPORTED: Story[] = [
  {
    year: '1990', date: '12 March 1990', place: 'Washington, D.C., USA', who: 'Jennifer Keelan-Chaffins', title: 'Eight years old, and the steps of the Capitol',
    text: 'More than 1,000 people marched to the US Capitol to ask for a disability rights law. About 60 of them left their wheelchairs and crutches and crawled up its steps. The youngest was eight.',
    after: 'The Americans with Disabilities Act was signed on 26 July 1990.', sources: [['History.com', 'https://www.history.com/articles/americans-with-disabilities-act-1990-capitol-crawl']],
    art: ['M10 105H35V88H60V71H85V54H110V37H150', 'M98 30a6 6 0 1 0 .1 0', 'M94 42L76 50L64 64M84 47L92 53'],
  },
  {
    year: '2012', date: '19 February 2012', place: 'Kolkata, India', who: 'Jeeja Ghosh', title: 'Asked to leave the plane',
    text: 'Jeeja Ghosh, who has cerebral palsy, was on her way to a conference in Goa. She was already on board when she was taken off the flight, because the pilot felt she was not fit to fly alone. She had flown alone before.',
    after: 'On 12 May 2016 the Supreme Court ordered the airline to pay her ₹10 lakh.', sources: [['Scroll.in', 'https://scroll.in/latest/808038/scroll_in'], ['The National', 'https://thenationalnews.com/world/indias-spicejet-to-compensate-disabled-flyer-dh55000-1.205076']],
    art: ['M12 78L148 40', 'M52 66L30 30L42 27L80 58M92 55L104 92L114 88L112 50', 'M18 76L8 60L16 58L30 72M10 108H150'],
  },
  {
    year: '2017', date: '10 to 11 June 2017', place: 'Nagpur to Delhi, India', who: 'Suvarna Raj', title: 'A night on the train floor',
    text: 'Suvarna Raj is a para-athlete and uses a wheelchair. She asked for a lower berth and was given an upper one. She asked again on board. Nobody swapped, so she slept on the floor of the train.',
    after: 'The Railway Minister ordered an inquiry on 11 June 2017.', sources: [['The Quint', 'https://www.thequint.com/india/2017/06/12/para-athlete-suvarna-raj-forced-to-sleep-on-floor-suresh-prabhu-railway'], ['Asia Times', 'https://asiatimes.com/2017/06/wheelchair-athlete-forced-sleep-floor-train/']],
    art: ['M25 15V105M135 15V105M25 38H135M25 72H135', 'M25 30H48V38M25 64H48V72', 'M40 99a5 5 0 1 0 .1 0M50 104H118M10 110H150'],
  },
  {
    year: '2021', date: '11 February 2021', place: 'New Delhi, India', who: 'Vikash Kumar', title: 'The disability nobody could see',
    text: 'Vikash Kumar is a medical graduate with writer’s cramp, which makes writing by hand very hard. He asked for someone to write his civil services exam for him. He was refused, because his condition was not on the list.',
    after: 'The Supreme Court ruled that he was entitled to a scribe, and that this is a right and not a favour.', sources: [['The Tribune', 'https://www.tribuneindia.com/news/nation/sc-allows-scribe-for-candidates-suffering-from-writers-cramp-210968']],
    art: ['M35 12H105V108H35Z', 'M48 32H92M48 48H92M48 64C54 58 58 70 64 64S74 58 78 64', 'M84 82L128 28L138 36L94 90L82 94Z'],
  },
  {
    year: '2023', date: '16 October 2023', place: 'Mumbai, India', who: 'Virali Modi', title: 'Carried up the stairs to her own wedding',
    text: 'Virali Modi uses a wheelchair. The marriage office was on the second floor and had no lift. She said the officials would not come down for the signatures, so she was carried up two flights of stairs to get married.',
    after: 'The officer was suspended on 25 October 2023.', sources: [['National Herald', 'https://www.nationalheraldindia.com/national/officer-suspended-after-disabled-woman-forced-to-go-up-to-his-2nd-floor-office-for-marriage-registration']],
    art: ['M10 108H40V90H64V72H88V54H112V36H150', 'M34 62a15 15 0 1 0 .1 0M60 50a15 15 0 1 0 .1 0', 'M130 10V26M122 18H138'],
  },
  {
    year: '2025', date: '30 April 2025', place: 'New Delhi, India', who: 'Pragya Prasun', title: '“Please blink”',
    text: 'To prove who you are online, a bank may ask you to blink at the camera. Pragya Prasun and other acid attack survivors, whose faces and eyes were injured, could not do that. They went to court for a check they could pass.',
    after: 'The Supreme Court gave 20 directions to make these checks work for disabled people, including ways that need no blinking.', sources: [['SCC Online', 'https://www.scconline.com/blog/post/2025/05/01/directives-issued-to-ease-digital-kyc-for-acid-attack-victims-visually-impaired-sc-legal-news/']],
    art: ['M50 8H110V112H50Z', 'M60 56C68 44 92 44 100 56C92 68 68 68 60 56Z', 'M80 50a6 6 0 1 0 .1 0M72 102H88'],
  },
  {
    year: '2024', date: '8 November 2024', place: 'New Delhi, India', who: 'Rajive Raturi', title: 'Nineteen years of asking',
    text: 'In 2005 Rajive Raturi, who is visually impaired, asked the Supreme Court to make public places usable for disabled people. The answer that access rules must be binding, and not only advice, came in 2024.',
    after: 'The government was told to make binding access rules within three months.', sources: [['LiveLaw', 'https://livelaw.in/top-stories/supreme-court-directs-union-to-frame-mandatory-rules-under-rights-of-persons-with-disabilities-act-for-accessibility-of-public-spaces-274704']],
    art: ['M80 12V100M55 104H105M30 28H130', 'M30 28L14 66H46ZM130 28L114 66H146Z', 'M14 66C18 80 42 80 46 66M114 66C118 80 142 80 146 66'],
  },
];
const STORIES = REPORTED.sort((a, b) => Number(a.year) - Number(b.year));

const LAST = STORIES.length + 1;
const clamp = (x: number) => Math.min(1, Math.max(0, x)), ease = (x: number) => x * x * (3 - 2 * x);

/** Two halves of an open book. On a phone they are one page. Without movement, or when the words need more room, they are plain cards. */
const Page = ({ n, left, children, label }: { n: number; left: ReactNode; children: ReactNode; label: string }) => (
  <article className="bk-page" data-n={n} aria-label={label}>
    <div className="bk-half bk-l"><div className="bk-in">{left}</div><i className="bk-shade" aria-hidden /></div>
    <div className="bk-half bk-r"><div className="bk-in">{children}</div><i className="bk-shade" aria-hidden /></div>
  </article>
);

export function StoryBook() {
  const section = useRef<HTMLElement>(null), book = useRef<HTMLDivElement>(null), { display } = useSession();
  const calm = Boolean(useReducedMotion() || display.reducedMotion), [fits, setFits] = useState(true), [page, setPage] = useState(0), flat = calm || !fits;
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 170, damping: 32, mass: 0.35 });

  // Measures whether every page fits its sheet, and again whenever the window or the chosen text size changes.
  useEffect(() => { const again = () => setFits(true); addEventListener('resize', again); again(); return () => removeEventListener('resize', again); }, [display.textSize]);
  useLayoutEffect(() => {
    if (flat) return;
    const check = () => { if ([...book.current!.querySelectorAll('.bk-page, .bk-half')].some((h) => getComputedStyle(h).overflowY === 'hidden' && h.scrollHeight > h.clientHeight + 2)) setFits(false); };
    check();
    void document.fonts?.ready.then(() => book.current && check());
  });

  useEffect(() => {
    const pages = [...book.current!.querySelectorAll<HTMLElement>('.bk-page')];
    if (flat) { for (const p of pages) { p.removeAttribute('style'); p.dataset.on = 'true'; p.querySelectorAll<HTMLElement>('.bk-half, .bk-shade').forEach((h) => h.removeAttribute('style')); } return; }
    // Pages out of sight are only see-through, so that the keyboard and screen readers still reach every story.
    const place = (el: HTMLElement, angle: number, z: number, seen: boolean) => { el.style.transform = angle ? `perspective(2400px) rotateY(${angle}deg)` : 'none'; el.style.zIndex = String(z); el.style.opacity = seen ? '1' : '0'; (el.lastElementChild as HTMLElement).style.opacity = String(Math.min(0.2, Math.abs(Math.sin((angle * Math.PI) / 180)) * 0.2)); };
    const draw = () => {
      const x = clamp(smooth.get()) * LAST, at = Math.min(LAST - 1, Math.floor(x)), t = ease(clamp((x - at - 0.25) / 0.5)), now = t >= 0.5 ? at + 1 : at, single = innerWidth < 900;
      setPage(now);
      pages.forEach((p, n) => {
        const [l, r] = [...p.children] as HTMLElement[];
        p.dataset.on = String(n === now); p.style.pointerEvents = n === now ? 'auto' : 'none';
        if (single) {
          // One sheet at a time: it lifts from its right edge and turns away to the left.
          for (const h of [l, r]) { h.style.transform = 'none'; h.style.opacity = '1'; }
          const turn = n < at ? 1 : n === at ? t : 0;
          p.style.transform = turn ? `perspective(1500px) rotateY(${-110 * turn}deg)` : 'none'; p.style.zIndex = String(50 - n);
          p.style.opacity = n > at + 1 ? '0' : turn > 0.8 ? String((1 - turn) * 5) : '1';
          return;
        }
        p.style.transform = 'none'; p.style.zIndex = 'auto'; p.style.opacity = '1';
        // The right half of this page and the left half of the next are two sides of the same sheet.
        if (n === at) { place(r, -180 * t, t < 0.5 ? 60 : 5, t < 0.5); place(l, 0, 10, t < 1); }
        else if (n === at + 1) { place(l, 180 * (1 - t), 60, t >= 0.5); place(r, 0, 10, t > 0); }
        else { place(l, 0, 1, false); place(r, 0, 1, false); }
      });
    };
    draw();
    const off = smooth.on('change', draw); addEventListener('resize', draw);
    return () => { off(); removeEventListener('resize', draw); };
  }, [flat, smooth]);

  const go = (n: number) => { const s = section.current!; scrollTo({ top: s.getBoundingClientRect().top + scrollY + (n / LAST) * (s.offsetHeight - innerHeight), behavior: 'smooth' }); };
  const arrow = 'grid size-11 place-items-center rounded-full border-2 border-black bg-white hover:bg-black hover:text-white disabled:opacity-35';
  return (
    <section ref={section} aria-labelledby="stories" className={`bk ${flat ? 'bk-flat' : ''}`} style={flat ? undefined : { height: `${LAST * 85 + 100}vh` }}>
      <div className="bk-stage">
        <header className="bk-head"><h2 id="stories">This really happened</h2>
          {!flat && <div className="flex items-center gap-2"><button className={arrow} aria-label="Previous page" disabled={page === 0} onClick={() => go(page - 1)}><ArrowLeft className="size-5" aria-hidden /></button><span className="min-w-14 text-center tabular-nums">{page + 1} of {LAST + 1}</span><button className={arrow} aria-label="Next page" disabled={page === LAST} onClick={() => go(page + 1)}><ArrowRight className="size-5" aria-hidden /></button></div>}</header>
        <div ref={book} className="bk-book">
          <Page n={0} label="About these stories" left={<><p className="bk-year">True<br />stories</p></>}>
            <h3>Real people. Real dates.</h3><p>These are not made up. Each one was publicly reported, and each page links to where you can read more.</p><p>They were not asking for anything special. They wanted to fly, to study, to sleep, to marry, to open a bank account.</p>{!flat && <p className="bk-after">Keep scrolling to turn the page.</p>}
          </Page>
          {STORIES.map((s, i) => (
            <Page key={s.title} n={i + 1} label={`${s.who}, ${s.date}`} left={<><p className="bk-year">{s.year}</p><svg viewBox="0 0 160 120" aria-hidden>{s.art.map((d) => <path key={d} d={d} pathLength="1" />)}</svg><p className="bk-when"><b>{s.date}</b><br />{s.place}</p></>}>
              <p className="bk-who">{s.who}</p><h3>{s.title}</h3><p>{s.text}</p><p className="bk-after"><b>What happened next</b><br />{s.after}</p>
              <p>Read more: {s.sources.map(([name, url], k) => <span key={url}>{k > 0 && ', '}<a href={url} target="_blank" rel="noreferrer" onFocus={(e: FocusEvent<HTMLElement>) => { if (!flat && e.currentTarget.matches(':focus-visible')) go(i + 1); }}>{name}<ExternalLink className="ml-1 inline size-4" aria-hidden /><span className="sr-only"> (opens in a new tab)</span></a></span>)}</p>
            </Page>))}
          <Page n={LAST} label="Your story" left={<p className="bk-year">Your<br />story</p>}>
            <h3>The next page is yours</h3><p>If a door, a form or a flight of stairs has ever kept you out, you are not alone, and it was never your fault.</p><p>Tell people what you found. It may save someone else the same day.</p><p><Link className="bk-go" to="/community">Share your story<ArrowRight className="size-5" aria-hidden /></Link></p>
          </Page>
        </div>
      </div>
    </section>
  );
}
