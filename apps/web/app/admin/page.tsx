'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { ORDER_STATUS, rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

const Tile = ({ label, value, href }: { label: string; value: React.ReactNode; href?: string }) => {
  const inner = <><p className="text-xs text-muted">{label}</p><p className="mt-0.5 text-2xl font-extrabold">{value}</p></>;
  return href ? <Link href={href} className="card block p-3 hover:border-brand">{inner}</Link> : <div className="card p-3">{inner}</div>;
};

export default function AdminDashboard() {
  const { user } = useRequireAuth(); const [days, setDays] = useState(7); const [a, setA] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { if (!user) return; setA(null); api(`/admin/analytics?days=${days}`).then(setA).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Administrator access required' : e.message)); }, [user, days]);
  if (!user || !a) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-60" />;
  const t = a.totals; const max = Math.max(1, ...a.byDay.map((d: any) => d.orders)); const o = a.operations;
  const rate = t.orders ? Math.round((t.cancelledOrFailed / t.orders) * 100) : null;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-lg font-bold">Dashboard</h1>
        <label className="text-sm">Period <select className="input !inline-block !w-auto" value={days} onChange={(e) => setDays(+e.target.value)}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label></div>
      {a.demoData && <p className="rounded bg-brand-mint p-2 text-xs text-brand">This environment contains fictional demonstration pharmacies and test orders. Figures below are real counts of that test data.</p>}
      <section aria-label="Needs attention"><h2 className="mb-2 text-sm font-bold">Needs attention</h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Tile label="Pharmacies awaiting review" value={o.pharmaciesAwaitingReview} href="/admin/pharmacies" /><Tile label="Delivery partners awaiting review" value={o.partnersAwaitingReview} href="/admin/delivery" />
          <Tile label="Refunds to process" value={o.refundsPending} href="/admin/refunds" /><Tile label="Open support tickets" value={o.openTickets} href="/admin/support" />
          <Tile label="Orders in progress" value={o.ordersInProgress} href="/admin/orders" /><Tile label="Ready, no partner yet" value={o.awaitingPartner} href="/admin/orders" /><Tile label="Partners online" value={o.partnersOnline} href="/admin/delivery" />
        </div></section>
      <section aria-label="Performance"><h2 className="mb-2 text-sm font-bold">Last {a.days} days</h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Tile label="Orders placed" value={t.orders} /><Tile label="Delivered" value={t.delivered} /><Tile label="Delivered order value" value={rupees(Number(t.deliveredValuePaise))} />
          <Tile label="Delivery + platform fees (delivered)" value={rupees(Number(t.feesPaise))} /><Tile label="Cancelled or failed" value={rate == null ? '—' : `${rate}%`} />
          <Tile label="Avg. time to deliver" value={t.avgDeliveryMinutes == null ? '—' : `${t.avgDeliveryMinutes} min`} /><Tile label="Online / COD orders" value={`${t.online} / ${t.cod}`} /></div></section>
      <section className="card p-4" aria-label="Orders per day"><h2 className="text-sm font-bold">Orders per day</h2>
        <div className="mt-3 flex h-32 items-end gap-1" role="img" aria-label={`Orders per day over the last ${a.days} days`}>{a.byDay.map((d: any) => <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end" title={`${d.day}: ${d.orders} orders`}><span className="text-[10px] text-muted">{d.orders || ''}</span><div className="w-full rounded-t bg-brand" style={{ height: `${(d.orders / max) * 100}%`, minHeight: d.orders ? 2 : 0 }} /></div>)}</div>
        <div className="mt-1 flex justify-between text-[10px] text-muted"><span>{a.byDay[0].day}</span><span>{a.byDay[a.byDay.length - 1].day}</span></div></section>
      <div className="grid gap-3 md:grid-cols-3">
        <section className="card p-4"><h2 className="text-sm font-bold">Orders by status</h2><ul className="mt-2 space-y-1 text-sm">{a.byStatus.length === 0 ? <li className="text-muted">No orders yet.</li> : a.byStatus.map((s: any) => <li key={s.status} className="flex justify-between"><span>{ORDER_STATUS[s.status] ?? s.status}</span><b>{s.count}</b></li>)}</ul></section>
        <section className="card p-4"><h2 className="text-sm font-bold">Top pharmacies (delivered)</h2><ul className="mt-2 space-y-1 text-sm">{a.topPharmacies.length === 0 ? <li className="text-muted">No deliveries yet.</li> : a.topPharmacies.map((p: any) => <li key={p.name} className="flex justify-between gap-2"><span className="truncate">{p.name}</span><b>{p.orders}</b></li>)}</ul></section>
        <section className="card p-4"><h2 className="text-sm font-bold">Top products (units delivered)</h2><ul className="mt-2 space-y-1 text-sm">{a.topProducts.length === 0 ? <li className="text-muted">No deliveries yet.</li> : a.topProducts.map((p: any) => <li key={p.name} className="flex justify-between gap-2"><span className="truncate">{p.name}</span><b>{p.units}</b></li>)}</ul></section>
      </div>
    </div>
  );
}
