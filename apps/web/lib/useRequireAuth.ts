'use client';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from './auth';
import { loginPathFor } from './roleHome';

export function useRequireAuth() {
  const { user, loading } = useAuth();
  const router = useRouter(); const path = usePathname();
  // Administrators must pass multi-factor authentication before any admin page loads.
  const needsMfa = !!user && user.role === 'admin' && !!user.mfa && user.mfa !== 'ok' && (path === '/admin' || path.startsWith('/admin/')) && path !== '/admin/mfa';
  // Other accounts that turned two-step sign-in on must enter their code in each session.
  const needsVerify = !!user && user.role !== 'admin' && user.mfa === 'verify' && path !== '/mfa';
  useEffect(() => { if (!loading && !user) router.replace(loginPathFor(path)); else if (needsMfa) router.replace('/admin/mfa'); else if (needsVerify) router.replace('/mfa'); }, [loading, user, needsMfa, needsVerify, router]);
  return { user: needsMfa || needsVerify ? null : user, loading };
}
