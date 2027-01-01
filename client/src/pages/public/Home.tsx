import { ArrowRight, AudioLines, Pause, Play } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { FrontNav } from '../../components/FrontNav.tsx';
import { StoryCanvas } from '../../components/StoryCanvas.tsx';
import { useTitle } from '../../lib/format.ts';

const Line = () => <><b>Every</b>one deserves a <b><i>real</i></b> <span>welcome</span> in every <span><i>place.</i></span></>;
/** Each part holds still for one screen while the character turns, as in the original. */
const Part = ({ children }: { children: React.ReactNode }) => <section className="h-[200vh]"><div className="sticky top-0 h-screen">{children}</div></section>;

/** The original front page: same character, type, colours and movement. Only the words and the buttons are new. */
export default function Home() {
  useTitle('EVERYONE');
  const story = useRef<HTMLDivElement>(null), [paused, setPaused] = useState(false);
  return (
    <div className="front bg-[#f1f1f1] text-black">
      <FrontNav />
      <div ref={story} className="relative">
        <section className="relative h-screen overflow-hidden">
          <div className={`front-loop ${paused ? 'paused' : ''}`}><h1><Line /></h1><p aria-hidden><Line /></p><p aria-hidden><Line /></p></div>
          <div className="front-intro">
            <p className="text-[#5f5f5f]">Everyone tells you what is known about getting into a place, moving around it and using it, before you leave home.</p>
            <p className="mt-3 flex items-center gap-3 font-medium">...Scroll to read
              <button onClick={() => setPaused(!paused)} className="front-pause relative z-20 grid size-8 place-items-center rounded-full border border-black bg-[#f1f1f1]" aria-label={paused ? 'Play the moving text' : 'Pause the moving text'}>{paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}</button></p>
          </div>
        </section>
        <Part>
          <div className="front-left"><p>Everyone / Why we exist</p><h2>Go out<br />Meet friends<br />Miss nothing</h2></div>
          <div className="front-right"><h2>Know the way in<br />Find the lift<br />Trust the answer</h2><p>..Because nobody should have to guess</p></div>
        </Part>
        <Part>
          <div className="front-left"><p>Everyone / How it works</p><h2>Look<br />before<br />you go</h2></div>
          <div className="front-right"><p>Search for a place and see its entrances, lifts, washrooms and barriers. People report what they find, and reviewers check it. When nobody knows, we say so.</p></div>
        </Part>
        <Part>
          <div className="front-right front-last"><p>Everyone / Our promise</p><h2>Access is<br />a right<br />not a<br />privilege</h2></div>
        </Part>
        <div className="pointer-events-none absolute inset-0 z-[9]"><div className="sticky top-0 h-screen"><StoryCanvas section={story} /></div></div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-[98] flex flex-wrap justify-center gap-2 p-4 sm:gap-3 sm:pb-7">
        <Link to="/start" className="inline-flex min-h-14 items-center gap-3 rounded-full border-2 border-black bg-black px-6 text-base text-white uppercase transition-colors hover:bg-white hover:text-black sm:px-8 sm:text-lg">Let's begin our search<ArrowRight className="size-5" aria-hidden /></Link>
        <Link to="/ultron" aria-label="ULTRON, talk to our AI" className="inline-flex min-h-14 items-center gap-3 rounded-full border-2 border-black bg-white px-6 text-base font-bold tracking-[0.14em] text-black transition-colors hover:bg-black hover:text-white sm:px-8 sm:text-lg"><AudioLines className="size-5" aria-hidden />ULTRON</Link>
      </div>
    </div>
  );
}
