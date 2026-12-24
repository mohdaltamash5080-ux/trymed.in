'use client';
import { ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bike, Banknote, UserRound, Wallet } from 'lucide-react';
import { AreaGuard } from '@/components/AreaGuard';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { InstallApp } from '@/components/InstallApp';
import { AgreementBanner, AgreementForm } from '@/components/AgreementForm';

const NAV = [
  { href: '/delivery', label: 'Deliveries', icon: Bike, exact: true },
  { href: '/delivery/earnings', label: 'Earnings', icon: Wallet, exact: false },
  { href: '/delivery/cash', label: 'Cash to hand over', icon: Banknote, exact: false },
  { href: '/delivery/account', label: 'My account', icon: UserRound, exact: false },
];

export function DeliveryArea({ children }: { children: ReactNode }) {
  return <AreaGuard area="delivery" publicPaths={['/delivery/login']}><DeliveryShell>{children}</DeliveryShell></AreaGuard>;
}

/** Left-hand menu for approved delivery partners (a scrolling bar on phones). The sign-in page and the application form stay plain. */
function DeliveryShell({ children }: { children: ReactNode }) {
  const { user } = useAuth(); const path = usePathname();
  const [loaded, setLoaded] = useState(false);
  const [me, setMe] = useState<{ fullName: string; approved: boolean; agreementOk: boolean; reminder: boolean } | null>(null);
  const partner = !!user && user.role === 'delivery_partner';
  const plain = path === '/delivery/login';
  useEffect(() => {
    if (!partner || plain) return;
    api<any>('/delivery/me').then((m) => setMe(m.registered ? { fullName: m.fullName, approved: m.status === 'approved', agreementOk: !!m.agreementOk, reminder: !!m.agreementGrandfathered && !m.agreementSignedAt } : null)).catch(() => setMe(null)).finally(() => setLoaded(true));
  }, [partner, plain]);
  if (partner && !plain && !loaded) return null;
  if (!partner || plain || !me?.approved) return <><div className="mb-3"><InstallApp tone="light" /></div>{children}</>;
  if (!me.agreementOk) return <AgreementForm kind="delivery" onSigned={() => window.location.assign('/delivery')} />;
  return (
    <div className="md:flex md:items-start md:gap-6">
      <nav aria-label="Delivery sections" className="mb-4 flex gap-1 overflow-x-auto md:sticky md:top-20 md:mb-0 md:w-56 md:shrink-0 md:flex-col md:overflow-visible">
        <p className="hidden truncate px-3 pb-2 text-xs font-semibold text-muted md:block">{me.fullName}</p>
        {NAV.map((n) => { const on = n.exact ? path === n.href : path === n.href || path.startsWith(n.href + '/'); const Icon = n.icon; return (
          <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-2.5 rounded px-3 py-2 text-sm font-medium ${on ? 'bg-brand-mint font-semibold text-brand' : 'text-charcoal hover:bg-brand-mint/60'}`}>
            <Icon size={17} aria-hidden="true" />{n.label}
          </Link>); })}
        <div className="hidden px-3 pt-3 md:block"><InstallApp tone="light" /></div>
      </nav>
      <div key={path} className="page-in min-w-0 flex-1">{me.reminder && path !== '/delivery/agreement' && <AgreementBanner href="/delivery/agreement" />}{children}</div>
    </div>
  );
}
