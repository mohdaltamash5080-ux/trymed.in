'use client';
import { useEffect, useState } from 'react';
import { Bell, BellOff, Check } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const b64 = (s: string) => { const pad = '='.repeat((4 - (s.length % 4)) % 4); const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/**
 * "Get order updates on this device": asks permission and subscribes the browser or installed app to push.
 * Only generic wording is ever sent (no medicine names). Hidden when the browser cannot do push.
 * On iPhone, push works only after TRYMED is added to the Home Screen.
 */
export function PushToggle({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const [state, setState] = useState<'hidden' | 'off' | 'on' | 'blocked'>('hidden'); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!user || !supported()) return; let off = false;
    (async () => {
      if (Notification.permission === 'denied') { if (!off) setState('blocked'); return; }
      try {
        const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription();
        if (sub && Notification.permission === 'granted') {
          const r = await api<{ subscribed: boolean }>('/notifications/web-push/status', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) });
          if (!off) setState(r.subscribed ? 'on' : 'off'); return;
        }
      } catch { /* fall through to off */ }
      if (!off) setState('off');
    })();
    return () => { off = true; };
  }, [user]);

  if (!user || state === 'hidden') return null;

  const enable = async () => {
    setBusy(true); setMsg('');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setState(perm === 'denied' ? 'blocked' : 'off'); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      const { publicKey } = await api<{ publicKey: string }>('/notifications/web-push/key');
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) }));
      const j = sub.toJSON() as any;
      await api('/notifications/web-push/subscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }) });
      setState('on');
    } catch (e: any) { setMsg('Could not switch on updates on this device. Try again.'); console.warn('Push setup failed', e?.message || e); }
    finally { setBusy(false); }
  };
  const disable = async () => {
    setBusy(true); setMsg('');
    try {
      const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription();
      if (sub) { await api('/notifications/web-push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
      setState('off');
    } catch { setMsg('Could not switch off updates. Try again.'); } finally { setBusy(false); }
  };

  if (state === 'blocked') return compact ? null : <p className="flex items-center gap-2 text-sm text-muted"><BellOff size={16} aria-hidden /> Notifications are blocked for this site. Allow them in your browser settings to get order updates.</p>;
  const on = state === 'on';
  return (
    <div className={compact ? '' : 'rounded border border-line bg-white p-3'} data-testid="push-toggle">
      <div className="flex items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-3 text-sm">
          <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-300 ${on ? 'bg-brand text-white' : 'bg-brand-mint text-brand'}`}>
            {on && <span className="push-ring absolute inset-0 rounded-full bg-brand/30" aria-hidden />}
            <Bell size={18} className={`relative ${on ? 'push-ring-bell' : ''}`} aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block font-medium">{on ? 'Order updates are on' : 'Order updates are off'}</span>
            <span className="block text-xs text-muted">{busy ? (on ? 'Switching off…' : 'Switching on…') : on ? 'You will get alerts on this device.' : 'Turn on to get alerts on this device.'}</span>
          </span>
        </p>
        <button
          type="button" role="switch" aria-checked={on} aria-label="Order updates on this device" disabled={busy}
          onClick={on ? disable : enable}
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-80 ${on ? 'bg-brand' : 'bg-gray-300'}`}
        >
          <span className={`absolute left-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow transition-transform duration-300 ease-out ${on ? 'translate-x-6' : 'translate-x-0'}`}>
            {busy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand border-t-transparent" aria-hidden /> : on ? <Check size={14} className="text-brand" aria-hidden /> : null}
          </span>
        </button>
      </div>
      {msg && <p role="alert" className="mt-2 text-xs text-danger">{msg}</p>}
    </div>
  );
}
