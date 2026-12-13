'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { ORDER_STATUS, rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { CountUp } from '@/components/motion';

// Rupee amounts count up in whole rupees and land on the exact figure.
const money = (target: number) => (n: number) => rupees(n >= target ? target : Math.round(n / 100) * 100);
// A number tile counts up from zero when it appears; text values (like "12 min" or "—") are shown as they are. Tiles settle in one after another.
let tileNo = 0;
const Tile = ({ label, value, href, num, fmt, suffix }: { label: string; value?: React.ReactNode; href?: string; num?: number; fmt?: (n: number) => string; suffix?: string }) => {
  const i = tileNo++ % 12;
  const shown = num != null ? <><CountUp value={num} format={fmt} />{suffix}</> : value;
  const inner = <><p className="text-xs text-muted">{label}</p><p className="mt-0.5 text-2xl font-extrabold">{shown}</p></>;
  const cls = 'rise card block p-3';
  return href ? <Link href={href} style={{ '--i': i } as any} className={`${cls} transition-[border-color,transform] hover:-translate-y-0.5 hover:border-brand`}>{inner}</Link> : <div style={{ '--i': i } as any} className={cls}>{inner}</div>;
};

export default function AdminDashboard() {
  const { user } = useRequireAuth(); const [days, setDays] = useState(7); const [a, setA] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { if (!user) return; setA(null); api(`/admin/analytics?days=${days}`).then(setA).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Administrator access required' : e.message)); }, [user, days]);
  if (!user || !a) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-60" />;
  tileNo = 0; const t = a.totals; const max = Math.max(1, ...a.byDay.map((d: any) => d.orders)); const o = a.operations;
  const rate = t.orders ? Math.round((t.cancelledOrFailed / t.orders) * 100) : null;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-lg font-bold">Dashboard</h1>
        <label className="text-sm">Period <select className="input !inline-block !w-auto" value={days} onChange={(e) => setDays(+e.target.value)}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label></div>
      {a.demoData && <p className="rounded bg-brand-mint p-2 text-xs text-brand">This environment contains fictional demonstration pharmacies and test orders. Figures below are real counts of that test data.</p>}
      <section aria-label="Needs attention"><h2 className="mb-2 text-sm font-bold">Needs attention</h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Tile label="Pharmacies awaiting review" num={o.pharmaciesAwaitingReview} href="/admin/pharmacies" /><Tile label="Delivery partners awaiting review" num={o.partnersAwaitingReview} href="/admin/delivery" />
          <Tile label="Refunds to process" num={o.refundsPending} href="/admin/refunds" /><Tile label="Open support tickets" num={o.openTickets} href="/admin/support" />
          <Tile label="Orders in progress" num={o.ordersInProgress} href="/admin/orders" /><Tile label="Ready, no partner yet" num={o.awaitingPartner} href="/admin/orders" /><Tile label="Partners online" num={o.partnersOnline} href="/admin/delivery" />
        </div></section>
      <section aria-label="Performance"><h2 className="mb-2 text-sm font-bold">Last {a.days} days</h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Tile label="Orders placed" num={t.orders} /><Tile label="Delivered" num={t.delivered} /><Tile label="Delivered order value" num={Number(t.deliveredValuePaise)} fmt={money(Number(t.deliveredValuePaise))} />
          <Tile label="Delivery + platform fees (delivered)" num={Number(t.feesPaise)} fmt={money(Number(t.feesPaise))} /><Tile label="Cancelled or failed" value={rate == null ? '—' : `${rate}%`} />
          <Tile label="Avg. time to deliver" value={t.avgDeliveryMinutes == null ? '—' : `${t.avgDeliveryMinutes} min`} /><Tile label="Online / COD orders" value={`${t.online} / ${t.cod}`} /></div></section>
      <section className="rise card p-4" style={{ ["--i" as any]: 6 }} aria-label="Orders per day"><h2 className="text-sm font-bold">Orders per day</h2>
        <div className="mt-3 flex h-32 items-end gap-1" role="img" aria-label={`Orders per day over the last ${a.days} days`}>{a.byDay.map((d: any, idx: number) => <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end" title={`${d.day}: ${d.orders} orders`}><span className="text-[10px] text-muted">{d.orders || ''}</span><div className="bar-grow w-full rounded-t bg-brand" style={{ '--i': idx, height: `${(d.orders / max) * 100}%`, minHeight: d.orders ? 2 : 0 } as any} /></div>)}</div>
        <div className="mt-1 flex justify-between text-[10px] text-muted"><span>{a.byDay[0].day}</span><span>{a.byDay[a.byDay.length - 1].day}</span></div></section>
      <div className="grid gap-3 md:grid-cols-3">
        <section className="rise card p-4" style={{ ["--i" as any]: 7 }}><h2 className="text-sm font-bold">Orders by status</h2><ul className="mt-2 space-y-1 text-sm">{a.byStatus.length === 0 ? <li className="text-muted">No orders yet.</li> : a.byStatus.map((s: any) => <li key={s.status} className="flex justify-between"><span>{ORDER_STATUS[s.status] ?? s.status}</span><b>{s.count}</b></li>)}</ul></section>
        <section className="rise card p-4" style={{ ["--i" as any]: 8 }}><h2 className="text-sm font-bold">Top pharmacies (delivered)</h2><ul className="mt-2 space-y-1 text-sm">{a.topPharmacies.length === 0 ? <li className="text-muted">No deliveries yet.</li> : a.topPharmacies.map((p: any) => <li key={p.name} className="flex justify-between gap-2"><span className="truncate">{p.name}</span><b>{p.orders}</b></li>)}</ul></section>
        <section className="rise card p-4" style={{ ["--i" as any]: 9 }}><h2 className="text-sm font-bold">Top products (units delivered)</h2><ul className="mt-2 space-y-1 text-sm">{a.topProducts.length === 0 ? <li className="text-muted">No deliveries yet.</li> : a.topProducts.map((p: any) => <li key={p.name} className="flex justify-between gap-2"><span className="truncate">{p.name}</span><b>{p.units}</b></li>)}</ul></section>
      </div>
    </div>
  );
}
