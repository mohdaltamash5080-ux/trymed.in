'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, ShoppingBag } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { freeDeliveryProgress, useDeliveryTerms } from '@/lib/deliveryTerms';
import { rupees } from '@/lib/format';
import { Tween } from './motion';

const HIDE = ['/cart', '/checkout', '/admin', '/partner', '/login', '/mfa', '/delivery', '/prescriptions/new'];

/** A bar that follows the customer while they shop: what is in the cart, and how far they are from free delivery. */
export function CartBar() {
  const path = usePathname(); const { user } = useAuth(); const { items, count } = useCart(); const terms = useDeliveryTerms();
  if (!count || HIDE.some((h) => path === h || path.startsWith(h + '/')) || /^\/orders\/[^/]+\/pay/.test(path)) return null;
  if (user && user.role !== 'customer') return null;
  // Delivery is free per pharmacy order, so measure the pharmacy with the most items in the cart.
  const perPharmacy = Object.values(items.reduce<Record<string, number>>((g, i) => ((g[i.pharmacyId] = (g[i.pharmacyId] ?? 0) + (i.requiresPrescription ? 0 : i.pricePaise * i.qty)), g), {}));
  const best = Math.max(0, ...perPharmacy);
  const readyCount = items.filter((i) => !i.requiresPrescription).reduce((n, i) => n + i.qty, 0);
  const rxOnly = readyCount === 0;
  const prog = freeDeliveryProgress(terms, best);
  return (
    <>
      <div className="h-16" aria-hidden />
      <div className="fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 md:inset-x-auto md:bottom-5 md:right-5 md:w-96" data-testid="cart-bar">
        <Link href="/cart" className="block rounded-lg bg-brand-dark px-4 py-2.5 text-white shadow-lift ring-1 ring-white/40 transition-transform active:scale-[0.99]" aria-label={`View cart, ${count} ${count === 1 ? 'item' : 'items'}`}>
          {prog && !rxOnly && <p className="mb-1.5 text-xs font-medium">{prog.unlocked ? 'Free delivery unlocked' : `Add ${rupees(prog.left)} more for free delivery`}</p>}
          {prog && !rxOnly && <div className="mb-2 h-1 overflow-hidden rounded-full bg-white/25" role="progressbar" aria-valuenow={prog.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to free delivery"><div className="h-full rounded-full bg-white transition-[width] duration-300" style={{ width: `${prog.pct}%` }} /></div>}
          <span className="flex items-center gap-3">
            <ShoppingBag size={20} aria-hidden />
            <span className="min-w-0 flex-1 text-sm leading-tight"><b>{count} {count === 1 ? 'item' : 'items'}</b>{!rxOnly && <span className="ml-2 opacity-90"><Tween value={best} format={(n) => rupees(Math.round(n))} /></span>}{rxOnly && <span className="block text-xs opacity-90">Needs a prescription. Upload it at checkout.</span>}</span>
            <span className="flex items-center text-sm font-bold">View cart <ChevronRight size={18} aria-hidden /></span>
          </span>
        </Link>
      </div>
    </>
  );
}
