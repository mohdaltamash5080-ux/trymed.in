'use client';
import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

type Mode = 'system' | 'light' | 'dark';
const KEY = 'trymed-theme';
const NEXT: Record<Mode, Mode> = { system: 'light', light: 'dark', dark: 'system' };
const LABEL: Record<Mode, string> = { system: 'Auto (follows your device)', light: 'Light', dark: 'Dark' };

function apply(mode: Mode) {
  const dark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0F1511' : '#146C43');
}
const read = (): Mode => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; } };

/** Cycles Auto, Light, Dark. The choice is remembered on this device; "Auto" follows the phone or computer setting. */
export function ThemeToggle() {
  const [mode, setMode] = useState<Mode>('system');
  useEffect(() => { setMode(read()); }, []);
  useEffect(() => {
    if (mode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)'); const f = () => apply('system');
    mq.addEventListener('change', f); return () => mq.removeEventListener('change', f);
  }, [mode]);
  const choose = () => { const n = NEXT[mode]; setMode(n); try { n === 'system' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, n); } catch { /* private mode: still works for this visit */ } apply(n); };
  const Icon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Monitor;
  return (
    <button type="button" onClick={choose} className="btn-ghost !px-2" title={`Theme: ${LABEL[mode]}. Click to change.`} aria-label={`Colour theme: ${LABEL[mode]}. Activate to switch to ${LABEL[NEXT[mode]]}.`}>
      <Icon size={18} aria-hidden />
    </button>
  );
}
