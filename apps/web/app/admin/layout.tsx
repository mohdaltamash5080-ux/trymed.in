'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactNode } from 'react';
import { useAuth } from '@/lib/auth';
import { ADMIN_NAV, ROLE_LABEL } from '@/lib/adminNav';

/** Friendly block for admin areas the signed-in staff role cannot use. The API enforces the same rules; this only avoids showing empty, failing pages. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth(); const path = usePathname();
  const area = ADMIN_NAV.filter((n) => path === n.href || (n.href !== '/admin' && path.startsWith(n.href + '/'))).sort((a, b) => b.href.length - a.href.length)[0];
  if (user?.role === 'admin' && user.adminRole && area && !area.roles.includes(user.adminRole as any)) {
    return (
      <div className="card mx-auto mt-6 max-w-md space-y-2 p-6 text-center">
        <h1 className="text-lg font-bold">Not available for your role</h1>
        <p className="text-sm text-muted">{area.label} is not part of the {ROLE_LABEL[user.adminRole as keyof typeof ROLE_LABEL]} role. Ask a super admin if you need access.</p>
        <Link className="btn-primary" href="/admin">Back to dashboard</Link>
      </div>
    );
  }
  return <>{children}</>;
}
