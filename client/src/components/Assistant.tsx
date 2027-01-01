import { AnimatePresence, motion } from 'framer-motion';
import { AudioLines, Mic, SendHorizontal, Settings2, Square, X } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api, useConfig } from '../lib/api.ts';
import { locate } from '../lib/format.ts';
import { useSession } from '../lib/session.tsx';
import type { Place } from '../lib/types.ts';
import { canListen, canSpeak, useVoice } from '../lib/voice.ts';
import { MarkerTag } from './place.tsx';
import { Notice, Switch, useToast } from './ui.tsx';

interface Message { role: 'user' | 'assistant'; content: string; places?: Place[]; mode?: 'model' | 'rules' }
interface Reply { reply: string; mode: 'model' | 'rules'; places: Place[]; actions: any[] }
const EXAMPLES = ['Find a café with step-free access', 'Show hospitals with an accessible washroom', 'Open the map', 'Turn on high contrast'];

/** One conversation for the whole visit. The ULTRON page and the small panel are two views of it. */
type Talk = ReturnType<typeof useTalk>;
const TalkCtx = createContext<Talk>(null!);
export const useAssistant = () => useContext(TalkCtx);
export const AssistantProvider = ({ children }: { children: ReactNode }) => <TalkCtx.Provider value={useTalk()}>{children}</TalkCtx.Provider>;

function useTalk() {
  const [open, setOpen] = useState(false), [messages, setMessages] = useState<Message[]>([]), [busy, setBusy] = useState(false), [aloud, setAloud] = useState(false);
  const near = useRef<{ lat: number; lng: number }>(undefined), spoken = useRef(false);
  const navigate = useNavigate(), here = useLocation(), toast = useToast(), { setDisplay, toggleSaved } = useSession();

  const run = async (actions: any[]) => {
    for (const a of actions) {
      if (a.type === 'navigate') navigate(a.to);
      else if (a.type === 'open_place') navigate(`/explore/${a.id}`);
      else if (a.type === 'directions') navigate(`/accessibility-map?place=${a.id}&directions=1`);
      else if (a.type === 'start_report') navigate(`/explore/${a.locationId}?report=1`, { state: { report: { category: a.category, description: a.description } } });
      else if (a.type === 'display') setDisplay(a.settings);
      else if (a.type === 'save_place') await toggleSaved(a.id, true).then(() => toast('Place saved.')).catch(() => toast('The place could not be saved.', 'error'));
    }
  };
  const send = async (message: string, byVoice = false) => {
    if (!message.trim() || busy) return;
    spoken.current = byVoice;
    setOpen(true); setBusy(true);
    const past = messages;
    setMessages([...past, { role: 'user', content: message }]);
    try {
      if (/\b(near me|nearby|nearest|closest|around me|close by)\b/i.test(message) && !near.current) near.current = await locate().catch(() => undefined);
      const r = await api<Reply>('/ai/assistant', { body: {
        message, near: near.current, history: past.slice(-10).map(({ role, content }) => ({ role, content: content.slice(0, 4000) })),
        shown: past.findLast((m) => m.places?.length)?.places?.map((p) => p.id) ?? [], locationId: here.pathname.match(/^\/explore\/([a-f\d]{24})/)?.[1] ?? new URLSearchParams(here.search).get('place') ?? undefined,
      } });
      setMessages((m) => [...m, { role: 'assistant', content: r.reply, places: r.places, mode: r.mode }]);
      setBusy(false);
      await run(r.actions);
      if (byVoice || aloud) voice.speak(r.reply); else voice.resume();
    } catch (e) {
      const content = (e as Error).message;
      setMessages((m) => [...m, { role: 'assistant', content }]);
      setBusy(false);
      if (byVoice || aloud) voice.speak(content); else voice.resume();
    }
  };
  const voice = useVoice((t) => void send(t, true));
  const status = busy ? 'Looking that up' : { off: '', listening: 'Listening', waiting: 'Waiting for "Hey Ultron"', speaking: 'Speaking' }[voice.state];
  return { open, setOpen, messages, busy, aloud, setAloud, send, voice, status };
}

export function VoiceSettings() {
  const { voice, aloud, setAloud } = useAssistant();
  return <>
    <Switch label="Hands-free" hint={canListen ? 'Keeps the microphone on and answers when you say "Hey Ultron". Works while this tab is open.' : 'This browser does not support speech recognition. Chrome, Edge and Safari do.'} disabled={!canListen} checked={voice.handsFree} onChange={voice.toggleHandsFree} />
    <Switch label="Read every reply aloud" hint="Replies to spoken questions are always read aloud." disabled={!canSpeak} checked={aloud} onChange={setAloud} />
    <p className="pb-3 text-sm text-muted">Your browser turns speech into text, and some browsers send the audio to their own servers to do it. We receive only the text and do not keep it.</p></>;
}
/** The conversation. `dark` is the full black page. */
export function Conversation({ dark, empty }: { dark?: boolean; empty?: ReactNode }) {
  const { messages, busy, voice } = useAssistant(), log = useRef<HTMLDivElement>(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [messages, busy, voice.interim]);
  const mine = dark ? 'bg-white text-black' : 'bg-navy text-white', its = dark ? 'text-xl text-white sm:text-2xl' : 'rounded-2xl rounded-bl-sm bg-teal-soft px-4 py-2.5 text-navy';
  return (
    <div ref={log} role="log" aria-live="polite" tabIndex={0} aria-label="Conversation" className={`grid flex-1 content-start gap-4 overflow-y-auto p-4 ${dark ? '' : 'min-h-40'}`}>
      {!messages.length && !voice.interim && empty}
      {messages.map((m, i) => (
        <div key={i} className={m.role === 'user' ? `ml-10 justify-self-end rounded-2xl rounded-br-sm px-4 py-2.5 ${mine}` : `mr-4 ${its}`}>
          <span className="sr-only">{m.role === 'user' ? 'You said: ' : 'ULTRON: '}</span><p className="whitespace-pre-line">{m.content}</p>
          {m.places && m.places.length > 0 && <ul className="mt-3 grid gap-2 text-base">{m.places.slice(0, 5).map((p) => <li key={p.id} className="rounded-xl bg-white p-3"><Link className="link" to={`/explore/${p.id}`}>{p.name}</Link><div className="mt-1.5"><MarkerTag status={p.markerStatus} /></div></li>)}</ul>}
        </div>
      ))}
      {busy && <p className={dark ? 'text-[#cfcfcf]' : 'text-muted'}>Looking that up</p>}
      {voice.interim && <p className="ml-10 justify-self-end rounded-2xl border-2 border-dashed border-control px-4 py-2 italic">{voice.interim}</p>}
      {voice.error && <Notice tone="warn">{voice.error}</Notice>}
    </div>
  );
}
export function Composer({ focus }: { focus?: boolean }) {
  const { send, voice, busy } = useAssistant(), [text, setText] = useState(''), input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focus) input.current?.focus({ preventScroll: true }); }, [focus]);
  return (
    <form className="flex items-center gap-2 p-3" onSubmit={(e) => { e.preventDefault(); if (busy || !text.trim()) return; void send(text); setText(''); }}>
      <label htmlFor="ask" className="sr-only">Ask ULTRON</label>
      <input id="ask" ref={input} className="input flex-1" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="Type or talk" autoComplete="off" />
      {voice.state === 'speaking' ? <button type="button" className="btn btn-dark size-12 shrink-0 p-0" aria-label="Stop talking" onClick={voice.hush}><Square className="size-5" aria-hidden /></button>
        : canListen && <button type="button" aria-pressed={voice.state === 'listening'} aria-label={voice.state === 'listening' ? 'Stop listening' : 'Talk to ULTRON'} onClick={voice.state === 'listening' ? voice.cancel : voice.listen} className={`btn btn-dark size-12 shrink-0 p-0 ${voice.state === 'listening' ? 'listening-ring' : ''}`}>{voice.state === 'listening' ? <AudioLines className="size-5" aria-hidden /> : <Mic className="size-5" aria-hidden />}</button>}
      <button className="btn btn-outline size-12 shrink-0 p-0" aria-label="Send" disabled={!text.trim() || busy}><SendHorizontal className="size-5" aria-hidden /></button>
    </form>
  );
}
export const useMode = () => { const config = useConfig(); return !config ? '' : config.ai.assistant === 'model' ? `Powered by ${config.ai.model}` : 'Basic mode, no AI model connected'; };

/** The small panel on every other page. */
export function Assistant() {
  const { open, setOpen, send, voice, status } = useAssistant(), mode = useMode(), [settings, setSettings] = useState(false), opener = useRef<HTMLButtonElement>(null);
  const close = () => { voice.hush(); if (!voice.handsFree) voice.cancel(); setOpen(false); setTimeout(() => opener.current?.focus(), 0); };
  const face = <span className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-white"><AudioLines className="size-5" aria-hidden /></span>;
  return (
    <>
      {!open && <button ref={opener} onClick={() => setOpen(true)} className={`fixed right-4 bottom-4 z-[1100] flex min-h-14 items-center gap-2.5 rounded-full border-2 border-white bg-navy py-1.5 pr-5 pl-1.5 font-bold text-white shadow-lg transition-transform hover:scale-[1.03] ${voice.state === 'waiting' ? 'listening-ring' : ''}`}>{face}{voice.handsFree ? 'Say "Hey Ultron"' : 'Ask ULTRON'}</button>}
      <AnimatePresence>
        {open && (
          <motion.section role="dialog" aria-label="ULTRON assistant" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }} transition={{ duration: 0.2 }} onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
            className="fixed inset-x-2 bottom-2 z-[1100] flex max-h-[85dvh] flex-col overflow-hidden rounded-3xl border-2 border-navy bg-surface shadow-xl sm:left-auto sm:w-[26rem]">
            <header className="flex items-center gap-3 bg-navy p-3 text-white">{face}
              <div className="min-w-0 flex-1"><h2 className="text-lg text-white">ULTRON</h2><p role="status" className="min-h-5 text-sm">{status || mode}</p></div>
              <button className="grid size-11 place-items-center rounded-full hover:bg-white/15" aria-expanded={settings} aria-label="Voice settings" onClick={() => setSettings(!settings)}><Settings2 className="size-5" aria-hidden /></button>
              <button className="grid size-11 place-items-center rounded-full hover:bg-white/15" aria-label="Close assistant" onClick={close}><X className="size-5" aria-hidden /></button>
            </header>
            {settings && <div className="border-b border-line px-4 py-1"><VoiceSettings /></div>}
            <Conversation empty={<><p>Ask about places, facilities or barriers. I answer from recorded information and tell you when something is unknown.</p><div className="flex flex-wrap gap-2">{EXAMPLES.map((e) => <button key={e} onClick={() => void send(e)} className="btn btn-outline btn-sm text-left">{e}</button>)}</div></>} />
            <div className="border-t border-line"><Composer focus /></div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
