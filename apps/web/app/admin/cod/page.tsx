'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function CodCash() {
  const { user } = useRequireAuth(); const [rows, setRows] = useState<any[] | null>(null); const [hist, setHist] = useState<any[]>([]); const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null); const [amount, setAmount] = useState(''); const [ref, setRef] = useState('');
  const load = useCallback(() => Promise.all([api('/admin/cod'), api('/admin/cod/deposits')]).then(([a, b]) => { setRows(a); setHist(b); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  const save = async (e: React.FormEvent, partnerId: string) => {
    e.preventDefault(); setErr('');
    const paise = Math.round(Number(amount) * 100); if (!Number.isFinite(paise) || paise < 1) return setErr('Enter the amount received in rupees.');
    try { await api('/admin/cod/deposits', { method: 'POST', body: JSON.stringify({ partnerId, amountPaise: paise, reference: ref }) }); setOpen(null); setAmount(''); setRef(''); load(); } catch (x: any) { setErr(x.message); }
  };
  if (!user || !rows) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-40" />;
  return (
    <div className="space-y-5"><h1 className="text-lg font-bold">Cash on delivery</h1>
      <p className="text-sm text-muted">Cash collected is the total of cash-on-delivery orders a partner delivered. Record each hand-over you receive; the balance is what the partner still owes TRYMED. Hand-overs happen outside this system (cash or bank transfer) and are recorded here with a reference.</p>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {rows.length === 0 ? <p className="card p-4 text-sm text-muted">No cash-on-delivery deliveries yet.</p> : (
        <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-line text-xs text-muted"><tr><th className="p-2">Partner</th><th>Collected</th><th>Handed over</th><th>Outstanding</th><th /></tr></thead>
          <tbody>{rows.map((r) => (<tr key={r.partnerId} className="border-b border-line align-top last:border-0"><td className="p-2 font-semibold">{r.name}{r.isDemo && <span className="ml-1 text-xs text-muted">(demo)</span>}</td><td>{rupees(Number(r.collectedPaise))}</td><td>{rupees(Number(r.depositedPaise))}</td><td className="font-bold">{rupees(r.outstandingPaise)}</td>
            <td className="p-2 text-right">{open === r.partnerId ? (
              <form onSubmit={(e) => save(e, r.partnerId)} className="flex flex-wrap justify-end gap-2"><label className="sr-only" htmlFor="cod-a">Amount received in rupees</label><input id="cod-a" className="input !w-28" inputMode="decimal" placeholder="₹ amount" value={amount} onChange={(e) => setAmount(e.target.value)} required /><label className="sr-only" htmlFor="cod-r">Reference</label><input id="cod-r" className="input !w-40" placeholder="Reference / receipt no." minLength={3} value={ref} onChange={(e) => setRef(e.target.value)} required /><button className="btn-primary">Save</button><button type="button" className="btn-ghost" onClick={() => setOpen(null)}>Cancel</button></form>
            ) : <button className="btn-outline" disabled={r.outstandingPaise <= 0} onClick={() => { setOpen(r.partnerId); setAmount(String(r.outstandingPaise / 100)); setRef(''); }}>Record hand-over</button>}</td></tr>))}</tbody></table></div>)}
      <section><h2 className="mb-2 font-bold">Recent hand-overs</h2>{hist.length === 0 ? <p className="card p-4 text-sm text-muted">None recorded.</p> : <ul className="space-y-1 text-sm">{hist.map((d) => <li key={d.id} className="card flex justify-between gap-2 p-2"><span>{d.partnerName} · {d.reference}</span><span>{rupees(d.amountPaise)} · {dateTime(d.createdAt)}</span></li>)}</ul>}</section>
    </div>
  );
}
