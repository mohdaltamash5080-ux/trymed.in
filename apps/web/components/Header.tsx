'use client';
import Link from 'next/link';
import { ThemeToggle } from './ThemeToggle';
import { ADMIN_NAV } from '@/lib/adminNav';
import { usePathname } from 'next/navigation';
import { ChevronDown, Headphones, MapPin, ShoppingCart, User } from 'lucide-react';
import { Logo } from './Logo';
import { SearchBar } from './SearchBar';
import { useLocation } from '@/lib/location';
import { useCart } from '@/lib/cart';
import { useAuth } from '@/lib/auth';
import { Bell } from './Bell';

export function Header() {
  const { loc, setModalOpen, etaMinutes, loading } = useLocation();
  const { count } = useCart();
  const { user } = useAuth();
  const pathname = usePathname();
  const staffArea = pathname.startsWith('/partner/') || pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/delivery');

  if (staffArea) return (
    <header className="sticky top-0 z-30 border-b border-line bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
        <Logo />
        <span className="rounded bg-brand-mint px-2 py-0.5 text-xs font-semibold text-brand">{pathname.startsWith('/admin') ? 'Admin' : pathname.startsWith('/delivery') ? 'Delivery partner' : 'Pharmacy partner'}</span>
        {pathname.startsWith('/admin') && user?.role === 'admin' && user.adminRole && <nav className="order-last flex w-full gap-1 overflow-x-auto text-sm md:order-none md:w-auto" aria-label="Admin sections">{ADMIN_NAV.filter((n) => n.roles.includes(user.adminRole!)).map((n) => <Link key={n.href} href={n.href} className="btn-ghost !px-2">{n.label}</Link>)}</nav>}
        <nav className="ml-auto flex items-center gap-1" aria-label="Account">
          <ThemeToggle />
          <Link href="/" className="btn-ghost !px-2">Customer site</Link>
          <Bell />
          {user && <Link href="/account" className="btn-ghost !px-2"><User size={18} />{user.fullName.split(' ')[0]}</Link>}
        </nav>
      </div>
    </header>
  );

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5">
        <Logo />
        <button onClick={() => setModalOpen(true)} className="flex min-w-0 max-w-[220px] flex-col text-left leading-tight">
          <span className="sr-only">Change delivery location. Currently: </span>
          <span className="text-sm font-bold text-accent-text">
            {etaMinutes ? `${etaMinutes} min` : loading ? 'Checking…' : 'Delivery time'}
            <span className="ml-1 text-[10px] font-medium text-muted">estimate</span>
          </span>
          <span className="flex items-center gap-1 truncate text-xs text-charcoal">
            <MapPin size={12} className="shrink-0 text-brand" />
            <span className="truncate">{loc ? loc.label : 'Select location'}</span>
            <ChevronDown size={12} className="shrink-0" />
          </span>
        </button>
        <div className="order-last w-full md:order-none md:max-w-xl md:flex-1"><SearchBar /></div>
        <nav className="ml-auto flex items-center gap-1" aria-label="Account">
          <Link href="/info/help-centre" className="btn-ghost hidden !px-2 lg:inline-flex"><Headphones size={18} /> Support</Link>
          {user
            ? <Link href="/account" className="btn-ghost !px-2"><User size={18} aria-hidden /><span className="sr-only sm:not-sr-only">{user.fullName.split(' ')[0]}</span></Link>
            : <Link href="/login" className="btn-ghost !px-2"><User size={18} aria-hidden /><span className="sr-only sm:not-sr-only">Login</span></Link>}
          <Bell />
          <ThemeToggle />
          <Link href="/cart" className="btn-primary relative !px-3" aria-label={`Cart, ${count} items`}>
            <ShoppingCart size={18} /><span className="hidden sm:inline">Cart</span>
            {count > 0 && <span className="ml-0.5 rounded bg-white px-1.5 text-xs font-bold text-brand">{count}</span>}
          </Link>
        </nav>
      </div>
    </header>
  );
}
