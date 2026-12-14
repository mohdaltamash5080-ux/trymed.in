'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bike, ChevronRight, PackageCheck, ReceiptText, ShoppingBag } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { api } from '@/lib/api';
import { slotLabel } from '@/lib/format';

interface Row { id: string; orderNumber: string; status: string; scheduledFor: string | null; pharmacyName: string }
const DONE = ['delivered', 'cancelled', 'delivery_failed', 'refund_initiated', 'refunded'];
const HIDE = ['/checkout', '/admin', '/partner', '/login', '/mfa', '/delivery', '/prescriptions/new'];
const STEPS = ['Placed', 'Packing', 'On the way', 'Delivered'];
/** Which of the four steps an order is on, and what to say about it. */
function stage(r: Row) {
  const s = r.status;
  if (s === 'awaiting_payment') return { step: 0, title: 'Waiting for payment', Icon: ReceiptText };
  if (s === 'prescription_review') return { step: 0, title: 'Pharmacist is checking your prescription', Icon: ReceiptText };
  if (['placed', 'pharmacy_confirmed'].includes(s)) return { step: 0, title: s === 'placed' ? 'Order placed' : 'Pharmacy confirmed your order', Icon: ShoppingBag };
  if (['packing', 'ready_for_pickup'].includes(s)) return { step: 1, title: s === 'packing' ? 'Packing your order' : 'Packed, waiting for the delivery partner', Icon: PackageCheck };
  return { step: 2, title: s === 'out_for_delivery' ? 'Out for delivery' : s === 'picked_up' ? 'Picked up, on the way' : 'Delivery partner assigned', Icon: Bike };
}

/** Follows a customer who has an order in progress: which step it is on (placed, packing, on the way) and a link to track it. */
export function ActiveOrderBar() {
  const path = usePathname(); const { user } = useAuth(); const { count } = useCart();
  const [rows, setRows] = useState<Row[]>([]);
  const customer = !!user && user.role === 'customer';
  const load = useCallback(() => { if (customer) api<Row[]>('/orders').then((r) => setRows(r.filter((o) => !DONE.includes(o.status)))).catch(() => {}); }, [customer]);
  useEffect(() => { if (!customer) { setRows([]); return; } load(); const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 20000); const f = () => load(); window.addEventListener('focus', f); return () => { clearInterval(t); window.removeEventListener('focus', f); }; }, [customer, load, path]);

  const first = rows[0];
  if (!first || HIDE.some((h) => path === h || path.startsWith(h + '/')) || path === `/orders/${first.id}` || /^\/orders\/[^/]+\/pay/.test(path)) return null;
  const { step, title, Icon } = stage(first); const cartBar = count > 0 && !['/cart'].includes(path);
  const when = first.scheduledFor && step === 0 ? ` · Scheduled ${slotLabel(first.scheduledFor, new Date(new Date(first.scheduledFor).getTime() + 3600000).toISOString())}` : '';
  return (
    <>
      <div className="h-20" aria-hidden />
      <div className={`fixed inset-x-3 z-30 md:inset-x-auto md:right-5 md:w-96 ${cartBar ? 'bottom-[calc(9.5rem+env(safe-area-inset-bottom))] md:bottom-[7.5rem]' : 'bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-5'}`} data-testid="active-order-bar">
        <Link href={`/orders/${first.id}`} className="block rounded-lg border border-line bg-white px-4 py-2.5 shadow-lift transition-transform active:scale-[0.99]" aria-label={`Track order ${first.orderNumber}: ${title}`}>
          <span className="flex items-center gap-3">
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-white"><span className="push-ring absolute inset-0 rounded-full bg-brand/30" aria-hidden /><Icon size={18} className="relative" aria-hidden /></span>
            <span className="min-w-0 flex-1 leading-tight"><b className="block truncate text-sm" role="status">{title}</b><span className="block truncate text-xs text-muted">Order {first.orderNumber} · {first.pharmacyName}{when}{rows.length > 1 ? ` · +${rows.length - 1} more` : ''}</span></span>
            <span className="flex items-center text-sm font-bold text-brand">Track <ChevronRight size={18} aria-hidden /></span>
          </span>
          <span className="mt-2 flex gap-1" aria-hidden>{STEPS.map((s, i) => <span key={s} className="min-w-0 flex-1"><span className={`block h-1 rounded-full transition-colors duration-500 ${i <= step ? 'bg-brand' : 'bg-line'}`} /><span className={`mt-0.5 block truncate text-[10px] ${i === step ? 'font-bold text-brand' : 'text-muted'}`}>{s}</span></span>)}</span>
        </Link>
      </div>
    </>
  );
}
