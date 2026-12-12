'use client';
import Link from 'next/link';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { useTheme } from '@/lib/theme';
import { ThemeChoice } from '@/components/ThemeChoice';

export default function Settings() {
  const { user } = useRequireAuth();
  const { mode, setMode } = useTheme();
  if (!user) return <div className="skeleton h-40" />;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-xl font-bold">Settings</h1>
      <section className="card p-4" aria-labelledby="appearance">
        <h2 id="appearance" className="font-bold">Appearance</h2>
        <p className="mt-1 text-sm text-muted">Choose how TRYMED looks. It is saved to your account, so it is the same on every phone or computer you sign in on.</p>
        <div className="mt-3"><ThemeChoice value={mode} onChange={setMode} /></div>
        <p role="status" className="mt-2 text-xs text-muted">Saved: {mode === 'system' ? 'Default (follows your device)' : mode === 'light' ? 'Light' : 'Dark'}.</p>
      </section>
      <p className="text-sm"><Link href="/account" className="font-semibold text-brand underline">Back to my account</Link></p>
    </div>
  );
}
