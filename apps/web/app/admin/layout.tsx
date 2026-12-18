'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactNode } from 'react';
import { Banknote, Bike, BookOpen, ClipboardList, Headset, ImageIcon, LayoutDashboard, RotateCcw, Settings, Store, Users, Wallet } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { ADMIN_NAV, ROLE_LABEL } from '@/lib/adminNav';
import { AreaGuard } from '@/components/AreaGuard';

const ICONS: Record<string, any> = { '/admin': LayoutDashboard, '/admin/pharmacies': Store, '/admin/delivery': Bike, '/admin/catalogue': BookOpen, '/admin/photos': ImageIcon, '/admin/orders': ClipboardList, '/admin/refunds': RotateCcw, '/admin/settlements': Wallet, '/admin/cod': Banknote, '/admin/support': Headset, '/admin/settings': Settings, '/admin/staff': Users };

/** Friendly block for admin areas the signed-in staff role cannot use. The API enforces the same rules; this only avoids showing empty, failing pages. */
export default function AdminLayout({ children }: { children: ReactNode }) { return <AreaGuard area="admin"><AdminShell>{children}</AdminShell></AreaGuard>; }

function AdminShell({ children }: { children: ReactNode }) {
  const { user } = useAuth(); const path = usePathname();
  const area = ADMIN_NAV.filter((n) => path === n.href || (n.href !== '/admin' && path.startsWith(n.href + '/'))).sort((a, b) => b.href.length - a.href.length)[0];
  const blocked = user?.role === 'admin' && user.adminRole && area && !area.roles.includes(user.adminRole as any);
  const items = user?.role === 'admin' && user.adminRole ? ADMIN_NAV.filter((n) => n.roles.includes(user.adminRole as any)) : [];
  const current = (href: string) => (href === '/admin' ? path === '/admin' : path === href || path.startsWith(href + '/'));
  const body = blocked ? (
    <div className="card mx-auto mt-6 max-w-md space-y-2 p-6 text-center">
      <h1 className="text-lg font-bold">Not available for your role</h1>
      <p className="text-sm text-muted">{area!.label} is not part of the {ROLE_LABEL[user!.adminRole as keyof typeof ROLE_LABEL]} role. Ask a super admin if you need access.</p>
      <Link className="btn-primary" href="/admin">Back to dashboard</Link>
    </div>
  ) : children;
  if (!items.length) return <>{body}</>;
  return (
    <div className="md:flex md:items-start md:gap-6">
      <nav aria-label="Admin sections" className="mb-4 flex gap-1 overflow-x-auto md:sticky md:top-20 md:mb-0 md:w-52 md:shrink-0 md:flex-col md:overflow-visible">
        {items.map((n) => { const Icon = ICONS[n.href]; const on = current(n.href); return (
          <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-2.5 rounded px-3 py-2 text-sm font-medium ${on ? 'bg-brand-mint font-semibold text-brand' : 'text-charcoal hover:bg-brand-mint/60'}`}>
            {Icon && <Icon size={17} aria-hidden="true" />}{n.label}
          </Link>); })}
      </nav>
      <div key={path} className="page-in min-w-0 flex-1">{body}</div>
    </div>
  );
}
