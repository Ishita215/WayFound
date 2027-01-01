import { useReducedMotion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { useSession } from '../lib/session.tsx';
import type { VoiceState } from '../lib/voice.ts';

const LEVEL = { off: 0.05, waiting: 0.07, listening: 0.17, speaking: 0.24, thinking: 0.12 };
/** ULTRON's presence: rings of light that ripple more as it listens and speaks. Decorative, since the state is also written out. */
export function Orb({ state }: { state: VoiceState | 'thinking' }) {
  const canvas = useRef<HTMLCanvasElement>(null), now = useRef(state), { display } = useSession(), still = useReducedMotion() || display.reducedMotion;
  now.current = state;
  useEffect(() => {
    const c = canvas.current!, x = c.getContext('2d')!;
    let raf = 0, level = LEVEL[now.current], turn = 0, last = performance.now();
    const draw = (t: number) => {
      const d = Math.min(2, devicePixelRatio), S = c.clientWidth * d;
      if (c.width !== S) c.width = c.height = S;
      const dt = Math.min(50, t - last) / 1000; last = t;
      level += (LEVEL[now.current] - level) * Math.min(1, dt * 4);
      turn += dt * (now.current === 'thinking' ? 3.2 : 0.8 + level * 7);
      x.clearRect(0, 0, S, S);
      const R = S * 0.3, glow = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.5);
      glow.addColorStop(0, `rgba(255,255,255,${0.16 + level})`); glow.addColorStop(0.62, 'rgba(255,255,255,0.06)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = glow; x.fillRect(0, 0, S, S);
      for (let ring = 0; ring < 7; ring++) {
        x.beginPath();
        for (let i = 0; i <= 120; i++) {
          const a = (i / 120) * Math.PI * 2;
          const r = R * (1 + level * (Math.sin(a * 3 + turn * (1 + ring * 0.13) + ring) * 0.55 + Math.sin(a * 5 - turn * 1.4 + ring * 0.7) * 0.35 + Math.sin(a * 2 + turn * 0.6) * 0.3));
          const px = S / 2 + Math.cos(a) * r, py = S / 2 + Math.sin(a) * r;
          if (i) x.lineTo(px, py); else x.moveTo(px, py);
        }
        x.strokeStyle = `rgba(255,255,255,${0.95 - ring * 0.12})`; x.lineWidth = (ring ? 1.1 : 2.4) * d; x.stroke();
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [still]);
  return <canvas ref={canvas} aria-hidden className="aspect-square w-full" />;
}
