'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/useRequireAuth';

const DAYS: [string, string][] = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
interface Day { open: boolean; from: string; to: string }
interface Special { date: string; closed: boolean; from: string; to: string }
const hhmm = (t?: string) => (t ?? '').slice(0, 5);
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export default function StoreSettings() {
  const { user } = useRequireAuth();
  const [ph, setPh] = useState<any>(null);
  const [week, setWeek] = useState<Record<string, Day>>({}); const [special, setSpecial] = useState<Special[]>([]);
  const [radius, setRadius] = useState('');
  const [msgM, setMsgM] = useState<{ ok: boolean; text: string } | null>(null); const [msgH, setMsgH] = useState<{ ok: boolean; text: string } | null>(null); const [msgR, setMsgR] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { if (!user) return; api<any>('/partner/me').then((m) => {
    const p = m.pharmacy; setPh(p); setRadius(String(p.deliveryRadiusM));
    const w: Record<string, Day> = {}; for (const [k] of DAYS) w[k] = p.weeklyHours?.[k] ? { open: p.weeklyHours[k].open, from: hhmm(p.weeklyHours[k].from), to: hhmm(p.weeklyHours[k].to) } : { open: true, from: hhmm(p.opensAt), to: hhmm(p.closesAt) };
    setWeek(w); setSpecial((p.specialDays ?? []).map((x: any) => ({ date: x.date, closed: x.closed, from: hhmm(x.from) || hhmm(p.opensAt), to: hhmm(x.to) || hhmm(p.closesAt) })));
  }).catch(() => setPh(false)); }, [user]);

  const setDay = (k: string, patch: Partial<Day>) => setWeek({ ...week, [k]: { ...week[k], ...patch } });
  const setSp = (i: number, patch: Partial<Special>) => setSpecial(special.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  const copyMonday = () => { const m = week.mon; const w = { ...week }; for (const [k] of DAYS) w[k] = { ...m }; setWeek(w); };
  const saveHours = async (e: React.FormEvent) => { e.preventDefault(); setMsgH(null);
    try { await api('/partner/hours', { method: 'PUT', body: JSON.stringify({ weekly: week, specialDays: special.map((x) => ({ date: x.date, closed: x.closed, ...(x.closed ? {} : { from: x.from, to: x.to }) })) }) }); setSpecial(special.filter((x) => x.date >= today())); setMsgH({ ok: true, text: 'Timings saved. Customers see them straight away.' }); } catch (x: any) { setMsgH({ ok: false, text: x.message }); } };
  const saveRadius = async (e: React.FormEvent) => { e.preventDefault(); setMsgR(null);
    try { await api('/partner/delivery-radius', { method: 'PUT', body: JSON.stringify({ radiusM: Number(radius) }) }); setMsgR({ ok: true, text: 'Delivery area saved.' }); } catch (x: any) { setMsgR({ ok: false, text: x.message }); } };

  if (!user || ph === null) return <div className="skeleton h-40" />;
  if (ph === false) return <div className="card mx-auto max-w-md p-6 text-center"><p className="font-semibold">No pharmacy found for your account.</p><Link href="/partner/dashboard" className="btn-primary mt-3">Back to dashboard</Link></div>;
  const note = (m: { ok: boolean; text: string } | null) => m && <p role="status" className={`rounded border p-2 text-sm ${m.ok ? 'border-brand/30 bg-brand-mint text-brand' : 'border-danger/30 bg-danger/5 text-danger'}`}>{m.text}</p>;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div><h1 className="text-xl font-bold">Store timings and delivery area</h1><Link href="/partner/dashboard" className="text-sm text-brand hover:underline">← Dashboard</Link></div>

      <form onSubmit={saveHours} className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Weekly timings</h2><button type="button" className="text-sm font-semibold text-brand hover:underline" onClick={copyMonday}>Copy Monday to all days</button></div>
        <ul className="divide-y divide-line">
          {DAYS.map(([k, label]) => { const d = week[k]; return (
            <li key={k} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
              <span className="w-24 text-sm font-medium">{label}</span>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.open} onChange={(e) => setDay(k, { open: e.target.checked })} /> Open</label>
              {d.open ? (<span className="flex items-center gap-2 text-sm">
                <label className="sr-only" htmlFor={`f-${k}`}>{label} opens</label><input id={`f-${k}`} type="time" required className="input !w-auto" value={d.from} onChange={(e) => setDay(k, { from: e.target.value })} />
                <span>to</span>
                <label className="sr-only" htmlFor={`t-${k}`}>{label} closes</label><input id={`t-${k}`} type="time" required className="input !w-auto" value={d.to} onChange={(e) => setDay(k, { to: e.target.value })} /></span>
              ) : <span className="text-sm text-muted">Closed all day</span>}
            </li>); })}
        </ul>

        <div className="space-y-2 border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold">Special days</h2><p className="text-xs text-muted">A holiday, or different hours on one date. These replace the weekly timing for that date.</p></div>
            <button type="button" className="btn-outline" onClick={() => setSpecial([...special, { date: today(), closed: true, from: week.mon?.from ?? '09:00', to: week.mon?.to ?? '21:00' }])}><Plus size={16} /> Add a day</button></div>
          {special.length === 0 ? <p className="text-sm text-muted">No special days.</p> : (
            <ul className="space-y-2">{special.map((x, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded border border-line p-2.5">
                <label className="sr-only" htmlFor={`sd-${i}`}>Date</label><input id={`sd-${i}`} type="date" required min={today()} className="input !w-auto" value={x.date} onChange={(e) => setSp(i, { date: e.target.value })} />
                <select aria-label="Status on this date" className="input !w-auto" value={x.closed ? 'closed' : 'hours'} onChange={(e) => setSp(i, { closed: e.target.value === 'closed' })}><option value="closed">Closed all day</option><option value="hours">Open with these hours</option></select>
                {!x.closed && <span className="flex items-center gap-2 text-sm"><input aria-label="Opens" type="time" required className="input !w-auto" value={x.from} onChange={(e) => setSp(i, { from: e.target.value })} /><span>to</span><input aria-label="Closes" type="time" required className="input !w-auto" value={x.to} onChange={(e) => setSp(i, { to: e.target.value })} /></span>}
                <button type="button" aria-label="Remove this day" className="ml-auto text-muted hover:text-danger" onClick={() => setSpecial(special.filter((_, n) => n !== i))}><Trash2 size={16} /></button>
              </li>))}</ul>)}
        </div>
        {note(msgH)}
        <button className="btn-primary">Save timings</button>
        <p className="text-xs text-muted">Customers see “Closed” while you are outside these hours. For a break right now, use “Pause incoming orders” on the dashboard.</p>
      </form>

      <section className="card space-y-3 p-4" aria-label="Who delivers">
        <h2 className="font-bold">Who delivers your orders</h2>
        <p className="text-sm text-muted">Applies to new orders. An order already placed keeps the way it was placed.</p>
        {(['trymed', 'store'] as const).map((v) => (
          <label key={v} className={`flex cursor-pointer gap-3 rounded border p-3 ${ph?.deliveryMode === v ? 'border-brand bg-brand-mint' : 'border-line'}`}>
            <input type="radio" name="deliveryMode" className="mt-1" checked={ph?.deliveryMode === v} onChange={async () => { setMsgM(null); try { await api('/partner/delivery-mode', { method: 'PUT', body: JSON.stringify({ deliveryMode: v }) }); setPh({ ...ph, deliveryMode: v }); setMsgM({ ok: true, text: 'Saved.' }); } catch (x: any) { setMsgM({ ok: false, text: x.message }); } }} />
            <span><span className="block text-sm font-semibold">{v === 'trymed' ? 'Delivery managed by TryMed' : 'Delivery managed by my store'}</span><span className="block text-xs text-muted">{v === 'trymed' ? 'TryMed delivery partners deliver. TryMed keeps the delivery fee.' : 'Your staff deliver and keep the delivery charge. Customers see a "Delivery managed by store" badge. Only the owner can change this.'}</span></span>
          </label>))}
        {note(msgM)}
      </section>

      <form onSubmit={saveRadius} className="card space-y-3 p-4">
        <h2 className="font-bold">Delivery area</h2>
        <p className="text-sm text-muted">Customers within this distance of your store can order from you. Between 500 m and 10 km.</p>
        <div className="flex flex-wrap items-end gap-3">
          <div><label htmlFor="rad" className="text-sm font-medium">Delivery radius (metres)</label><input id="rad" className="input mt-1 w-44" type="number" inputMode="numeric" min={500} max={10000} step={100} required value={radius} onChange={(e) => setRadius(e.target.value)} /></div>
          <div className="flex gap-2 pb-0.5">{[1000, 2000, 3000, 5000].map((m) => <button key={m} type="button" className="btn-outline !px-3" onClick={() => setRadius(String(m))}>{m / 1000} km</button>)}</div>
        </div>
        {note(msgR)}
        <button className="btn-primary">Save delivery area</button>
        <p className="text-xs text-muted">A larger area reaches more customers but means longer rides. Riders are paid by the order, so check what is practical for your store.</p>
      </form>
    </div>
  );
}
