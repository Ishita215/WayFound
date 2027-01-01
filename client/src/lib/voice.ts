import { useCallback, useEffect, useRef, useState } from 'react';

const SR: any = typeof window === 'undefined' ? null : (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
export const canListen = Boolean(SR);
export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
// Speech services often mishear the name, so near misses count too.
const WAKE = /\b(?:hey|hi|okay|ok|hello)[, ]+(?:ul ?tron|ultra ?n?|al ?tron|all tron|ultrom|oltron)\b[,.!?]?\s*(.*)$/i;
/** Exported for tests: returns the words after the wake phrase, or null when it was not said. */
export const afterWake = (text: string) => { const m = text.match(WAKE); return m ? m[1].trim() : null; };

export type VoiceState = 'off' | 'listening' | 'waiting' | 'speaking';

/**
 * Browser speech in and out. `listen` hears one request. `handsFree` keeps the microphone open and acts only on
 * what follows "Hey Ultron". The microphone pauses while the assistant talks, so it never answers itself.
 */
export function useVoice(onCommand: (text: string) => void) {
  const [state, setState] = useState<VoiceState>('off'), [handsFree, setHandsFree] = useState(false), [interim, setInterim] = useState(''), [error, setError] = useState<string>();
  const rec = useRef<any>(null), mode = useRef<'off' | 'once' | 'wake' | 'awake'>('off'), wantHandsFree = useRef(false), paused = useRef(false), command = useRef(onCommand), fails = useRef(0);
  command.current = onCommand;

  const stopRec = () => { const r = rec.current; rec.current = null; if (r) { r.onend = r.onresult = r.onerror = null; try { r.abort(); } catch { /* It had already stopped. */ } } setInterim(''); };

  const start = useCallback((next: 'once' | 'wake' | 'awake') => {
    if (!SR) return;
    stopRec();
    mode.current = next;
    const r = new SR();
    rec.current = r;
    r.lang = navigator.language.startsWith('en') ? navigator.language : 'en-US';
    r.interimResults = true;
    r.continuous = next !== 'once';
    r.onresult = (e: any) => {
      fails.current = 0;
      const last = e.results[e.results.length - 1], text: string = last[0].transcript.trim();
      const said = mode.current === 'wake' ? afterWake(text) : text;
      if (said === null) return;
      setInterim(said);
      if (mode.current === 'wake') setState('listening');
      if (!last.isFinal) return;
      if (mode.current === 'wake' && !said) { mode.current = 'awake'; setInterim('Yes?'); return; }
      setInterim('');
      const again = wantHandsFree.current;
      stopRec();
      mode.current = 'off';
      setState('off');
      command.current(said);
      if (again) mode.current = 'wake';
    };
    r.onerror = (e: any) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      setError(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Microphone access is blocked. Allow it in your browser settings, or type instead.'
        : e.error === 'audio-capture' ? 'No microphone was found. You can type instead.' : 'Your browser could not turn speech into text. You can type instead.');
      wantHandsFree.current = false; setHandsFree(false); mode.current = 'off';
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      setInterim('');
      if (wantHandsFree.current && !paused.current && fails.current++ < 60) setTimeout(() => { if (wantHandsFree.current && !paused.current && !rec.current) start('wake'); }, 250);
      else setState('off');
    };
    try { r.start(); setError(undefined); setState(next === 'wake' ? 'waiting' : 'listening'); } catch { setState('off'); }
  }, []);

  const resume = useCallback(() => { paused.current = false; if (wantHandsFree.current) start('wake'); else setState('off'); }, [start]);

  const speak = useCallback((text: string) => {
    if (!canSpeak || !text) return resume();
    paused.current = true;
    stopRec();
    speechSynthesis.cancel();
    // Short pieces, because some browsers cut long speech off.
    const parts = text.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]*\s*/g) ?? [text];
    setState('speaking');
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p.trim());
      u.lang = navigator.language.startsWith('en') ? navigator.language : 'en-US';
      if (i === parts.length - 1) { u.onend = resume; u.onerror = resume; }
      speechSynthesis.speak(u);
    });
  }, [resume]);

  const hush = useCallback(() => { if (canSpeak) speechSynthesis.cancel(); resume(); }, [resume]);
  const listen = useCallback(() => { if (canSpeak) speechSynthesis.cancel(); paused.current = false; start('once'); }, [start]);
  const cancel = useCallback(() => { stopRec(); mode.current = 'off'; resume(); }, [resume]);
  const toggleHandsFree = useCallback((on: boolean) => { wantHandsFree.current = on; fails.current = 0; setHandsFree(on); if (on) start('wake'); else { stopRec(); setState('off'); } }, [start]);

  useEffect(() => () => { wantHandsFree.current = false; stopRec(); if (canSpeak) speechSynthesis.cancel(); }, []);
  return { state, handsFree, interim, error, listen, cancel, speak, hush, resume, toggleHandsFree };
}
