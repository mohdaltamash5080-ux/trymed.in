'use client';
import { useState } from 'react';
import { dateTime } from '@/lib/format';

/** Message thread with a reply box. `fromStaff` messages are labelled `staffLabel`. */
export function Thread({ messages, closed, onSend, youLabel, otherLabel, staffView }: { messages: { body: string; fromStaff: boolean; createdAt: string }[]; closed: boolean; onSend: (b: string) => Promise<void>; youLabel: string; otherLabel: string; staffView?: boolean }) {
  const [body, setBody] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const send = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await onSend(body); setBody(''); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <div className="space-y-3">
      <ul className="space-y-2">{messages.map((m, i) => { const mine = staffView ? m.fromStaff : !m.fromStaff; return <li key={i} className={`max-w-[85%] rounded-lg border p-3 text-sm ${mine ? 'ml-auto border-brand/30 bg-brand-mint' : 'border-line bg-white'}`}><p className="text-xs font-semibold text-muted">{mine ? youLabel : otherLabel} · {dateTime(m.createdAt)}</p><p className="mt-1 whitespace-pre-wrap">{m.body}</p></li>; })}</ul>
      {closed ? <p className="text-sm text-muted">This request is closed.</p> : <form onSubmit={send} className="space-y-2"><label className="sr-only" htmlFor="reply">Reply</label><textarea id="reply" className="input !h-24 py-2" required maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />{err && <p role="alert" className="text-sm text-danger">{err}</p>}<button className="btn-primary" disabled={busy || !body.trim()}>Send reply</button></form>}
    </div>
  );
}
