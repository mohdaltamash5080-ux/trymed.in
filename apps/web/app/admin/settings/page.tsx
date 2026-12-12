'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/useRequireAuth';

const FIELDS: [string, string, string][] = [
  ['deliveryFeePaise', 'Delivery fee (paise)', 'Charged on orders below the free-delivery threshold.'], ['freeDeliveryAbovePaise', 'Free delivery above (paise)', 'Items total at or above this has no delivery fee.'],
  ['platformFeePaise', 'Platform fee (paise)', 'Flat fee on every order.'], ['partnerEarningPaise', 'Partner earning: small orders (paise)', 'Paid for orders whose medicines total is below the first limit.'],
  ['earnLowUpToPaise', 'First limit: small orders below (paise)', 'Medicines total, for example 20000 = \u20b9200.'], ['earnMidPaise', 'Partner earning: medium orders (paise)', 'Paid for orders from the first limit up to the second limit.'],
  ['earnMidUpToPaise', 'Second limit: medium orders below (paise)', 'Medicines total, for example 50000 = \u20b9500.'], ['earnHighPaise', 'Partner earning: large orders (paise)', 'Paid for orders at or above the second limit.'],
  ['surgeEnabled', 'Busy-time pricing (1 = on, 0 = off)', 'When many orders wait for few riders, the delivery fee and time estimate go up in two steps. Medicine prices never change.'],
  ['busyMinWaiting', 'Busy-time: minimum orders waiting', 'Nothing changes unless at least this many orders are waiting for delivery.'],
  ['busyAtRatio10', '"Busy" starts at (orders per rider \u00d7 10)', '20 = 2 waiting orders for each online rider.'], ['busyFeePaise', '"Busy" delivery fee (paise)', 'Replaces the normal delivery fee. Free-delivery orders stay free.'], ['busyExtraMinutes', '"Busy" extra delivery minutes', 'Added to the time estimate shown to customers.'],
  ['veryBusyAtRatio10', '"Very busy" starts at (orders per rider \u00d7 10)', '40 = 4 waiting orders for each online rider.'], ['veryBusyFeePaise', '"Very busy" delivery fee (paise)', 'Must not be lower than the "busy" fee.'], ['veryBusyExtraMinutes', '"Very busy" extra delivery minutes', 'Must not be lower than the "busy" minutes.'],
  ['commissionBps', 'Commission on items value (basis points)', '1000 = 10%. Leave empty until the commercial terms are agreed; settlements cannot be created without it.'],
];

export default function AdminSettings() {
  const { user } = useRequireAuth(); const canEdit = user?.adminRole === 'super_admin'; const [v, setV] = useState<Record<string, string> | null>(null); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { if (user) api('/admin/settings').then((s) => setV(Object.fromEntries(Object.entries(s).map(([k, x]) => [k, x == null ? '' : String(x)])))).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Administrator access required' : e.message)); }, [user]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    const body: any = {}; for (const [k] of FIELDS) body[k] = v![k] === '' ? (k === 'commissionBps' ? null : undefined) : Number(v![k]);
    try { await api('/admin/settings', { method: 'PUT', body: JSON.stringify(body) }); setMsg('Saved. New orders use these values immediately.'); } catch (x: any) { setErr(x.message); }
  };
  if (!user || !v) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-40" />;
  return (
    <form onSubmit={save} className="card mx-auto max-w-lg space-y-3 p-4"><h1 className="text-lg font-bold">Platform settings</h1>
      {FIELDS.map(([k, l, h]) => <div key={k}><label className="block text-sm font-semibold" htmlFor={k}>{l}</label><input id={k} className="input mt-1" readOnly={!canEdit} inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/\D/g, '') })} /><p className="text-xs text-muted">{h}</p></div>)}
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}{msg && <p role="status" className="text-sm text-brand">{msg}</p>}
      {canEdit ? <><button className="btn-primary">Save settings</button><p className="text-xs text-muted">Every change is recorded in the audit log.</p></> : <p className="text-sm text-muted">Read-only for your role. Only a super admin can change settings.</p>}</form>
  );
}
