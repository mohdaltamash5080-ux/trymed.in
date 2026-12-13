'use client';
import { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { Area, roleHome, wrongAreaFor } from '@/lib/roleHome';

const ROLE_NAME: Record<string, string> = { admin: 'an administrator', customer: 'a customer', pharmacy_owner: 'a pharmacy partner', pharmacist: 'a pharmacy partner', pharmacy_staff: 'a pharmacy partner', delivery_partner: 'a delivery partner' };
const AREA_NAME: Record<Area, string> = { admin: 'the admin panel', partner: 'the pharmacy partner area', delivery: 'the delivery partner app' };

/**
 * One browser holds one sign-in. If someone signed in as an admin opens the pharmacy area (or the reverse), show whose account is active and let them
 * switch, instead of quietly showing the other account's details.
 */
export function AreaGuard({ area, publicPaths = [], children }: { area: Area; publicPaths?: string[]; children: ReactNode }) {
  const { user, loading, logout } = useAuth(); const path = usePathname(); const router = useRouter();
  if (loading || !user || publicPaths.includes(path) || !wrongAreaFor(user.role, area)) return <>{children}</>;
  const home = roleHome(user.role);
  return (
    <div className="card mx-auto mt-6 max-w-md space-y-3 p-6 text-center" role="alert" data-testid="wrong-account">
      <h1 className="text-lg font-bold">You are signed in with a different account</h1>
      <p className="text-sm text-muted">You are signed in as <b className="text-charcoal dark:text-inherit">{user.fullName}</b>, {ROLE_NAME[user.role] ?? 'another kind of user'}. {AREA_NAME[area].replace(/^./, (c) => c.toUpperCase())} needs a different account. This browser keeps one sign-in at a time.</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
        <button className="btn-primary" onClick={async () => { await logout(); router.push(`/login?next=${encodeURIComponent(path)}`); }}>Switch account</button>
        <Link href={home} className="btn-outline">Go to my {user.role === 'admin' ? 'admin panel' : home.startsWith('/partner') ? 'pharmacy dashboard' : home === '/delivery' ? 'delivery app' : 'account'}</Link>
      </div>
    </div>
  );
}
