'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileSignature, ExternalLink } from 'lucide-react';
import { api } from '@/lib/api';

interface Agreement { kind: string; version: string; title: string; intro: string; sections: { heading: string; points: string[] }[]; policies: { label: string; href: string }[] }

/** The partner agreement and the "accept to start work" step. Used for pharmacies and delivery partners. */
export function AgreementForm({ kind, canSign = true, onSigned }: { kind: 'pharmacy' | 'delivery'; canSign?: boolean; onSigned: () => void }) {
  const [a, setA] = useState<Agreement | null>(null);
  const [name, setName] = useState(''); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { api<Agreement>(`/agreements/${kind}`).then(setA).catch((e) => setError(e.message)); }, [kind]);
  async function accept(e: React.FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try { await api(`/agreements/${kind}/accept`, { method: 'POST', body: JSON.stringify({ version: a!.version, signedName: name, confirmed: ok }) }); onSigned(); }
    catch (x: any) { setError(x.message); } finally { setBusy(false); }
  }
  if (!a) return <p className="text-sm text-muted" role={error ? 'alert' : undefined}>{error || 'Loading the agreement…'}</p>;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-bold"><FileSignature className="text-brand" /> {a.title}</h1>
        <p className="mt-1 text-sm text-muted">{a.intro}</p>
        <p className="mt-1 text-xs text-muted">Version {a.version}</p>
      </header>
      <div className="card max-h-[55vh] space-y-4 overflow-y-auto p-4 text-sm" tabIndex={0} aria-label="Agreement text">
        {a.sections.map((s, i) => (
          <section key={s.heading}>
            <h2 className="font-bold text-brand-dark">{i + 1}. {s.heading}</h2>
            <ul className="mt-1 list-disc space-y-1 pl-5">{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
          </section>))}
      </div>
      <div className="card p-4 text-sm">
        <p className="font-semibold">Also read, and part of this agreement</p>
        <ul className="mt-1 space-y-1">{a.policies.map((p) => <li key={p.href}><Link href={p.href} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-brand hover:underline">{p.label} <ExternalLink size={12} aria-hidden /></Link></li>)}</ul>
      </div>
      {canSign ? (
        <form onSubmit={accept} className="card space-y-3 p-4">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={ok} onChange={(e) => setOk(e.target.checked)} />
            <span>I have read this agreement and TRYMED’s policies, and I accept them{kind === 'pharmacy' ? ' on behalf of my pharmacy' : ''}.</span>
          </label>
          <label className="block text-sm">
            <span className="font-semibold">Type your full name to sign</span>
            <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required minLength={3} maxLength={120} />
          </label>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <button className="btn-primary w-full" disabled={busy || !ok || name.trim().length < 3}>{busy ? 'Saving…' : kind === 'pharmacy' ? 'Accept and go live' : 'Accept and start work'}</button>
          <p className="text-xs text-muted">We record your name, the date and time, the version and your device address as your signature.</p>
        </form>
      ) : <p className="card p-4 text-sm">Only the pharmacy owner can accept this agreement. Please ask the owner to sign in and accept.</p>}
    </div>
  );
}

/** A reminder for partners who were already working when agreements began. They are not stopped, but are asked to accept. */
export function AgreementBanner({ href }: { href: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded border border-accent/40 bg-accent/10 p-3 text-sm" data-testid="agreement-banner">
      <span>Please read and accept the TRYMED partner agreement.</span>
      <Link href={href} className="btn-outline">Review and accept</Link>
    </div>
  );
}
