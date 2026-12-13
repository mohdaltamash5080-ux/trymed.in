'use client';
import { Monitor, Moon, Sun } from 'lucide-react';
import { flushSync } from 'react-dom';
import { usePathname } from 'next/navigation';
import { ThemeMode, useTheme } from '@/lib/theme';
import { revealTheme } from '@/components/motion';

const NEXT: Record<ThemeMode, ThemeMode> = { system: 'light', light: 'dark', dark: 'system' };
export const THEME_LABEL: Record<ThemeMode, string> = { system: 'Default (follows your device)', light: 'Light', dark: 'Dark' };

/** Quick switch in the top bar. It cycles Default, Light, Dark. The full choice is also in Settings. */
export function ThemeToggle() {
  const { mode, setMode } = useTheme(); const path = usePathname();
  const Icon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Monitor;
  return (
    <button type="button" onClick={(e) => { const next = NEXT[mode]; if (path.startsWith('/admin')) revealTheme(e.currentTarget, () => setMode(next), flushSync); else setMode(next); }} className="btn-ghost !px-2" title={`Theme: ${THEME_LABEL[mode]}. Click to change.`}
      aria-label={`Colour theme: ${THEME_LABEL[mode]}. Activate to switch to ${THEME_LABEL[NEXT[mode]]}.`}>
      <Icon size={18} aria-hidden />
    </button>
  );
}
