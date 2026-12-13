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
