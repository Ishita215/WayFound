import { ArrowRight, AudioLines, Pause, Play } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { FrontNav } from '../../components/FrontNav.tsx';
import { StoryBook } from '../../components/StoryBook.tsx';
import { StoryCanvas } from '../../components/StoryCanvas.tsx';
import { useTitle } from '../../lib/format.ts';

const Line = () => <><b>You</b> matter <b><i>to us,</i></b> <span>today</span> and <span><i>always.</i></span></>;
/** Each part holds still for one screen while the character turns, as in the original. */
const Part = ({ children }: { children: React.ReactNode }) => <section className="h-[200vh]"><div className="front-part sticky top-0 h-screen">{children}</div></section>;

/** The original front page: same character, type, colours and movement. The words, their boxes, the buttons and the book of true stories are new. */
export default function Home() {
  useTitle('EVERYONE');
  const story = useRef<HTMLDivElement>(null), [paused, setPaused] = useState(false);
  return (
    <div className="front bg-[#f1f1f1] text-black">
      <FrontNav />
      <div ref={story} className="relative">
        <section className="relative h-screen overflow-hidden">
          <div className={`front-loop ${paused ? 'paused' : ''}`}><h1><Line /></h1><p aria-hidden><Line /></p><p aria-hidden><Line /></p></div>
          <div className="front-intro front-box">
            <p>You were never asking for too much. The world was just not ready for you yet. We are here to change that, with you.</p>
            <p className="mt-3 flex items-center gap-3 font-medium">...Scroll to read
              <button onClick={() => setPaused(!paused)} className="front-pause relative z-20 grid size-8 place-items-center rounded-full border border-black bg-[#f1f1f1]" aria-label={paused ? 'Play the moving text' : 'Pause the moving text'}>{paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}</button></p>
          </div>
        </section>
        <Part>
          <div className="front-left front-box"><p>Everyone / To you</p><h2>You are seen<br />You are heard<br />You belong</h2></div>
          <div className="front-right front-box"><h2>Meet your friends<br />Say yes again<br />Take your time</h2><p>..We will help you find the way in</p></div>
        </Part>
        <Part>
          <div className="front-left front-box"><p>Everyone / We understand</p><h2>Never<br />a burden<br />Never alone</h2></div>
          <div className="front-right front-box"><p>The calls before you go. The worry at the door. The days it felt easier to stay home. You should not have to carry that alone, so people here share what they find. When nobody knows, we tell you honestly.</p></div>
        </Part>
        <Part>
          <div className="front-right front-last front-box"><p>Everyone / Our promise</p><h2>This world<br />is yours<br />too</h2><p>..Access is a right, not a privilege</p></div>
        </Part>
        <div className="pointer-events-none absolute inset-0 z-[9]"><div className="sticky top-0 h-screen"><StoryCanvas section={story} /></div></div>
      </div>
      <StoryBook />
      <div className="fixed inset-x-0 bottom-0 z-[98] flex flex-wrap justify-center gap-2 p-4 sm:gap-3 sm:pb-7">
        <Link to="/start" className="inline-flex min-h-14 items-center gap-3 rounded-full border-2 border-black bg-black px-6 text-base text-white uppercase transition-colors hover:bg-white hover:text-black sm:px-8 sm:text-lg">Let's begin our search<ArrowRight className="size-5" aria-hidden /></Link>
        <Link to="/ultron" aria-label="ULTRON, talk to our AI" className="inline-flex min-h-14 items-center gap-3 rounded-full border-2 border-black bg-white px-6 text-base font-bold tracking-[0.14em] text-black transition-colors hover:bg-black hover:text-white sm:px-8 sm:text-lg"><AudioLines className="size-5" aria-hidden />ULTRON</Link>
      </div>
    </div>
  );
}
