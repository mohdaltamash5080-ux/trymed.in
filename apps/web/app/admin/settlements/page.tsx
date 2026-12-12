'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { dateTime, rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function AdminSettlements() {
  const { user } = useRequireAuth(); const [until, setUntil] = useState(new Date().toISOString().slice(0, 10));
  const [un, setUn] = useState<any>(null); const [list, setList] = useState<any[]>([]); const [err, setErr] = useState('');
  const load = useCallback(() => Promise.all([api(`/admin/settlements/unsettled?until=${until}`), api('/admin/settlements')]).then(([u, l]) => { setUn(u); setList(l); }).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Administrator access required' : e.message)), [until]);
  useEffect(() => { if (user) load(); }, [user, load]);
  const create = async (pharmacyId: string) => { setErr(''); try { await api('/admin/settlements', { method: 'POST', body: JSON.stringify({ pharmacyId, until }) }); load(); } catch (e: any) { setErr(e.message); } };
  const setRate = async (pharmacyId: string, current: number | null) => { const v = prompt('Commission % for this pharmacy (0 to 50). Leave empty to use the platform rate.', current == null ? '' : String(current / 100)); if (v === null) return; setErr(''); const n = v.trim() === '' ? null : Math.round(Number(v) * 100); if (n !== null && (Number.isNaN(n) || n < 0 || n > 5000)) return setErr('Enter a percentage between 0 and 50.'); try { await api(`/admin/settlements/rates/${pharmacyId}`, { method: 'PUT', body: JSON.stringify({ commissionBps: n }) }); load(); } catch (e: any) { setErr(e.message); } };
  const paid = async (id: string) => { const reference = prompt('Bank transfer reference (UTR):'); if (!reference || reference.trim().length < 3) return; try { await api(`/admin/settlements/${id}/paid`, { method: 'POST', body: JSON.stringify({ reference }) }); load(); } catch (e: any) { setErr(e.message); } };
  if (!user || !un) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-40" />;
  return (
    <div className="space-y-5"><h1 className="text-lg font-bold">Settlements</h1>
      {un.commissionBps == null && <p className="rounded border border-danger/30 bg-danger/5 p-3 text-sm">No commission rate is set. Add it in <a className="font-semibold underline" href="/admin/settings">Settings</a> before creating settlements.</p>}
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <section><div className="mb-2 flex flex-wrap items-center gap-3"><h2 className="font-bold">Unsettled delivered orders</h2><label className="text-sm">up to <input type="date" className="input !inline-block !w-auto" value={until} onChange={(e) => setUntil(e.target.value)} /></label></div>
        {un.rows.length === 0 ? <p className="card p-4 text-sm text-muted">Nothing to settle for this date.</p> : <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-line text-xs text-muted"><tr><th className="p-2">Pharmacy</th><th>Orders</th><th>Items value</th><th>of which COD</th><th>Rate</th><th>Commission</th><th>Net to pharmacy</th><th /></tr></thead>
          <tbody>{un.rows.map((r: any) => <tr key={r.pharmacyId} className="border-b border-line last:border-0"><td className="p-2 font-semibold">{r.name}</td><td>{r.orderCount}</td><td>{rupees(Number(r.grossPaise))}</td><td>{rupees(Number(r.codPaise))}</td><td>{r.commissionBps == null ? '—' : `${r.commissionBps / 100}%`}{r.usesOverride && <span className="ml-1 text-xs text-muted">(this pharmacy)</span>}</td><td>{r.commissionPaise == null ? '—' : rupees(r.commissionPaise)}</td><td>{r.commissionPaise == null ? '—' : rupees(Number(r.grossPaise) - r.commissionPaise)}</td><td className="p-2"><button className="mr-2 text-sm font-semibold text-brand hover:underline" onClick={() => setRate(r.pharmacyId, r.usesOverride ? r.commissionBps : null)}>Set rate</button><button className="btn-outline !h-8" disabled={un.commissionBps == null} onClick={() => create(r.pharmacyId)}>Create settlement</button></td></tr>)}</tbody></table></div>}
        <p className="mt-1 text-xs text-muted">Based on items value of delivered orders. Delivery and platform fees stay with TRYMED. Cash collected on COD orders is held by delivery partners; reconcile it separately. Payouts are made by bank transfer outside this system and recorded here.</p></section>
      <section><h2 className="mb-2 font-bold">Settlement history</h2>{list.length === 0 ? <p className="card p-4 text-sm text-muted">No settlements yet.</p> : <ul className="space-y-2">{list.map((s) => <li key={s.id} className="card flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><span><b>{s.pharmacyName}</b> · up to {s.periodEnd.slice(0, 10)} · {s.orderCount} orders<br /><span className="text-muted">Items {rupees(Number(s.grossPaise))} − commission {rupees(Number(s.commissionPaise))} ({s.commissionBps / 100}%) = <b>{rupees(Number(s.netPaise))}</b> · {s.status}{s.paymentReference ? ` · ${s.paymentReference}` : ''} · {dateTime(s.createdAt)}</span></span>{s.status === 'pending' && <button className="btn-outline !h-9" onClick={() => paid(s.id)}>Mark paid</button>}</li>)}</ul>}</section>
    </div>
  );
}
