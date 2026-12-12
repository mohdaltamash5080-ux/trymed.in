'use client';
import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { api } from './api';
import { useAuth } from './auth';

export type ThemeMode = 'system' | 'light' | 'dark';
const KEY = 'trymed-theme';
interface Ctx { mode: ThemeMode; setMode(m: ThemeMode): void }
const ThemeCtx = createContext<Ctx>({ mode: 'system', setMode: () => {} });
export const useTheme = () => useContext(ThemeCtx);

const readLocal = (): ThemeMode => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; } };
const storeLocal = (m: ThemeMode) => { try { m === 'system' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, m); } catch { /* private mode: still applies for this visit */ } };
export function applyTheme(mode: ThemeMode) {
  const dark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0F1511' : '#146C43');
}

/**
 * The colour theme. A signed-in person's choice is saved to their account and follows them to every device;
 * a visitor's choice is kept on this device. "system" follows the phone or computer setting.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [mode, setModeState] = useState<ThemeMode>('system');
  useEffect(() => { setModeState(readLocal()); }, []);
  // When the person signs in (or the page reloads), their saved choice replaces this device's.
  useEffect(() => { const p = user?.themePreference; if (p) { setModeState(p); storeLocal(p); applyTheme(p); } }, [user?.id, user?.themePreference]);
  // "Default" tracks the device setting live.
  useEffect(() => {
    if (mode !== 'system') return; const mq = window.matchMedia('(prefers-color-scheme: dark)'); const f = () => applyTheme('system');
    mq.addEventListener('change', f); return () => mq.removeEventListener('change', f);
  }, [mode]);
  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m); storeLocal(m); applyTheme(m);
    if (user) api('/auth/preferences', { method: 'PATCH', body: JSON.stringify({ themePreference: m }) }).catch(() => { /* the choice still applies on this device */ });
  }, [user]);
  return <ThemeCtx.Provider value={{ mode, setMode }}>{children}</ThemeCtx.Provider>;
}
