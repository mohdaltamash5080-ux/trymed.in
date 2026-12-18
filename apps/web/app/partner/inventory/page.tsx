'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, History, Plus, Upload } from 'lucide-react';
import { api } from '@/lib/api';
import { rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { PopularMedicines } from '@/components/PopularMedicines';

interface Cat { id: string; name: string; strength?: string; packSize?: string; requiresPrescription: boolean; alreadyListed: boolean; manufacturer?: string | null; requiresColdChain?: boolean; referencePricePaise?: number | null }
interface Item { canPhoto?: boolean; id: string; name: string; strength?: string; packSize?: string; requiresPrescription: boolean; mrpPaise: number; sellingPricePaise: number; quantity: number; reserved: number; isAvailable: boolean; nearestExpiry: string | null }

interface Sub { id: string; name: string; brand?: string; strength?: string; packSize?: string; status: string; note?: string }
const NEW_EMPTY = { name: '', brand: '', genericName: '', manufacturer: '', composition: '', strength: '', packSize: '', categorySlug: '' };

export default function Inventory() {
  const { user } = useRequireAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const [q, setQ] = useState(''); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false); const [popular, setPopular] = useState(false); const [cat, setCat] = useState<Cat[]>([]); const [cq, setCq] = useState('');
  const [pick, setPick] = useState<Cat | null>(null); const [qty, setQty] = useState(''); const [price, setPrice] = useState(''); const [mrp, setMrp] = useState('');
  const [subs, setSubs] = useState<Sub[]>([]); const [newOpen, setNewOpen] = useState(false); const [nf, setNf] = useState(NEW_EMPTY); const [cats, setCats] = useState<{ slug: string; name: string }[]>([]);
  const loadSubs = useCallback(() => api<Sub[]>('/partner/medicines').then(setSubs).catch(() => {}), []);
  useEffect(() => { if (user) loadSubs(); }, [user, loadSubs]);
  useEffect(() => { if (newOpen && cats.length === 0) api<any[]>('/categories').then((c) => { setCats(c); setNf((x) => (x.categorySlug ? x : { ...x, categorySlug: c[0]?.slug ?? '' })); }).catch(() => {}); }, [newOpen, cats.length]);
  const submitNew = (e: React.FormEvent) => { e.preventDefault(); act(async () => { await api('/partner/medicines', { method: 'POST', body: JSON.stringify(nf) }); setNf({ ...NEW_EMPTY, categorySlug: cats[0]?.slug ?? '' }); setNewOpen(false); loadSubs(); }, 'Sent to TRYMED for approval. Once approved, search for it under Add product and enter your price and stock.'); };
  const [hist, setHist] = useState<{ id: string; rows: any[] } | null>(null);
  const [importErrors, setImportErrors] = useState<{ row: number; message: string }[]>([]);

  const [photos, setPhotos] = useState<Record<string, { status: string; reason?: string }>>({});
  const loadPhotos = useCallback(() => api<any[]>('/partner/photos').then((r) => setPhotos(Object.fromEntries(r.map((x) => [x.inventoryId, x])))).catch(() => {}), []);
  useEffect(() => { if (user) loadPhotos(); }, [user, loadPhotos]);
  // The photo is shrunk in the browser first (longest side 700 px, JPEG), so it stays well under the 200 KB limit.
  const uploadPhoto = async (i: Item, f?: File) => {
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f); const k = Math.min(1, 700 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      const ctx = cv.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
      let blob: Blob | null = null; for (const q of [0.85, 0.7, 0.55, 0.4]) { blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', q)); if (blob && blob.size <= 190 * 1024) break; }
      if (!blob || blob.size > 190 * 1024) throw new Error('This photo is too detailed to shrink. Try a simpler one.');
      const fd = new FormData(); fd.append('file', blob, 'photo.jpg');
      const res = await fetch(`/api/partner/inventory/${i.id}/photo`, { method: 'POST', body: fd, credentials: 'include' });
      if (!res.ok) { const b = await res.json().catch(() => ({})); throw new Error(b.message || 'Upload failed'); }
      setMsg({ ok: true, text: `Photo for ${i.name} sent for review. It shows to customers once TRYMED approves it.` }); loadPhotos();
    } catch (e: any) { setMsg({ ok: false, text: e.message || 'Could not read that photo. Use a JPG, PNG or WebP file.' }); }
  };
  const load = useCallback(() => api<Item[]>(`/partner/inventory?q=${encodeURIComponent(q)}`).then(setItems).catch((e) => { setItems([]); setMsg({ ok: false, text: e.message }); }), [q]);
  useEffect(() => { if (user) { const t = setTimeout(load, 200); return () => clearTimeout(t); } }, [user, load]);
  // Search as the pharmacist types, but wait for a short pause, and ignore answers that arrive after a newer search.
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    if (!adding) return;
    if (!cq.trim()) { setCat([]); setSearching(false); return; }
    let stale = false; setSearching(true);
    const t = setTimeout(() => {
      api<any[]>(`/partner/catalogue?q=${encodeURIComponent(cq)}`).then((r) => { if (!stale) setCat(r); }).catch(() => { if (!stale) setCat([]); }).finally(() => { if (!stale) setSearching(false); });
    }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [adding, cq, items?.length]);

  const act = async (fn: () => Promise<any>, ok: string) => { setMsg(null); try { await fn(); setMsg({ ok: true, text: ok }); await load(); } catch (e: any) { setMsg({ ok: false, text: e.message }); } };
  const adjust = (i: Item) => {
    const d = prompt(`Adjust stock for ${i.name} (current ${i.quantity}). Enter a change like +10 or -2:`); if (!d) return;
    const delta = parseInt(d, 10); if (!Number.isInteger(delta) || delta === 0) return setMsg({ ok: false, text: 'Enter a non-zero whole number' });
    const reason = prompt('Reason for this adjustment (required):'); if (!reason) return;
    act(() => api(`/partner/inventory/${i.id}/adjust`, { method: 'POST', body: JSON.stringify({ delta, reason }) }), 'Stock updated');
  };
  const changePrice = (i: Item) => {
    const mp = prompt(`MRP printed on the pack, in ₹, for ${i.name} (now ${rupees(i.mrpPaise)}):`, String(i.mrpPaise / 100)); if (!mp) return;
    const p = prompt(`Your selling price in ₹ (now ${rupees(i.sellingPricePaise)}). It cannot be above the MRP:`, String(i.sellingPricePaise / 100)); if (!p) return;
    const m = Number(mp), n = Number(p); if (!Number.isFinite(m) || !Number.isFinite(n) || m <= 0 || n <= 0) return setMsg({ ok: false, text: 'Enter prices above zero' });
    if (n > m) return setMsg({ ok: false, text: 'Your selling price cannot be higher than the MRP' });
    act(() => api(`/partner/inventory/${i.id}`, { method: 'PATCH', body: JSON.stringify({ mrp: m, price: n }) }), 'Prices updated');
  };
  const submitAdd = (e: React.FormEvent) => { e.preventDefault(); if (!pick) return; if (Number(price) > Number(mrp)) return setMsg({ ok: false, text: 'Your selling price cannot be higher than the MRP' }); act(async () => {
    await api('/partner/inventory', { method: 'POST', body: JSON.stringify({ medicineId: pick.id, mrp: Number(mrp), price: Number(price), quantity: Number(qty) }) });
    setPick(null); setQty(''); setPrice(''); setMrp(''); setCq('');
  }, `${pick.name} added to your products`); };
  const importFile = async (f?: File) => { if (!f) return; const csv = await f.text();
    setImportErrors([]); try { const r = await api('/partner/inventory-import', { method: 'POST', body: JSON.stringify({ csv }) }); setImportErrors(r.errors); setMsg({ ok: r.errors.length === 0, text: `Imported ${r.imported} row(s)${r.errors.length ? `, ${r.errors.length} skipped` : ''}` }); load(); } catch (e: any) { setMsg({ ok: false, text: e.message }); } };
  const showHist = async (i: Item) => setHist({ id: i.id, rows: await api(`/partner/inventory/${i.id}/history`) });

  if (!user) return <div className="skeleton h-40" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-xl font-bold">Inventory</h1><Link href="/partner/dashboard" className="text-sm text-brand hover:underline">← Dashboard</Link></div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={() => { setAdding(!adding); setPick(null); }}><Plus size={16} /> Add product</button>
          <button className="btn-outline" onClick={() => setPopular(!popular)}>Popular medicines</button>
          <button className="btn-outline" onClick={() => setNewOpen(!newOpen)}>Medicine not in catalogue?</button>
          <label className="btn-outline cursor-pointer"><Upload size={16} /> Import CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <a className="btn-outline" href="/api/partner/inventory-export.csv"><Download size={16} /> Export CSV</a>
        </div>
      </div>
      {msg && <p role="status" className={`rounded border p-2 text-sm ${msg.ok ? 'border-brand/30 bg-brand-mint text-brand' : 'border-danger/30 bg-danger/5 text-danger'}`}>{msg.text}</p>}
      {importErrors.length > 0 && <ul className="card max-h-40 overflow-auto p-3 text-xs text-danger">{importErrors.map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul>}

      {newOpen && (
        <form onSubmit={submitNew} className="card grid gap-3 p-4 md:grid-cols-3" aria-label="Request a new medicine">
          <div className="md:col-span-3"><h2 className="font-bold">Request a medicine that is missing</h2><p className="text-xs text-muted">TRYMED checks it and sets whether it needs a prescription. Customers cannot see it until it is approved. After approval you can add your own photo of the pack.</p></div>
          {([['name', 'Name', true], ['brand', 'Brand'], ['genericName', 'Generic name'], ['manufacturer', 'Manufacturer'], ['composition', 'Composition'], ['strength', 'Strength'], ['packSize', 'Pack size, e.g. strip of 10', true]] as [keyof typeof NEW_EMPTY, string, boolean?][]).map(([k, label, req]) => <label key={k} className="block text-sm">{label}<input className="input mt-1" required={req} value={nf[k]} onChange={(e) => setNf({ ...nf, [k]: e.target.value })} /></label>)}
          <label className="block text-sm">Category<select className="input mt-1" value={nf.categorySlug} onChange={(e) => setNf({ ...nf, categorySlug: e.target.value })}>{cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
          <div className="md:col-span-3"><button className="btn-primary">Send for approval</button></div>
        </form>)}
      {subs.length > 0 && <div className="card p-3 text-sm"><h2 className="font-bold">Medicines you requested</h2><ul className="mt-1 divide-y divide-line">{subs.map((s) => <li key={s.id} className="flex flex-wrap justify-between gap-2 py-1.5"><span>{s.name}<span className="text-xs text-muted"> {[s.brand, s.strength, s.packSize].filter(Boolean).join(' · ')}</span></span><span className={`text-xs ${s.status === 'rejected' ? 'text-danger' : 'text-muted'}`}>{s.status === 'pending' ? 'Waiting for TRYMED approval' : s.status === 'approved' ? 'Approved: add it under Add product' : `Rejected${s.note ? `: ${s.note}` : ''}`}</span></li>)}</ul></div>}

      {popular && <PopularMedicines onDone={(text, ok) => { setMsg({ ok, text }); if (ok) setPopular(false); load(); }} />}

      {adding && (
        <div className="card space-y-3 p-4">
          <div><label htmlFor="cq" className="text-sm font-medium">Search the TRYMED catalogue</label>
            <input id="cq" className="input mt-1" value={cq} onChange={(e) => { setCq(e.target.value); setPick(null); }} placeholder="Type a medicine or product name, e.g. Dolo" autoComplete="off" />
            <p className="mt-1 text-xs text-muted">Pick the products you have in your shop. You enter the MRP from your pack, your selling price and how many you have. Products missing from the catalogue are added by TRYMED admins.</p></div>
          {!pick && (!cq.trim() ? <p className="text-sm text-muted">Start typing to search.</p> : searching && cat.length === 0 ? <p className="text-sm text-muted">Searching…</p> : cat.length === 0 ? <p className="text-sm text-muted">No product found for “{cq.trim()}”. Try fewer words, such as just the medicine name. TRYMED admins add new products to the catalogue.</p> : (
            <ul className="divide-y divide-line rounded border border-line">
              {cat.map((m) => (
                <li key={m.id}><button type="button" disabled={m.alreadyListed} onClick={() => { setPick(m); setQty(''); setPrice(''); setMrp(''); }} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-brand-mint disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent">
                  <span><b>{m.name}</b>{m.requiresPrescription && <span className="ml-1.5 rounded bg-danger/10 px-1 text-[10px] font-bold text-danger">Rx</span>}<span className="block text-xs text-muted">{[m.manufacturer, m.strength && m.strength !== '-' ? m.strength : null, m.packSize].filter(Boolean).join(' · ')}</span></span>
                  <span className="shrink-0 text-right text-xs text-muted">{m.alreadyListed ? 'In your list' : 'Select'}</span></button></li>
              ))}
            </ul>))}
          {pick && (
            <form onSubmit={submitAdd} className="flex flex-wrap items-end gap-3 rounded border border-brand/30 bg-brand-mint p-3">
              <div className="min-w-[10rem] flex-1"><div className="font-semibold">{pick.name}</div><div className="text-xs text-muted">{[pick.manufacturer, pick.strength && pick.strength !== '-' ? pick.strength : null, pick.packSize].filter(Boolean).join(' · ')}</div>{pick.requiresPrescription && <div className="mt-1 text-xs text-muted">Prescription only. Customers can order it only with a verified prescription.</div>}{pick.requiresColdChain && <div className="mt-1 text-xs text-accent-text">Needs cold storage, so it cannot be delivered yet. You can still list it.</div>}</div>
              <div><label htmlFor="mrp" className="text-sm font-medium">MRP on the pack (₹)</label><input id="mrp" className="input mt-1 w-32" type="number" inputMode="decimal" min={0.01} step="0.01" required autoFocus value={mrp} onChange={(e) => setMrp(e.target.value)} />{pick.referencePricePaise ? <span className="mt-1 block text-[11px] text-muted">List price {rupees(pick.referencePricePaise)}. Check your pack.</span> : null}</div>
              <div><label htmlFor="price" className="text-sm font-medium">Your selling price (₹)</label><input id="price" className="input mt-1 w-32" type="number" inputMode="decimal" min={0.01} step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} /></div>
              <div><label htmlFor="qty" className="text-sm font-medium">How many do you have?</label><input id="qty" className="input mt-1 w-36" type="number" inputMode="numeric" min={0} max={100000} step={1} required value={qty} onChange={(e) => setQty(e.target.value)} /></div>
              <button className="btn-primary">Add to my products</button>
              <button type="button" className="btn-outline" onClick={() => setPick(null)}>Change</button>
            </form>)}
        </div>
      )}

      <div><label htmlFor="iq" className="sr-only">Search inventory</label><input id="iq" className="input max-w-sm" placeholder="Search your inventory" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><tr><th className="p-3">Product</th><th>Price</th><th>Stock</th><th>Status</th><th className="pr-3 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-line">
            {items === null ? <tr><td colSpan={5} className="p-4"><div className="skeleton h-6" /></td></tr>
              : items.length === 0 ? <tr><td colSpan={5} className="p-8 text-center text-muted">No products yet. Tap “Add product”, search the catalogue, then enter your price and how many you have.</td></tr>
              : items.map((i) => (
                <tr key={i.id}>
                  <td className="p-3"><div className="font-semibold">{i.name}{i.requiresPrescription && <span className="ml-1.5 rounded bg-danger/10 px-1 text-[10px] font-bold text-danger">Rx</span>}</div><div className="text-xs text-muted">{[i.strength !== '-' ? i.strength : null, i.packSize].filter(Boolean).join(' · ')}</div></td>
                  <td className="font-bold">{rupees(i.sellingPricePaise)}{i.mrpPaise > i.sellingPricePaise && <span className="block text-xs font-normal text-muted">MRP <s>{rupees(i.mrpPaise)}</s></span>}</td>
                  <td><span className={i.quantity === 0 ? 'font-bold text-danger' : i.quantity <= 10 ? 'font-bold text-accent-text' : ''}>{i.quantity}</span>{i.reserved > 0 && <span className="text-xs text-muted"> ({i.reserved} reserved)</span>}</td>
                  <td>{i.isAvailable ? 'Listed' : 'Hidden'}</td>
                  <td className="space-x-2 whitespace-nowrap pr-3 text-right">
                    <button className="font-semibold text-brand hover:underline" onClick={() => adjust(i)}>Stock</button>
                    <button className="font-semibold text-brand hover:underline" onClick={() => changePrice(i)}>Price</button>
                    <button className="font-semibold text-brand hover:underline" onClick={() => act(() => api(`/partner/inventory/${i.id}`, { method: 'PATCH', body: JSON.stringify({ isAvailable: !i.isAvailable }) }), i.isAvailable ? 'Product hidden' : 'Product listed')}>{i.isAvailable ? 'Hide' : 'List'}</button>
                    {i.canPhoto && <label className="cursor-pointer font-semibold text-brand hover:underline">Photo<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { uploadPhoto(i, e.target.files?.[0]); e.target.value = ''; }} /></label>}{photos[i.id] && <span title={photos[i.id].status === 'pending' ? 'TRYMED checks each photo before customers see it. This usually needs one approval.' : photos[i.id].reason} className={`ml-1 text-xs ${photos[i.id].status === 'rejected' ? 'text-danger' : 'text-muted'}`}>{photos[i.id].status === 'pending' ? 'Waiting for TRYMED approval' : photos[i.id].status === 'approved' ? 'approved' : `rejected${photos[i.id].reason ? `: ${photos[i.id].reason}` : ''}`}</span>}
                    <button aria-label={`Stock history for ${i.name}`} className="align-middle text-muted hover:text-charcoal" onClick={() => showHist(i)}><History size={14} /></button>
                  </td>
                </tr>))}
          </tbody>
        </table>
      </div>
      {hist && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-24" role="dialog" aria-modal="true" aria-label="Stock history">
          <div className="card w-full max-w-md p-4"><div className="flex justify-between"><h2 className="font-bold">Stock history</h2><button className="text-sm text-brand" onClick={() => setHist(null)}>Close</button></div>
            {hist.rows.length === 0 ? <p className="mt-2 text-sm text-muted">No adjustments yet.</p> : <ul className="mt-2 divide-y divide-line text-sm">{hist.rows.map((r, n) => <li key={n} className="py-1.5"><b className={r.delta > 0 ? 'text-brand' : 'text-danger'}>{r.delta > 0 ? '+' : ''}{r.delta}</b> → {r.quantityAfter} · {r.reason}<div className="text-xs text-muted">{new Date(r.createdAt).toLocaleString('en-IN')}</div></li>)}</ul>}</div>
        </div>
      )}
    </div>
  );
}
