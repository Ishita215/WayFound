import { useReducedMotion } from 'framer-motion';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useSession } from '../lib/session.tsx';

/** Both hands reach out over the first 24 pictures. The skin hand has 12 more, in which the light falls on it. */
const REACH = 24, SKIN = 36, WIRE = 24, DOTS = 18, CHARGE = 1500;
const COLOURS = ['#ffffff', '#f1c27d', '#ff6b42', '#8d5524', '#ffffff', '#e0ac69', '#ff8f6b', '#c68642', '#ffdbac'];
type Phase = 'load' | 'ready' | 'charge' | 'light' | 'out' | 'done';
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const root = document.documentElement;

/** Draws one picture of a hand, or the nearest earlier one that has arrived. */
function paint(canvas: HTMLCanvasElement | null, images: HTMLImageElement[], i: number) {
  while (i > 0 && !images[i]?.naturalWidth) i--;
  const ctx = canvas?.getContext('2d'), im = images[i];
  if (!canvas || !ctx || !im?.naturalWidth || canvas.dataset.frame === String(i)) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(im, 0, 0, canvas.width, canvas.height); canvas.dataset.frame = String(i);
}

/**
 * The scene before the front page: two hands reach for each other while the site loads, and many dots gather into the ball
 * between them. Pressing the ball fills it with white light, and the light becomes the page.
 * It plays when the site is opened at the front page, not when someone returns there from another page.
 */
export function Opening() {
  const [phase, setPhase] = useState<Phase>(() => (root.classList.contains('has-opening') ? 'load' : 'done')), [percent, setPercent] = useState(0);
  const { display } = useSession(), calm = Boolean(useReducedMotion() || display.reducedMotion);
  const dialog = useRef<HTMLDialogElement>(null), skin = useRef<HTMLCanvasElement>(null), wire = useRef<HTMLCanvasElement>(null), images = useRef<{ skin: HTMLImageElement[]; wire: HTMLImageElement[] }>({ skin: [], wire: [] });
  const shown = phase !== 'done';
  // Starts as soon as the ball is pressed and carries on by itself, so nobody has to be able to hold a press.
  const open = () => setPhase((p) => (p === 'ready' ? 'charge' : p));
  const skip = () => setPhase((p) => (p === 'done' ? p : 'out'));

  useLayoutEffect(() => {
    if (!shown) { root.classList.remove('has-opening'); return; }
    // A real dialog keeps the page behind it out of reach of the keyboard and screen readers.
    if (!dialog.current!.open) { dialog.current!.showModal(); dialog.current!.focus(); }
  }, [shown]);

  useEffect(() => {
    if (!shown) return;
    let ready = 0, raf = 0;
    const began = performance.now(), least = calm ? 300 : 2400;
    const load = (kind: string, n: number) => Array.from({ length: n }, (_, i) => {
      const im = new Image();
      im.onload = im.onerror = () => { ready++; };
      im.src = `/hands/${kind}/${String(i).padStart(2, '0')}.webp`;
      return im;
    });
    images.current = { skin: load('skin', SKIN), wire: load('wire', WIRE) };
    const tick = (now: number) => {
      const t = now - began, p = Math.floor(100 * Math.min(smooth(t / least), t > 9000 ? 1 : ready / (SKIN + WIRE)));
      setPercent(p);
      const frame = calm ? REACH - 1 : Math.round((p / 100) * (REACH - 1));
      paint(skin.current, images.current.skin, frame); paint(wire.current, images.current.wire, frame);
      if (p < 100) raf = requestAnimationFrame(tick); else setPhase((x) => (x === 'load' ? 'ready' : x));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shown, calm]);

  useEffect(() => {
    if (phase === 'charge') {
      const began = performance.now();
      let raf = 0;
      const draw = (now: number) => {
        const k = calm ? 1 : Math.min(1, (now - began) / CHARGE);
        paint(skin.current, images.current.skin, REACH - 1 + Math.round(k * (SKIN - REACH)));
        if (k < 1) raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
      const next = setTimeout(() => setPhase((p) => (p === 'charge' ? 'light' : p)), CHARGE);
      return () => { cancelAnimationFrame(raf); clearTimeout(next); };
    }
    const after: Partial<Record<Phase, [Phase, number]>> = { light: ['out', calm ? 0 : 1000], out: ['done', calm ? 0 : 1200] }, step = after[phase];
    if (!step) return;
    const next = setTimeout(() => setPhase(step[0]), step[1]);
    return () => clearTimeout(next);
  }, [phase, calm]);

  if (!shown) return null;
  return (
    <dialog ref={dialog} className="opening" tabIndex={-1} data-phase={phase} style={{ '--p': percent / 100 } as CSSProperties} aria-label="Welcome to EVERYONE" onKeyDown={(e) => { if (e.target === dialog.current && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } }} onCancel={(e) => { e.preventDefault(); skip(); }} onClose={() => setPhase('done')}>
      <p className="sr-only" aria-live="polite">{phase === 'ready' ? 'Ready. Press the ball to come in.' : ''}</p>
      <div className="op-scene">
        <div className="op-side op-left" aria-hidden><canvas ref={wire} width={1040} height={780} /></div>
        <div className="op-side op-right" aria-hidden><canvas ref={skin} width={1200} height={900} /></div>
        <div className="op-centre">
          <div className="op-glow" aria-hidden />
          {phase === 'load' ? <div className="op-load" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div className="op-dots" aria-hidden>{Array.from({ length: DOTS }, (_, i) => <i key={i} style={{ '--a': `${(360 / DOTS) * i}deg`, '--c': COLOURS[i % COLOURS.length], '--n': i % 3 } as CSSProperties}><b /></i>)}</div>
          </div> : <>
            <span className="op-ring" aria-hidden /><span className="op-ring" aria-hidden /><span className="op-ring" aria-hidden />
            <button type="button" className="op-ball" aria-label="Press and hold to come in" onClick={open} onPointerDown={(e) => { if (e.button === 0) open(); }} onContextMenu={(e) => e.preventDefault()}><svg viewBox="0 0 100 100" aria-hidden><circle cx="50" cy="50" r="47" pathLength="1" /></svg></button>
          </>}
        </div>
        <div className="op-words"><p>We are here for you.</p><p className="op-hint" aria-hidden>{phase === 'load' ? percent : 'Press and hold'}</p></div>
      </div>
      <div className="op-white" aria-hidden />
      <button type="button" className="op-skip" onClick={skip}>Skip</button>
    </dialog>
  );
}
