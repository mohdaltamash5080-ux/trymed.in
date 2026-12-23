'use client';
import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Bike, KeyRound, Store } from 'lucide-react';
import { api } from '@/lib/api';
import { LiveMap } from './LiveMap';
import { DeliveryChat } from './DeliveryChat';

export function OrderTracking({ orderId, onStatus }: { orderId: string; onStatus?: () => void }) {
  const [t, setT] = useState<any>(null); const [live, setLive] = useState(false);
  const load = useCallback(() => api(`/orders/${orderId}/tracking`).then(setT).catch(() => {}), [orderId]);
  useEffect(() => {
    load();
    const poll = setInterval(load, 10000); // fallback when the live connection is unavailable
    // Live socket only where one is reachable on the same site (NEXT_PUBLIC_WS_URL). Hosts that cannot proxy WebSockets
    // (e.g. Vercel in front of a separate API host) leave it unset and tracking refreshes by polling instead.
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || (process.env.NODE_ENV !== 'production' ? 'http://localhost:4000' : '');
    if (!wsUrl) return () => clearInterval(poll);
    const s = io(`${wsUrl}/live`, { withCredentials: true, transports: ['websocket', 'polling'] });
    s.on('connect', () => { setLive(true); s.emit('watch', orderId); });
    s.on('disconnect', () => setLive(false));
    s.on('location', (p: any) => setT((cur: any) => cur && { ...cur, partner: cur.partner && { ...cur.partner, lat: p.lat, lng: p.lng, updatedAt: p.at } }));
    s.on('status', () => { load(); onStatus?.(); });
    return () => { clearInterval(poll); s.close(); };
  }, [orderId, load, onStatus]);
  if (!t) return null;
  if (t.storeDelivery) return (
    <section className="card space-y-3 p-4" aria-label="Delivery by the store">
      <h2 className="flex items-center gap-2 font-bold"><Store size={18} className="text-brand" /> {t.storeDelivery.name} delivers this order</h2>
      <p className="text-sm text-muted">{t.status === 'out_for_delivery' ? 'Your order is on its way with the store\'s delivery person.' : 'Your order is packed and the store will send it out shortly.'} Live tracking is not available for store deliveries.</p>
      {t.storeDelivery.phone && <p className="text-sm">Store phone: <a className="font-semibold text-brand hover:underline" href={`tel:${t.storeDelivery.phone}`}>{t.storeDelivery.phone}</a></p>}
      {t.deliveryCode && (
        <div className="rounded border border-brand/30 bg-brand-mint p-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-brand"><KeyRound size={16} /> Delivery code</p>
          <p className="text-2xl font-extrabold tracking-[0.3em]">{t.deliveryCode}</p>
          <p className="text-xs text-muted">Tell this code to the delivery person only when you have your medicines in hand. Never share it earlier or over a call.</p>
        </div>)}
    </section>);
  if (!t.partner) return null;
  const p = t.partner;
  return (
    <section className="card space-y-3 p-4" aria-label="Delivery tracking">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold"><Bike size={18} className="text-brand" /> {p.firstName} is delivering your order</h2>
        <span className="text-xs text-muted">{live ? 'Live' : 'Updating every 10 seconds'}</span>
      </div>
      {t.etaMinutes != null && <p className="text-sm"><b className="text-accent-text">About {t.etaMinutes} min</b> <span className="text-muted">· estimate from the partner's last position, not a guarantee</span></p>}
      {/* The map opens once the partner has picked the order up, and is gone when the order is delivered. */}
      {['picked_up', 'out_for_delivery'].includes(t.status)
        ? (p.lat != null ? <LiveMap pharmacy={t.pharmacy} drop={t.drop} partner={{ lat: p.lat, lng: p.lng }} updatedAt={p.updatedAt} /> : <p className="text-sm text-muted">Waiting for the partner's location.</p>)
        : <p className="text-sm text-muted">{p.firstName} is on the way to {t.pharmacy.name} to pick up your order. The live map opens as soon as it is picked up.</p>}
      {p.canChat && <DeliveryChat base={`/orders/${orderId}/chat`} phone={p.phone} otherName={p.firstName} />}
      {t.deliveryCode && (
        <div className="rounded border border-brand/30 bg-brand-mint p-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-brand"><KeyRound size={16} /> Delivery code</p>
          <p className="text-2xl font-extrabold tracking-[0.3em]">{t.deliveryCode}</p>
          <p className="text-xs text-muted">Tell this code to the partner only when you have your medicines in hand. Never share it earlier or over a call.</p>
        </div>)}
    </section>
  );
}
