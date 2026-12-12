import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearTokens, currentRefreshToken, hasSession, loadTokens, saveTokens, setSignedOutHandler } from './api';
import { registerForPush, unregisterPush } from './push';

export interface User { id: string; fullName: string; email: string | null; mobile: string | null; role: string; mfa?: string }
interface Ctx {
  user: User | null; loading: boolean;
  login(email: string, password: string): Promise<void>;
  register(fullName: string, email: string, password: string): Promise<void>;
  requestOtp(mobile: string): Promise<{ demoCode?: string }>;
  verifyOtp(mobile: string, code: string, fullName?: string): Promise<void>;
  verifyMfa(code: string): Promise<void>;
  logout(): Promise<void>;
}
const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null); const [loading, setLoading] = useState(true);
  useEffect(() => {
    setSignedOutHandler(() => setUser(null));
    (async () => { try { if (await loadTokens()) setUser(await api<User>('/auth/me')); } catch { if (!hasSession()) setUser(null); } finally { setLoading(false); } })();
  }, []);
  const accept = useCallback(async (r: any) => { await saveTokens(r.accessToken, r.refreshToken); setUser(r.user); registerForPush().catch(() => {}); }, []);
  const value: Ctx = {
    user, loading,
    login: async (email, password) => accept(await api('/auth/login', { body: { email: email.trim().toLowerCase(), password } })),
    register: async (fullName, email, password) => accept(await api('/auth/register', { body: { fullName, email: email.trim().toLowerCase(), password } })),
    requestOtp: async (mobile) => { const r = await api('/auth/otp/request', { body: { mobile: `+91${mobile}` } }); return { demoCode: r?.demoCode }; },
    verifyOtp: async (mobile, code, fullName) => accept(await api('/auth/otp/verify', { body: { mobile: `+91${mobile}`, code, fullName: fullName || undefined } })),
    verifyMfa: async (code) => accept(await api('/auth/mfa/verify', { body: { code: code.trim(), refreshToken: currentRefreshToken() } })),
    logout: async () => { await unregisterPush().catch(() => {}); await api('/auth/logout', { method: 'POST', body: { refreshToken: currentRefreshToken() } }).catch(() => {}); await clearTokens(); setUser(null); },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
