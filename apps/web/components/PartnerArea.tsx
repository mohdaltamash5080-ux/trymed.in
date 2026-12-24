'use client';
import { ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ClipboardList, FileText, LayoutDashboard, PhoneCall, Package, Store, Wallet } from 'lucide-react';
import { AreaGuard } from '@/components/AreaGuard';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { PHARMACY_ROLES } from '@/lib/roleHome';
import { InstallApp } from '@/components/InstallApp';
import { AgreementBanner, AgreementForm } from '@/components/AgreementForm';

const NAV: { href: string; label: string; icon: any; approvedOnly: boolean; pharmacistOnly?: boolean }[] = [
  { href: '/partner/dashboard', label: 'Dashboard', icon: LayoutDashboard, approvedOnly: false },
  { href: '/partner/inventory', label: 'Inventory', icon: Package, approvedOnly: false },
  { href: '/partner/orders', label: 'Orders', icon: ClipboardList, approvedOnly: true },
  { href: '/partner/prescriptions', label: 'Prescriptions', icon: FileText, approvedOnly: true, pharmacistOnly: true },
  { href: '/partner/callbacks', label: 'Callback requests', icon: PhoneCall, approvedOnly: true, pharmacistOnly: true },
  { href: '/partner/store', label: 'Timings and delivery area', icon: Store, approvedOnly: true },
  { href: '/partner/settlements', label: 'Settlements', icon: Wallet, approvedOnly: true },
];

export function PartnerArea({ children }: { children: ReactNode }) {
  return <AreaGuard area="partner" publicPaths={['/partner', '/partner/login']}><PartnerShell>{children}</PartnerShell></AreaGuard>;
}

/** Left-hand menu for signed-in pharmacy staff. The landing page and the application form stay full width. */
function PartnerShell({ children }: { children: ReactNode }) {
  const { user } = useAuth(); const path = usePathname();
  const [pharmacy, setPharmacy] = useState<{ name: string; approved: boolean; agreementOk: boolean; owner: boolean; reminder: boolean } | null>(null);
  const staff = !!user && PHARMACY_ROLES.includes(user.role as any);
  const plain = path === '/partner' || path.startsWith('/partner/register') || path === '/partner/login';
  useEffect(() => {
    if (!staff || plain) return;
    api<any>('/partner/me').then((m) => setPharmacy({ name: m.pharmacy?.name ?? '', approved: m.pharmacy?.status === 'approved', agreementOk: !!m.pharmacy?.agreementOk, owner: m.staffRole === 'owner', reminder: !!m.pharmacy?.agreementGrandfathered && !m.pharmacy?.agreementSignedAt })).catch(() => setPharmacy(null));
  }, [staff, plain]);
  if (!staff || plain) return <>{children}</>;
  // Once approved, a pharmacy accepts the partner agreement before it can start work.
  if (pharmacy?.approved && !pharmacy.agreementOk) return <AgreementForm kind="pharmacy" canSign={pharmacy.owner} onSigned={() => window.location.assign('/partner/dashboard')} />;
  const items = NAV.filter((n) => (!n.approvedOnly || pharmacy?.approved) && (!n.pharmacistOnly || user?.role === 'pharmacist'));
  return (
    <div className="md:flex md:items-start md:gap-6">
      <nav aria-label="Pharmacy sections" className="mb-4 flex gap-1 overflow-x-auto md:sticky md:top-20 md:mb-0 md:w-56 md:shrink-0 md:flex-col md:overflow-visible">
        {pharmacy?.name && <p className="hidden truncate px-3 pb-2 text-xs font-semibold text-muted md:block">{pharmacy.name}</p>}
        {items.map((n) => { const on = path === n.href || path.startsWith(n.href + '/'); const Icon = n.icon; return (
          <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-2.5 rounded px-3 py-2 text-sm font-medium ${on ? 'bg-brand-mint font-semibold text-brand' : 'text-charcoal hover:bg-brand-mint/60'}`}>
            <Icon size={17} aria-hidden="true" />{n.label}
          </Link>); })}
        <div className="hidden px-3 pt-3 md:block"><InstallApp tone="light" /></div>
      </nav>
      <div key={path} className="page-in min-w-0 flex-1">{pharmacy?.reminder && path !== '/partner/agreement' && <AgreementBanner href="/partner/agreement" />}{children}</div>
    </div>
  );
}
