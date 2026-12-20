'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/useRequireAuth';

const EMPTY = { name: '', brand: '', genericName: '', manufacturer: '', composition: '', strength: '', packSize: '', storage: '', categorySlug: '', requiresPrescription: false, isRestricted: false, requiresColdChain: false };
type Form = typeof EMPTY;

export default function AdminCatalogue() {
  const { user } = useRequireAuth(); const [q, setQ] = useState(''); const [inactive, setInactive] = useState(false);
  const [rows, setRows] = useState<any[] | null>(null); const [cats, setCats] = useState<any[]>([]); const [f, setF] = useState<Form>(EMPTY); const [editId, setEditId] = useState<string | null>(null);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [formOpen, setFormOpen] = useState(false);
  const load = useCallback(() => api<any[]>(`/admin/catalogue?q=${encodeURIComponent(q)}${inactive ? '&inactive=true' : ''}`).then(setRows).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Your admin role cannot manage the catalogue.' : e.message)), [q, inactive]);
  useEffect(() => { if (user) { api<any[]>('/admin/catalogue/categories').then((c) => { setCats(c); setF((x) => (x.categorySlug ? x : { ...x, categorySlug: c[0]?.slug ?? '' })); }).catch(() => {}); } }, [user]);
  useEffect(() => { if (user) { const t = setTimeout(load, 200); return () => clearTimeout(t); } }, [user, load]);

  const edit = (r: any) => { setFormOpen(true); setEditId(r.id); setMsg(''); setErr(''); setF({ name: r.name, brand: r.brand ?? '', genericName: r.genericName ?? '', manufacturer: r.manufacturer ?? '', composition: r.composition ?? '', strength: r.strength ?? '', packSize: r.packSize ?? '', storage: r.storage ?? '', categorySlug: r.categorySlug, requiresPrescription: r.requiresPrescription, isRestricted: r.isRestricted, requiresColdChain: r.requiresColdChain }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const reset = () => { setEditId(null); setF({ ...EMPTY, categorySlug: cats[0]?.slug ?? '' }); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try { await api(editId ? `/admin/catalogue/${editId}` : '/admin/catalogue', { method: editId ? 'PUT' : 'POST', body: JSON.stringify(f) }); setMsg(editId ? 'Medicine updated.' : 'Medicine added.'); reset(); load(); } catch (x: any) { setErr(x.message); }
  };
  const toggle = async (r: any) => { if (r.isActive && !confirm(`Withdraw ${r.name}? It disappears from search and cannot be ordered. Existing orders are unaffected.`)) return; try { await api(`/admin/catalogue/${r.id}/active`, { method: 'POST', body: JSON.stringify({ active: !r.isActive }) }); load(); } catch (x: any) { setErr(x.message); } };
  const review = async (r: any, decision: 'approve' | 'reject') => {
    let note = ''; if (decision === 'reject') { note = prompt(`Reason for rejecting ${r.name} (the pharmacy will see this):`) ?? ''; if (!note.trim()) return; }
    else if (!confirm(`Approve ${r.name}? Check the prescription flag first (use Edit). It becomes visible to every customer and pharmacy.`)) return;
    try { await api(`/admin/catalogue/${r.id}/review`, { method: 'POST', body: JSON.stringify({ decision, note }) }); setMsg(decision === 'approve' ? 'Medicine approved.' : 'Medicine rejected.'); load(); } catch (x: any) { setErr(x.message); }
  };
  // The photo is shrunk in the browser first (longest side 700 px, JPEG) so it stays under the 200 KB limit.
  const photo = async (r: any, f?: File) => {
    if (!f) return; setErr(''); setMsg('');
    try {
      const bmp = await createImageBitmap(f); const k = Math.min(1, 700 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      const ctx = cv.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
      let blob: Blob | null = null; for (const q of [0.85, 0.7, 0.55, 0.4]) { blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/jpeg', q)); if (blob && blob.size <= 190 * 1024) break; }
      if (!blob || blob.size > 190 * 1024) throw new Error('This photo is too detailed to shrink. Try a simpler one.');
      const fd = new FormData(); fd.append('file', blob, 'photo.jpg');
      const res = await fetch(`/api/admin/catalogue/${r.id}/photo`, { method: 'POST', body: fd, credentials: 'include' });
      if (!res.ok) { const b = await res.json().catch(() => ({})); throw new Error(b.message || 'Upload failed'); }
      setMsg(`Photo saved for ${r.name}. It shows to customers now.`); load();
    } catch (x: any) { setErr(x.message || 'Could not read that photo. Use a JPG, PNG or WebP file.'); }
  };
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const flag = (k: 'requiresPrescription' | 'isRestricted' | 'requiresColdChain') => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.checked, ...(k === 'isRestricted' && e.target.checked ? { requiresPrescription: true } : {}) });
  if (!user) return <div className="skeleton h-40" />;
  const T = (k: keyof Form, label: string, req?: boolean) => <label key={k} className="block text-sm">{label}<input className="input mt-1" required={req} value={f[k] as string} onChange={set(k)} /></label>;
  return (
    <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-lg font-bold">Medicine catalogue</h1><Link href="/admin/catalogue/bulk" className="btn-outline">Change many at once</Link></div>
      <button type="button" className="btn-outline w-full md:hidden" aria-expanded={formOpen} onClick={() => setFormOpen((o) => !o)}>{formOpen ? 'Hide the form' : editId ? 'Edit medicine' : 'Add a medicine'}</button>
      <form onSubmit={save} className={`card gap-3 p-4 md:grid md:grid-cols-3 ${formOpen ? 'grid' : 'hidden'}`} aria-label={editId ? 'Edit medicine' : 'Add medicine'}>
        <h2 className="font-bold md:col-span-3">{editId ? 'Edit medicine' : 'Add a medicine'}</h2>
        {T('name', 'Name', true)}{T('brand', 'Brand')}{T('genericName', 'Generic name')}{T('manufacturer', 'Manufacturer')}{T('composition', 'Composition')}{T('strength', 'Strength')}{T('packSize', 'Pack size')}{T('storage', 'Storage')}
        <label className="block text-sm">Category<select className="input mt-1" value={f.categorySlug} onChange={set('categorySlug')}>{cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
        <fieldset className="flex flex-wrap items-center gap-4 text-sm md:col-span-3"><legend className="sr-only">Safety flags</legend>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.requiresPrescription} disabled={f.isRestricted} onChange={flag('requiresPrescription')} /> Needs prescription</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.isRestricted} onChange={flag('isRestricted')} /> Restricted (also needs prescription)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.requiresColdChain} onChange={flag('requiresColdChain')} /> Needs cold storage (not deliverable yet)</label></fieldset>
        <div className="flex items-center gap-3 md:col-span-3"><button className="btn-primary">{editId ? 'Save changes' : 'Add medicine'}</button>{editId && <button type="button" className="btn-outline" onClick={reset}>Cancel</button>}{err && <span role="alert" className="text-sm text-danger">{err}</span>}{msg && <span role="status" className="text-sm text-brand">{msg}</span>}</div>
        <p className="text-xs text-muted md:col-span-3">Which medicines need a prescription or are restricted is a legal classification. Confirm it with a qualified pharmacist or the applicable Schedule before saving.</p>
      </form>
      <section><div className="mb-2 flex flex-wrap items-center gap-3"><label className="sr-only" htmlFor="cq">Search catalogue</label><input id="cq" className="input !w-64" placeholder="Search name or generic" value={q} onChange={(e) => setQ(e.target.value)} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Show withdrawn</label></div>
        {rows === null ? <div className="skeleton h-24" /> : rows.length === 0 ? <p className="card p-4 text-sm text-muted">No medicines match.</p> : (
          <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-line text-xs text-muted"><tr><th className="p-2">Medicine</th><th>Category</th><th>Flags</th><th>Pharmacies</th><th /></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id} className={`border-b border-line last:border-0 ${r.isActive ? '' : 'opacity-60'}`}><td className="p-2"><b>{r.name}</b>{r.isDemo && ' · demo'}{r.addedBy && <span className="ml-1 text-xs text-muted">· added by {r.addedBy}</span>}<br /><span className="text-xs text-muted">{[r.brand, r.strength, r.packSize].filter(Boolean).join(' · ')}</span></td><td>{r.categoryName}</td>
              <td className="text-xs">{[r.requiresPrescription && 'Rx', r.isRestricted && 'Restricted', r.requiresColdChain && 'Cold chain', r.listingStatus === 'pending' ? 'Awaiting approval' : r.listingStatus === 'rejected' ? 'Rejected' : !r.isActive && 'Withdrawn'].filter(Boolean).join(', ') || '—'}</td><td>{r.pharmacyCount}</td>
              <td className="space-x-3 p-2 text-right"><button className="font-semibold text-brand hover:underline" onClick={() => edit(r)}>Edit</button>{r.listingStatus === 'pending' ? <><button className="font-semibold text-brand hover:underline" onClick={() => review(r, 'approve')}>Approve</button><button className="font-semibold text-danger hover:underline" onClick={() => review(r, 'reject')}>Reject</button></> : r.listingStatus === 'rejected' ? null : <button className={`font-semibold hover:underline ${r.isActive ? 'text-danger' : 'text-brand'}`} onClick={() => toggle(r)}>{r.isActive ? 'Withdraw' : 'Restore'}</button>}<label className="cursor-pointer font-semibold text-brand hover:underline">{r.hasPhoto ? 'Change photo' : 'Add photo'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { photo(r, e.target.files?.[0]); e.target.value = ''; }} /></label></td></tr>)}</tbody></table></div>)}</section>
    </div>
  );
}
