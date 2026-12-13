'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Truck, Home, Package, Search, ShoppingCart, User } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { useBump } from './motion';

const HIDE = ['/admin', '/partner', '/login', '/mfa', '/checkout'];

/** App-style tab bar for phones (hidden on larger screens and in staff areas). */
export function BottomNav() {
  const path = usePathname(); const { user } = useAuth(); const { count } = useCart(); const bump = useBump(count);
  if (HIDE.some((h) => path === h || path.startsWith(h + '/')) || /^\/orders\/[^/]+\/pay/.test(path)) return null;
  if (user && !['customer', 'delivery_partner'].includes(user.role)) return null; // pharmacy and admin staff use the dashboards
  const tabs = user?.role === 'delivery_partner'
    ? [{ href: '/delivery', label: 'Deliveries', icon: Truck }, { href: '/account', label: 'Account', icon: User }]
    : [{ href: '/', label: 'Home', icon: Home }, { href: '/search', label: 'Search', icon: Search }, { href: '/cart', label: 'Cart', icon: ShoppingCart, badge: count }, { href: '/orders', label: 'Orders', icon: Package }, { href: user ? '/account' : '/login', label: user ? 'Account' : 'Sign in', icon: User }];
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="flex">{tabs.map((t) => { const on = t.href === '/' ? path === '/' : path === t.href || path.startsWith(t.href + '/'); const Icon = t.icon;
        return (<li key={t.href} className="flex-1"><Link href={t.href} aria-current={on ? 'page' : undefined} className={`relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors active:scale-95 ${on ? 'tab-on text-brand' : 'text-muted'}`}>
          <span className="tab-bar absolute left-1/2 top-0 h-[3px] w-8 -translate-x-1/2 rounded-b bg-brand" aria-hidden />
          <Icon size={22} aria-hidden className={`tab-icon ${'badge' in t && bump ? 'bump' : ''}`} />{t.label}
          {'badge' in t && (t.badge as number) > 0 && <span className="absolute right-[28%] top-1.5 min-w-[18px] rounded-full bg-accent-text px-1 text-center text-[10px] font-bold leading-[18px] text-white"><span className="sr-only">{t.badge} items in cart</span><span aria-hidden>{t.badge}</span></span>}
        </Link></li>); })}</ul>
    </nav>
  );
}
