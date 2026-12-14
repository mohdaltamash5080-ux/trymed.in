'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { dateTime } from '@/lib/format';

type Preview = { count: number; sample: { name: string; strength: string | null; manufacturer: string | null }[]; tooMany: boolean; max: number; needsSuperAdmin: boolean };

export default function BulkCatalogue() {
  const { user } = useRequireAuth();
  const [q, setQ] = useState(''); const [manufacturer, setManufacturer] = useState(''); const [composition, setComposition] = useState(''); const [form, setForm] = useState(''); const [categorySlug, setCategorySlug] = useState(''); const [cats, setCats] = useState<{ slug: string; name: string }[]>([]);
  const [rx, setRx] = useState(false); const [pv, setPv] = useState<Preview | null>(null); const [note, setNote] = useState(''); const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [hist, setHist] = useState<any[]>([]);
  const filter = () => ({ q: q.trim() || undefined, manufacturer: manufacturer.trim() || undefined, composition: composition.trim() || undefined, form: form.trim() || undefined, categorySlug: categorySlug || undefined });
  const loadHist = useCallback(() => api<any[]>('/admin/catalogue/bulk/history').then(setHist).catch(() => {}), []);
  useEffect(() => { if (user) { api<any[]>('/admin/catalogue/categories').then(setCats).catch(() => {}); loadHist(); } }, [user, loadHist]);

  const preview = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg(''); setPv(null); setConfirm(''); setBusy(true);
    try { setPv(await api<Preview>('/admin/catalogue/bulk/preview', { method: 'POST', body: JSON.stringify({ ...filter(), requiresPrescription: rx }) })); }
    catch (e: any) { setErr(e instanceof ApiError && e.status === 403 ? 'Your admin role cannot use this tool.' : e.message); } finally { setBusy(false); }
  };
  const apply = async () => {
    if (!pv) return; setErr(''); setBusy(true);
    try { const r = await api<any>('/admin/catalogue/bulk/apply', { method: 'POST', body: JSON.stringify({ ...filter(), requiresPrescription: rx, expectedCount: pv.count, note, confirm: 'CHANGE' }) }); setMsg(`Changed ${r.changed} medicines. You can undo this below.`); setPv(null); setNote(''); setConfirm(''); loadHist(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const undo = async (id: number) => {
    if (!window.confirm('Put these medicines back to how they were before this change? Anything changed again since is left alone.')) return; setErr(''); setMsg('');
    try { const r = await api<any>(`/admin/catalogue/bulk/${id}/undo`, { method: 'POST', body: '{}' }); setMsg(`Restored ${r.restored} medicines${r.skipped ? `, left ${r.skipped} that were changed again` : ''}.`); loadHist(); } catch (e: any) { setErr(e.message); }
  };
  if (!user) return <div className="skeleton h-40" />;
  const ready = !!pv && pv.count > 0 && !pv.tooMany && note.trim().length >= 10 && confirm === 'CHANGE';

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div><Link href="/admin/catalogue" className="text-sm font-semibold text-brand hover:underline">Back to catalogue</Link><h1 className="mt-1 text-lg font-bold">Change many medicines at once</h1>
        <p className="text-sm text-muted">Set whether a group of medicines needs a prescription. Restricted medicines are never changed. Making medicines over-the-counter can only be done by a super administrator, with a written reason. Every change can be undone.</p></div>
      <form onSubmit={preview} className="card grid gap-3 p-4 md:grid-cols-2" aria-label="Choose medicines">
        <label className="block text-sm">Words in the name, generic name, strength or brand<input className="input mt-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="for example: vitamin c" /></label>
        <label className="block text-sm">Exact composition (optional)<input className="input mt-1" value={composition} onChange={(e) => setComposition(e.target.value)} placeholder="Paracetamol (500mg)" data-testid="bulk-composition" /><span className="mt-0.5 block text-xs text-muted">Matches only this ingredient and strength, never combinations.</span></label>
        <label className="block text-sm">Form contains (optional)<input className="input mt-1" value={form} onChange={(e) => setForm(e.target.value)} placeholder="tablet" /></label>
        <label className="block text-sm">Manufacturer contains<input className="input mt-1" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} /></label>
        <label className="block text-sm">Category<select className="input mt-1" value={categorySlug} onChange={(e) => setCategorySlug(e.target.value)}><option value="">Any category</option>{cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
        <fieldset className="text-sm"><legend className="mb-1">Set these medicines to</legend>
          <label className="mr-4 inline-flex items-center gap-2"><input type="radio" name="rx" checked={!rx} onChange={() => { setRx(false); setPv(null); }} /> Over-the-counter</label>
          <label className="inline-flex items-center gap-2"><input type="radio" name="rx" checked={rx} onChange={() => { setRx(true); setPv(null); }} /> Needs a prescription</label></fieldset>
        <div className="md:col-span-2"><button className="btn-primary" disabled={busy}>Preview the change</button></div>
      </form>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {msg && <p role="status" className="rounded border border-brand/30 bg-brand-mint p-2.5 text-sm font-semibold text-brand">{msg}</p>}
      {pv && (
        <section className="card space-y-3 p-4" aria-label="Preview" data-testid="bulk-preview">
          <p className="font-semibold">{pv.count} {pv.count === 1 ? 'medicine' : 'medicines'} would change to {rx ? 'needing a prescription' : 'over-the-counter'}.</p>
          {pv.tooMany && <p role="alert" className="text-sm text-danger">That is more than {pv.max}. Narrow the filter.</p>}
          {pv.count > 0 && <>
            <ul className="max-h-56 overflow-auto rounded border border-line text-sm">{pv.sample.map((s, i) => <li key={i} className="border-b border-line px-3 py-1.5 last:border-0">{s.name}{s.strength ? ` · ${s.strength}` : ''}{s.manufacturer ? <span className="text-muted"> · {s.manufacturer}</span> : null}</li>)}</ul>
            {pv.count > pv.sample.length && <p className="text-xs text-muted">Showing the first {pv.sample.length}. Read them: the change applies to all {pv.count}.</p>}
            {!rx && <p className="rounded border border-accent/40 bg-accent/10 p-2.5 text-sm">This removes the prescription requirement. Only do it for products your pharmacist has confirmed are sold over the counter.</p>}
            <label className="block text-sm">Why, and who confirmed it (at least 10 characters)<input className="input mt-1" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
            <label className="block text-sm">Type CHANGE to confirm<input className="input mt-1 !w-40" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></label>
            <button className="btn-primary" disabled={!ready || busy} onClick={apply}>Change {pv.count} {pv.count === 1 ? 'medicine' : 'medicines'}</button></>}
        </section>)}
      <section aria-label="Earlier changes"><h2 className="mb-2 font-bold">Earlier changes</h2>
        {hist.length === 0 ? <p className="card p-4 text-sm text-muted">No bulk changes yet.</p> : (
          <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-line text-xs text-muted"><tr><th className="p-2">When</th><th>Who</th><th>Change</th><th>Why</th><th /></tr></thead>
            <tbody>{hist.map((h) => <tr key={h.id} className="border-b border-line align-top last:border-0"><td className="p-2">{dateTime(h.createdAt)}</td><td>{h.by}</td>
              <td>{h.count} to {h.requiresPrescription ? 'prescription' : 'over-the-counter'}<br /><span className="text-xs text-muted">{[h.filter.q, h.filter.manufacturer, h.filter.composition, h.filter.form, h.filter.categorySlug].filter(Boolean).join(' · ')}</span></td><td className="max-w-[16rem] text-xs">{h.note}</td>
              <td className="p-2 text-right">{h.undoneAt ? <span className="text-xs text-muted">Undone</span> : <button className="font-semibold text-brand hover:underline" onClick={() => undo(h.id)}>Undo</button>}</td></tr>)}</tbody></table></div>)}
      </section>
    </div>
  );
}
