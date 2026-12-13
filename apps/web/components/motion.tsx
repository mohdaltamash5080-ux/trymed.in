'use client';
import { useEffect, useRef, useState } from 'react';

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts from 0 up to `value` once it appears. With reduced motion it shows the final number straight away. */
export function CountUp({ value, format = (n: number) => String(Math.round(n)), ms = 900 }: { value: number; format?: (n: number) => string; ms?: number }) {
  const [shown, setShown] = useState(reduced() ? value : 0); const raf = useRef(0);
  useEffect(() => {
    if (reduced()) { setShown(value); return; }
    const t0 = performance.now();
    const tick = (t: number) => { const p = Math.min(1, (t - t0) / ms); setShown(value * (1 - Math.pow(1 - p, 3))); if (p < 1) raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf.current);
  }, [value, ms]);
  return <span className="tabular-nums" aria-label={format(value)}>{format(shown)}</span>;
}

/**
 * Switches the colour theme with a circle that grows from the button that was pressed, where the browser supports it.
 * Everywhere else, or with reduced motion, the theme simply changes.
 */
export function revealTheme(origin: HTMLElement | null, change: () => void, flush: (fn: () => void) => void) {
  const doc = document as any;
  if (!origin || reduced() || typeof doc.startViewTransition !== 'function') return change();
  const r = origin.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement; root.classList.add('theme-switching');
  const vt = doc.startViewTransition(() => flush(change));
  vt.ready.then(() => root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] }, { duration: 650, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  vt.finished.finally(() => root.classList.remove('theme-switching'));
}

/** True for a short moment after `value` goes up (used to bump the cart icon when something is added). */
export function useBump(value: number, ms = 450) {
  const prev = useRef(value); const [on, setOn] = useState(false);
  useEffect(() => {
    if (value > prev.current) { setOn(true); const t = setTimeout(() => setOn(false), ms); prev.current = value; return () => clearTimeout(t); }
    prev.current = value;
  }, [value, ms]);
  return on;
}

/** A number that glides from what it showed before to the new value, so totals do not jump. */
export function Tween({ value, format = (n: number) => String(Math.round(n)), ms = 350 }: { value: number; format?: (n: number) => string; ms?: number }) {
  const [shown, setShown] = useState(value); const from = useRef(value); const raf = useRef(0);
  useEffect(() => {
    if (reduced() || from.current === value) { from.current = value; setShown(value); return; }
    const a = from.current, t0 = performance.now();
    const tick = (t: number) => { const p = Math.min(1, (t - t0) / ms); const v = a + (value - a) * (1 - Math.pow(1 - p, 3)); from.current = v; setShown(v); if (p < 1) raf.current = requestAnimationFrame(tick); else from.current = value; };
    raf.current = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf.current);
  }, [value, ms]);
  return <span className="tabular-nums" aria-label={format(value)}>{format(shown)}</span>;
}

/** A green circle that draws itself, then the tick. Decorative: the text next to it carries the meaning. */
export function DrawnTick({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden className={className}>
      <circle cx="20" cy="20" r="16" stroke="currentColor" strokeWidth="3" strokeLinecap="round" pathLength={100} className="draw-circle" />
      <path d="M12.5 20.5l5 5 10-11" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" pathLength={30} className="draw-tick" />
    </svg>
  );
}

/** A ring that fills as `pct` goes from 0 to 100. */
export function ProgressRing({ pct, size = 44 }: { pct: number; size?: number }) {
  const r = 16, c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="-rotate-90">
      <circle cx="20" cy="20" r={r} fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth="3.5" />
      <circle cx="20" cy="20" r={r} fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, Math.max(0, pct)) / 100)} style={{ transition: 'stroke-dashoffset .2s linear' }} />
    </svg>
  );
}
