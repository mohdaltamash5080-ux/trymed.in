'use client';
import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { api } from './api';

export interface User { themePreference?: 'system' | 'light' | 'dark'; id: string; fullName: string; email: string | null; mobile: string | null; role: string; mfa?: 'enroll' | 'verify' | 'ok' | 'off'; adminRole?: 'super_admin' | 'verifier' | 'finance' | 'support' }
interface Ctx { user: User | null; loading: boolean; refresh(): Promise<void>; logout(): Promise<void> }
const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try { setUser(await api<User>('/auth/me')); }
    catch {
      try { await api('/auth/refresh', { method: 'POST' }); setUser(await api<User>('/auth/me')); } catch { setUser(null); }
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const logout = useCallback(async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); setUser(null); }, []);
  return <AuthCtx.Provider value={{ user, loading, refresh, logout }}>{children}</AuthCtx.Provider>;
}
