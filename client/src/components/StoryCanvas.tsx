import { useReducedMotion, useScroll, useSpring } from 'framer-motion';
import { useEffect, useRef, type RefObject } from 'react';
import { useSession } from '../lib/session.tsx';

const COUNT = 150, STILL = 75;
const src = (i: number) => `/frames/${String(i).padStart(3, '0')}.webp`;

/** The scroll-driven character from the original front page: centred, filling the screen, and pinned while the text goes by. */
export function StoryCanvas({ section }: { section: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null), { display } = useSession();
  const still = useReducedMotion() || display.reducedMotion;
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.4 });
  useEffect(() => {
    const c = canvas.current!, ctx = c.getContext('2d')!, images: HTMLImageElement[] = [];
    let stop = false, raf = 0;
    const lite = still || (navigator as any).connection?.saveData;
    const draw = () => {
      const W = c.width, H = c.height;
      let i = lite ? STILL : Math.round(Math.min(1, Math.max(0, smooth.get())) * (COUNT - 1));
      while (i > 0 && !images[i]?.naturalWidth) i--;
      const img = images[i];
      if (!img?.naturalWidth) return;
      // Fills the screen as before. On phones it takes the lower part, so that it does not cover the words.
      const s = c.clientWidth >= 900 ? Math.max(W / img.naturalWidth, H / img.naturalHeight) : (H * 0.62) / img.naturalHeight;
      const w = img.naturalWidth * s, h = img.naturalHeight * s;
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(img, (W - w) / 2, c.clientWidth >= 900 ? (H - h) / 2 : H - h, w, h);
    };
    const queue = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };
    const size = () => { const d = Math.min(2, devicePixelRatio); c.width = c.clientWidth * d; c.height = c.clientHeight * d; queue(); };
    const load = (i: number) => new Promise<void>((r) => { const im = new Image(); if (i === 0) im.fetchPriority = 'high'; im.onload = im.onerror = () => { queue(); r(); }; im.src = src(i); images[i] = im; });
    const ro = new ResizeObserver(size);
    ro.observe(c);
    size();
    void (async () => {
      if (lite) return void (await load(STILL));
      await load(0);
      // Coarse frames first, so an early scroll already moves.
      const order = [10, 5, 2, 1].flatMap((step, n, all) => Array.from({ length: Math.ceil(COUNT / step) }, (_, k) => k * step).filter((k) => k > 0 && !all.slice(0, n).some((s) => k % s === 0)));
      for (let k = 0; k < order.length && !stop; k += 6) await Promise.all(order.slice(k, k + 6).map(load));
    })();
    const off = smooth.on('change', queue);
    return () => { stop = true; off(); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [still, smooth]);
  return <canvas ref={canvas} aria-hidden className="h-full w-full" />;
}
