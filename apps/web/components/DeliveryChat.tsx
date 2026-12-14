'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, Phone, Send } from 'lucide-react';
import { api } from '@/lib/api';

/**
 * Call and message between the customer and the delivery partner, shown only while a delivery is in progress.
 * `base` is the API path of the conversation: `/orders/:id/chat` for the customer, `/delivery/current/chat` for the partner.
 */
export function DeliveryChat({ base, phone, otherName }: { base: string; phone?: string | null; otherName: string }) {
  const [open, setOpen] = useState(false); const [msgs, setMsgs] = useState<any[]>([]);
  const [text, setText] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const load = useCallback(() => api<any[]>(base).then((m) => { setMsgs(m); setErr(''); }).catch((e) => setErr(e.message)), [base]);
  useEffect(() => { if (!open) return; load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [open, load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs.length, open]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); const body = text.trim(); if (!body || busy) return; setBusy(true);
    try { await api(base, { method: 'POST', body: JSON.stringify({ body }) }); setText(''); await load(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2" data-testid="delivery-contact">
      <div className="flex gap-2">
        {phone && <a className="btn-outline flex-1" href={`tel:${phone}`} data-testid="call-btn"><Phone size={16} /> Call {otherName}</a>}
        <button type="button" className="btn-outline flex-1" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="chat-toggle"><MessageCircle size={16} /> {open ? 'Hide chat' : 'Chat'}</button>
      </div>
      {open && (
        <div className="rounded border border-line bg-white p-2 dark:bg-transparent">
          <div className="max-h-52 space-y-1.5 overflow-y-auto p-1" aria-live="polite">
            {!msgs.length && <p className="p-2 text-center text-xs text-muted">No messages yet. Say where to find you, for example the gate or floor.</p>}
            {msgs.map((m) => (
              <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
                <p className={`max-w-[80%] whitespace-pre-wrap break-words rounded px-2.5 py-1.5 text-sm ${m.mine ? 'bg-brand text-white' : 'bg-brand-mint text-charcoal'}`}>{m.body}</p>
              </div>))}
            <div ref={end} />
          </div>
          {err && <p role="alert" className="px-1 text-xs text-danger">{err}</p>}
          <form onSubmit={send} className="mt-1 flex gap-2">
            <input className="input flex-1" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Type a message" aria-label="Message" data-testid="chat-input" />
            <button className="btn-primary" disabled={busy || !text.trim()} aria-label="Send message" data-testid="chat-send"><Send size={16} /></button>
          </form>
          <p className="mt-1 px-1 text-[11px] text-muted">Messages and calls are for this delivery only and are available until it is delivered. Never share your delivery code here.</p>
        </div>)}
    </div>
  );
}
