import { API_URL } from './config';
import { secureDel, secureGet, secureSet } from './storage';

export class ApiError extends Error { constructor(message: string, public status: number, public code?: string) { super(message); } }

let access: string | null = null;
let refresh: string | null = null;
let onSignedOut: () => void = () => {};
export const setSignedOutHandler = (f: () => void) => { onSignedOut = f; };

export async function loadTokens() { access = await secureGet('access'); refresh = await secureGet('refresh'); return !!refresh; }
export async function saveTokens(a: string, r: string) { access = a; refresh = r; await secureSet('access', a); await secureSet('refresh', r); }
export async function clearTokens() { access = null; refresh = null; await secureDel('access'); await secureDel('refresh'); }
export const hasSession = () => !!refresh;
export const currentRefreshToken = () => refresh;
export const currentAccessToken = () => access;

const send = (path: string, method: string, body?: unknown, token = access) =>
  fetch(`${API_URL}${path}`, { method, headers: { 'Content-Type': 'application/json', 'x-client': 'mobile', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });

let inflight: Promise<boolean> | null = null;
/** Single-flight refresh: concurrent 401s share one rotation, because refresh tokens are single-use. */
function refreshTokens(): Promise<boolean> {
  if (!refresh) return Promise.resolve(false);
  inflight ??= (async () => {
    try {
      const r = await send('/auth/refresh', 'POST', { refreshToken: refresh }, null);
      if (!r.ok) { await clearTokens(); onSignedOut(); return false; }
      const j = await r.json(); await saveTokens(j.accessToken, j.refreshToken); return true;
    } catch { return false; } // offline: keep the session, fail this call
    finally { setTimeout(() => { inflight = null; }, 0); }
  })();
  return inflight;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? (opts.body === undefined ? 'GET' : 'POST');
  let res: Response;
  try { res = await send(path, method, opts.body); } catch { throw new ApiError('Cannot reach TRYMED. Check your connection and try again.', 0); }
  if (res.status === 401 && refresh && !path.startsWith('/auth/')) { if (await refreshTokens()) res = await send(path, method, opts.body); }
  const text = await res.text(); let j: any = null; try { j = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) { const m = Array.isArray(j?.message) ? j.message[0] : j?.message; throw new ApiError(m || 'Something went wrong. Please try again.', res.status, j?.code); }
  return j as T;
}

/** Multipart upload (documents). Same refresh-on-401 behaviour as api(). */
export async function apiUpload<T = any>(path: string, form: FormData): Promise<T> {
  const go = () => fetch(`${API_URL}${path}`, { method: 'POST', headers: { 'x-client': 'mobile', ...(access ? { Authorization: `Bearer ${access}` } : {}) }, body: form });
  let res: Response;
  try { res = await go(); } catch { throw new ApiError('Cannot reach TRYMED. Check your connection and try again.', 0); }
  if (res.status === 401 && refresh && (await refreshTokens())) res = await go();
  const j: any = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError((Array.isArray(j?.message) ? j.message[0] : j?.message) || 'Upload failed.', res.status);
  return j as T;
}
