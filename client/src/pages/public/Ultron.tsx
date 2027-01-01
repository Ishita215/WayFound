import { LayoutGrid, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Composer, Conversation, VoiceSettings, useAssistant, useMode } from '../../components/Assistant.tsx';
import { FrontNav } from '../../components/FrontNav.tsx';
import { Orb } from '../../components/Orb.tsx';
import { useTitle } from '../../lib/format.ts';
import { useSession } from '../../lib/session.tsx';
import { canListen } from '../../lib/voice.ts';

const EXAMPLES = ['Find a café with step-free access', 'Show hospitals with an accessible washroom', 'Open the map', 'Turn on high contrast'];
/** ULTRON takes the whole screen. Press the orb and speak. */
export default function Ultron() {
  useTitle('ULTRON');
  const { voice, busy, messages, send, status, setOpen } = useAssistant(), mode = useMode(), { user } = useSession(), [settings, setSettings] = useState(false);
  const listening = voice.state === 'listening', speaking = voice.state === 'speaking', talking = messages.length > 0 || Boolean(voice.interim);
  // The small panel carries the conversation on when a request opens another page, and stays shut otherwise.
  useEffect(() => { setOpen(false); }, [setOpen]);
  const press = () => { if (speaking) voice.hush(); else if (listening) voice.cancel(); else if (canListen) voice.listen(); else document.getElementById('ask')?.focus(); };
  return (
    <div className="ultron flex h-dvh flex-col overflow-y-auto bg-black pt-16 text-white">
      <FrontNav dark><Link to="/start" aria-label="All options" className="inline-flex min-h-11 items-center gap-2 px-3 text-sm uppercase hover:underline"><LayoutGrid className="size-4" aria-hidden /><span className="max-sm:hidden">All options</span></Link></FrontNav>
      <div className={`mx-auto flex w-full max-w-3xl shrink-0 flex-col items-center px-4 text-center ${talking ? '' : 'flex-1 justify-center'}`}>
        <button onClick={press} aria-label={speaking ? 'Stop ULTRON talking' : listening ? 'Stop the microphone' : canListen ? 'Press and speak' : 'Type a question'} className={`rounded-full transition-[width] duration-300 ${talking ? 'w-36 sm:w-44' : 'w-56 sm:w-80'}`}><Orb state={busy ? 'thinking' : voice.state} /></button>
        <h1 className={`font-extrabold tracking-[0.3em] text-white ${talking ? 'sr-only' : 'pl-[0.3em] text-3xl sm:text-4xl'}`}>ULTRON</h1>
        {!talking && <p className="mt-3 text-xl sm:text-2xl">Hello{user ? `, ${user.name.split(' ')[0]}` : ''}. Where would you like to go?</p>}
        <p role="status" className="mt-2 min-h-7 text-[#cfcfcf]">{status || (canListen ? 'Press the circle and speak' : 'This browser cannot listen, so type below')}</p>
      </div>
      {talking || voice.error ? <div className="mx-auto flex min-h-56 w-full max-w-3xl flex-1 flex-col"><Conversation dark /></div>
        : <ul aria-label="Things to ask" className="mx-auto mb-3 flex max-w-3xl flex-wrap justify-center gap-2 px-4">{EXAMPLES.map((e) => <li key={e}><button onClick={() => void send(e)} className="min-h-10 rounded-full border border-[#8a8a8a] px-4 py-1.5 text-left hover:bg-white hover:text-black">{e}</button></li>)}</ul>}
      <div className="mx-auto w-full max-w-3xl shrink-0 px-2 pb-3">
        {settings && <div className="mb-2 rounded-2xl bg-white px-4 py-1 text-black"><VoiceSettings /></div>}
        <Composer />
        <div className="flex items-center justify-between gap-3 px-3 text-sm text-[#cfcfcf]"><p>{mode}</p><button aria-expanded={settings} onClick={() => setSettings(!settings)} className="inline-flex min-h-10 items-center gap-2 font-bold text-white hover:underline"><Settings2 className="size-4" aria-hidden />Voice settings</button></div>
      </div>
    </div>
  );
}
