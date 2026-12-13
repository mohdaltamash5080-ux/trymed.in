'use client';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { PHARMACY_ROLES } from '@/lib/roleHome';

/** Apply flow: sign in first, then the application, then (after the admin approves) the dashboard. */
export function PartnerCta() {
  const { user, loading } = useAuth();
  if (loading) return <div className="skeleton mt-4 h-10 w-64" />;
  const partner = !!user && PHARMACY_ROLES.includes(user.role);
  const blocked = !!user && (user.role === 'admin' || user.role === 'delivery_partner');
  return (
    <div className="mt-4">
      <ol className="mb-4 space-y-1 text-sm">
        <li><b>1. Create an account or log in.</b> Use an email or mobile number you can access, because you will log in with it later.</li>
        <li><b>2. Fill in the application</b> with your licence, pharmacist and store details.</li>
        <li><b>3. Wait for approval.</b> After trymed verifies you, log in to add stock and receive orders. Until then your dashboard shows the status.</li>
      </ol>
      {partner ? <Link href="/partner/dashboard" className="btn-primary">Open my pharmacy dashboard</Link>
        : blocked ? <p className="rounded border border-accent/40 bg-accent/10 p-3 text-sm">You are signed in as {user!.fullName} ({user!.role === 'admin' ? 'administrator' : 'delivery partner'}). To apply or log in as a pharmacy, <Link href="/login?next=/partner/register" className="font-semibold text-brand underline">log in with a pharmacy account</Link>.</p>
        : user ? <div className="flex flex-wrap gap-2"><Link href="/partner/register" className="btn-primary">Start application</Link><Link href="/partner/dashboard" className="btn-outline">Check my application</Link></div>
        : <div className="flex flex-wrap gap-2"><Link href="/login?next=/partner/register" className="btn-primary">Log in or sign up to apply</Link><Link href="/login?next=/partner/dashboard" className="btn-outline">Already approved? Pharmacy login</Link></div>}
    </div>
  );
}
